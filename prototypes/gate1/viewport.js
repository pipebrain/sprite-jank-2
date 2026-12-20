import {inside, size} from './model.js';

// The empty one-cell border lets face and ambient occlusion checks use linear offsets.
const [sx, sy, sz] = size;
const stride = [1, sx + 2, (sx + 2) * (sy + 2)];
const volume = stride[2] * (sz + 2);
const address = ([x, y, z]) => x + 1 + (y + 1) * stride[1] + (z + 1) * stride[2];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const rad = Math.PI / 180;
// Match the reference rays in model.js. Side looks from +X and Top has +Y up.
const angles = {
  Orbit: {yaw: 27 * rad, pitch: 16 * rad},
  Front: {yaw: 0, pitch: 0},
  Side: {yaw: Math.PI/2, pitch: 0},
  Top: {yaw: 0, pitch: Math.PI/2},
};
const home = {...angles.Orbit, view: 'Orbit', scale: 1};

// Lighting is confined to the preview. Palette slots in the document stay exact.
const light = [
  [.92, .94, .99], [.67, .75, .86], [1, 1, 1], [.78, .84, .90],
  [.52, .59, .70], [1.11, 1.09, 1.06],
];
function surface(cells, palette) {
  const slots = new Uint8Array(volume);
  const points = new Array(volume);
  const colors = new Uint32Array(volume * 6);
  const visible = [];
  const rgb = palette.map(hex => hex.slice(1, 7).match(/../g).map(v => parseInt(v, 16)));
  for (const cell of cells) {
    const i = address(cell);
    points[i] = cell.slice(0, 3);
    slots[i] = cell[3];
  }
  const bytes = new Uint8ClampedArray(colors.buffer);
  const occupied = i => slots[i] ? 1 : 0;
  points.forEach((p, i) => {
    let exposed = false;
    for (let f = 0; f < 6; f++) {
      const axis = f >> 1, a = stride[(axis + 1) % 3], b = stride[(axis + 2) % 3];
      const n = i + (f % 2 ? 1 : -1) * stride[axis];
      if (slots[n]) continue;
      exposed = true;
      const sides = occupied(n+a) + occupied(n-a) + occupied(n+b) + occupied(n-b);
      const corners = occupied(n+a+b) + occupied(n+a-b) + occupied(n-a+b) + occupied(n-a-b);
      const shade = 1 - .09 * sides - .028 * corners;
      const k = (i * 6 + f) * 4;
      for (let c = 0; c < 3; c++) {
        bytes[k+c] = (rgb[slots[i]][c] * light[f][c] + (f === 5 ? 7 : 0)) * shade;
      }
      bytes[k+3] = 255;
    }
    if (exposed) visible.push(i);
  });
  return {slots, points, colors, visible};
}

function projection(w, h, ratio, {yaw, pitch, scale}, compact) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const t = Math.sin(pitch), u = Math.cos(pitch);
  // Use a fixed framing box so edits never shift the camera.
  let unit, floor;
  if (compact) {
    // The dock holds its own controls. Fit Kestrel's 30 × 16 × 45 silhouette
    // and allow for the boots projecting towards us as the camera tilts.
    const width = 30 * Math.abs(c) + 16 * Math.abs(s);
    const depth = 16 * Math.abs(c) + 30 * Math.abs(s);
    unit = scale * Math.min(.92 * w / width, .87 * h / (45 * u + 16 * Math.abs(t)),
      .96 * h / (45 * u + depth * Math.abs(t)));
    floor = .5 * h + (22.5 - 3*t) * unit * u;
  } else {
    // Reserve room for overlay controls and the full footprint at high pitch.
    const span = sx * Math.abs(c) + sy * Math.abs(s);
    const depth = sy * Math.abs(c) + sx * Math.abs(s);
    const controls = w < 500 * ratio ? 157 : 179;
    const margin = clamp(.28 * h, controls * ratio, 204 * ratio);
    const available = clamp(h - margin, .56 * h, .755 * h);
    unit = scale * Math.min(.87 * w / span,
      available / (45 * u + 15 * Math.abs(t)), .94 * h / (53 * u + depth * Math.abs(t)));
    // Centre around Z=21.6 and move up slightly to accommodate the lower palette.
    floor = .5 * h - clamp(.017 * h, 11 * ratio, 14 * ratio) + 21.6 * unit * u;
  }
  const axes = [[unit*c, unit*t*s], [unit*s, -unit*t*c], [0, -unit*u]];
  const facing = [s*u, -c*u, t];
  const project = (x, y, z) => [
    .5*w + unit * (c*(x-sx/2) + s*(y-sy/2)),
    floor + unit * (t*(s*(x-sx/2) - c*(y-sy/2)) - u*z),
  ];
  function ground(x, y) {
    if (t < .04) return null;
    const a = (x - .5*w) / unit, b = (y-floor) / (t*unit);
    const p = [Math.floor(sx/2 + c*a + s*b), Math.floor(sy/2 + s*a - c*b), 0];
    return inside(p) ? p : null;
  }
  return {w, h, floor, unit, s, c, t, axes, facing, project, ground};
}

// Bias exact edge ties by a fraction of a millionth of a pixel so that
// neighbouring faces agree on coverage even on diagonal and cardinal views.
const sampleX = .5 + 1e-7, sampleY = .5 + 4e-8;

// Scan each axis-aligned face as a projected parallelogram. The same spans
// write the image and the picking IDs.
function faceWriter(view, pixels, ids, axis) {
  const {w, h, axes, facing} = view;
  const face = 2*axis + Number(facing[axis] > 0);
  let [ox, oy] = face % 2 ? axes[axis] : [0, 0];
  let [ax, ay] = axes[(axis+1)%3], [bx, by] = axes[(axis+2)%3];
  if (ay < 0) { ox += ax; oy += ay; ax = -ax; ay = -ay; }
  if (by < 0) { ox += bx; oy += by; bx = -bx; by = -by; }
  const da = ay ? ax/ay : 0, db = by ? bx/by : 0;
  return (x, y, i, colors) => {
    const id = i*6 + face, color = colors[id];
    if (!color) return;
    const left = x + ox - sampleX, top = y + oy - sampleY;
    const stop = Math.min(h, Math.ceil(top + ay + by));
    for (let v = Math.max(0, Math.ceil(top)); v < stop; v++) {
      const d = v - top;
      const a = d < ay ? da*d : ax + db*(d-ay);
      const b = d < by ? db*d : bx + da*(d-by);
      const start = Math.max(0, Math.ceil(left + Math.min(a,b)));
      const end = Math.min(w, Math.ceil(left + Math.max(a,b)));
      for (let j = v*w + start; j < v*w + end; j++) {
        pixels[j] = color;
        ids[j] = id;
      }
    }
  };
}

function renderModel(view, model, pixels, ids) {
  const {colors, points, visible} = model;
  const writers = [];
  view.facing.forEach((v, axis) => {
    if (Math.abs(v) > 1e-7) writers.push(faceWriter(view, pixels, ids, axis));
  });
  // Along every viewing ray, each grid coordinate changes monotonically.
  // Sorting far-to-near by the signed address is valid until the octant changes.
  const [a,b,c] = view.facing.map((v, axis) => Math.sign(v) * stride[axis]);
  const order = a + b + c;
  if (order !== model.order) {
    const rank = ([x,y,z]) => a*x + b*y + c*z;
    visible.sort((i,j) => rank(points[i]) - rank(points[j]));
    model.order = order;
  }
  pixels.fill(0);
  ids.fill(0);
  for (const i of visible) {
    const [x,y] = view.project(...points[i]);
    for (const draw of writers) draw(x, y, i, colors);
  }
}

// A soft contact shadow follows the footprint when a foot is edited.
function footprint(cells) {
  const sheet = document.createElement('canvas');
  const padding = 6;
  sheet.width = sx + 2*padding;
  sheet.height = sy + 2*padding;
  const ctx = sheet.getContext('2d');
  const shade = ctx.createImageData(sheet.width, sheet.height);
  const depth = new Float32Array(sheet.width * sheet.height);
  for (const [x,y,z] of cells) {
    const i = (y+padding)*sheet.width + x+padding;
    depth[i] = Math.max(depth[i], 1/(1+z*.65));
  }
  for (let i=0; i<depth.length; i++) {
    if (!depth[i]) continue;
    for (let dy=-5; dy<=5; dy++) for (let dx=-5; dx<=5; dx++) {
      const d = dx*dx + dy*dy;
      const weight = 20*Math.exp(-d/2) + 2*Math.exp(-d/17);
      shade.data[(i+dx+dy*sheet.width)*4 + 3] += weight*depth[i];
    }
  }
  ctx.putImageData(shade, 0, 0);
  return sheet;
}

function floorPlane(ctx, view, shadow, grid, ratio) {
  const {w, h, s, c, t, floor, unit} = view;
  if (t < .01 || floor > h + unit*50*t) return;
  ctx.save();
  ctx.setTransform(c*unit, s*t*unit, s*unit, -c*t*unit, w/2, floor);
  ctx.globalAlpha = Math.min(1, t*8);
  if (grid) {
    const extent = Math.max(30, .68*w/unit);
    const step = 2 ** Math.ceil(Math.log2(18*ratio / unit));
    const fade = ctx.createRadialGradient(0,0,0,0,0,extent);
    fade.addColorStop(0, '#b2d8ff55');
    fade.addColorStop(.5, '#a3c7ec2b');
    fade.addColorStop(1, '#a3c7ec00');
    ctx.strokeStyle = fade;
    ctx.lineWidth = .85*ratio/(unit*Math.sqrt(t));
    ctx.beginPath();
    for (let i=0; i<=extent; i+=step) {
      for (const k of [i,-i]) {
        ctx.moveTo(k,-extent); ctx.lineTo(k,extent);
        ctx.moveTo(-extent,k); ctx.lineTo(extent,k);
      }
    }
    ctx.stroke();
  }
  ctx.drawImage(shadow, -shadow.width/2, -shadow.height/2);
  ctx.restore();
}

function highlight(ctx, view, hit, color, tool, ratio) {
  const p = hit.point;
  ctx.save();
  ctx.lineWidth = 1.3 * ratio;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = tool === 'erase' ? '#ff6376' : '#ffffff';
  ctx.fillStyle = tool === 'erase' ? '#ff305680' : color + 'aa';
  view.facing.forEach((v, axis) => {
    if (!v || (tool !== 'add' && axis !== hit.axis)) return;
    const q = p.slice();
    if (v > 0) q[axis]++;
    ctx.beginPath();
    ctx.moveTo(...view.project(...q));
    const a = (axis+1)%3, b = (axis+2)%3;
    q[a]++; ctx.lineTo(...view.project(...q));
    q[b]++; ctx.lineTo(...view.project(...q));
    q[a]--; ctx.lineTo(...view.project(...q));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });
  ctx.restore();
}

export function createViewport(canvas, onEdit, onHover, {camera: initial, onCamera, compact = false} = {}) {
  const ctx = canvas.getContext('2d');
  const scene = document.createElement('canvas'), back = scene.getContext('2d');
  const {cursor, touchAction} = canvas.style;
  const controller = new AbortController();
  const camera = {...home, grid:true};
  let model, palette, shadow, view, image, pixels, ids, ratio, pointer, drag;
  let frame = 0, dirty = true, tool = 'orbit', slot = 1, previous = 0;
  canvas.style.touchAction = 'none';

  function rebuild() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!model || !width || !height) return;
    // Supersample single-density displays and cap memory on very large viewports.
    ratio = Math.min(Math.max(2, window.devicePixelRatio), Math.sqrt(3000000/(width*height)));
    const w = Math.round(width*ratio), h = Math.round(height*ratio);
    if (!image || image.width !== w || image.height !== h) {
      canvas.width = scene.width = w;
      canvas.height = scene.height = h;
      image = back.createImageData(w,h);
      pixels = new Uint32Array(image.data.buffer);
      ids = new Uint32Array(w*h);
    }
    view = projection(w,h,ratio,camera,compact);
    renderModel(view,model,pixels,ids);
    back.putImageData(image,0,0);
    back.globalCompositeOperation = 'destination-over';
    floorPlane(back,view,shadow,camera.grid,ratio);
    dirty = false;
  }

  function pick(event) {
    if (dirty) rebuild();
    if (!view || dirty || !event) return null;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left)*view.w/rect.width;
    const y = (event.clientY-rect.top)*view.h/rect.height;
    if (!(x >= 0 && x < view.w && y >= 0 && y < view.h)) return null;
    const id = ids[Math.floor(y)*view.w + Math.floor(x)];
    const axis = (id%6) >> 1;
    let point;
    if (id) {
      point = model.points[Math.floor(id/6)].slice();
      if (tool === 'add') point[axis] += id%2 ? 1 : -1;
    } else if (tool === 'add') {
      point = view.ground(x,y);
    }
    if (!point || !inside(point) || (tool === 'add' && model.slots[address(point)])) return null;
    return {point, axis};
  }

  function draw() {
    frame = 0;
    const hit = pick(drag?.moving ? null : pointer);
    const current = hit ? address(hit.point) : 0;
    if (previous !== current) onHover(hit?.point ?? null);
    previous = current;
    canvas.style.cursor = drag?.moving ? 'grabbing' : tool === 'orbit' ? 'grab' : 'crosshair';
    if (!view || dirty) return;
    ctx.clearRect(0,0,view.w,view.h);
    ctx.drawImage(scene,0,0);
    if (hit && tool !== 'orbit') highlight(ctx,view,hit,palette[slot],tool,ratio);
  }
  function request(rebuildScene = true) {
    dirty ||= rebuildScene;
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function getCamera() { return {...camera}; }
  function setCamera(next, notify = true) {
    if (!next) return;
    const view = Object.hasOwn(angles,next.view) ? next.view : camera.view;
    const base = view !== camera.view ? angles[view] : camera;
    const yaw = Number.isFinite(next.yaw) ? next.yaw : base.yaw;
    const pitch = Number.isFinite(next.pitch) ? clamp(next.pitch,-1.45,Math.PI/2) : base.pitch;
    const scale = Number.isFinite(next.scale) ? clamp(next.scale,.45,3.5) : camera.scale;
    const grid = typeof next.grid === 'boolean' ? next.grid : camera.grid;
    if (camera.yaw === yaw && camera.pitch === pitch && camera.scale === scale &&
        camera.grid === grid && camera.view === view) return;
    Object.assign(camera,{yaw,pitch,scale,grid,view});
    request();
    if (notify) onCamera?.(getCamera());
  }
  setCamera(initial,false);
  function zoom(delta) { setCamera({scale: camera.scale * 1.17 ** delta}); }
  const resize = new ResizeObserver(() => request());
  resize.observe(canvas);
  const listen = (type, fn) => canvas.addEventListener(type, fn, {signal:controller.signal, passive:false});
  listen('wheel', e => {
    if (!e.deltaY || e.ctrlKey) return;
    e.preventDefault();
    zoom(clamp(-e.deltaY/(e.deltaMode ? 3 : 95), -2, 2));
  });
  listen('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0 || drag) return;
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, yaw:camera.yaw, pitch:camera.pitch};
    pointer = e;
    request(false);
  });
  listen('pointermove', e => {
    if (!e.isPrimary || (drag && drag.id !== e.pointerId)) return;
    pointer = e;
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx,dy) > 4) drag.moving = true;
      if (drag.moving) {
        setCamera({yaw: drag.yaw - dx*.009, pitch: drag.pitch + dy*.007, view:'Orbit'});
      }
    }
    request(false);
  });
  listen('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const click = !drag.moving && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) <= 4;
    drag = null;
    pointer = e.pointerType === 'touch' ? null : e;
    if (click && tool !== 'orbit') {
      const hit = pick(e);
      if (hit) onEdit(hit.point,tool === 'erase' ? 0 : slot);
    }
    request(false);
  });
  listen('lostpointercapture', e => {
    if (drag?.id === e.pointerId) { drag = pointer = null; request(false); }
  });
  listen('pointerleave', () => { pointer = null; request(false); });
  return {
    setCells(cells, colors) {
      palette = colors;
      model = surface(cells,colors);
      shadow = footprint(cells);
      request();
    },
    setTool(name, color) { tool = name; slot = color; request(false); },
    getCamera,
    setCamera,
    setView(view) { if (Object.hasOwn(angles,view)) setCamera({...angles[view],view}); },
    reset() { setCamera(home); },
    zoom,
    turn(degrees) {
      if (degrees && Number.isFinite(degrees)) {
        setCamera({yaw:camera.yaw + degrees * rad, pitch:camera.pitch, view:'Orbit'});
      }
    },
    setGrid(enabled) { setCamera({grid:!!enabled}); },
    destroy() {
      controller.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
      canvas.style.cursor = cursor;
      canvas.style.touchAction = touchAction;
    },
  };
}
