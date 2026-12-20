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
  Back: {yaw: Math.PI, pitch: 0},
  Side: {yaw: Math.PI/2, pitch: 0},
  Left: {yaw: -Math.PI/2, pitch: 0},
  Top: {yaw: 0, pitch: Math.PI/2},
  Bottom: {yaw: 0, pitch: -Math.PI/2},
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

// Express the compact camera's screen axes in grid coordinates. This also
// works for an inactive tab with a saved camera and no canvas dimensions.
export function cameraPlane(camera) {
  const preset = angles[camera.view] || home;
  const {yaw = preset.yaw, pitch = preset.pitch} = camera;
  const s = Math.sin(yaw), c = Math.cos(yaw), t = Math.sin(pitch), u = Math.cos(pitch);
  return {s,c,t,u, right:[c,s,0], down:[t*s,-t*c,-u], center:[sx/2,sy/2,22.5-3*t]};
}

// Pixels per voxel at 100% zoom. Use the same fit for the canvas and for
// measuring each pane's available space in CSS pixels before linking.
function compactUnit(w, h, {s,c,t,u}) {
  const width = 30 * Math.abs(c) + 16 * Math.abs(s);
  const depth = 16 * Math.abs(c) + 30 * Math.abs(s);
  return Math.min(.92 * w / width, .87 * h / (45 * u + 16 * Math.abs(t)),
    .96 * h / (45 * u + depth * Math.abs(t)));
}

function projection(w, h, ratio, camera, compact, linkedUnit) {
  const {scale, panX = 0, panY = 0} = camera;
  const plane = cameraPlane(camera);
  const {s,c,t,u,center} = plane;
  // Use a fixed framing box so edits never shift the camera.
  let unit, floor;
  if (compact) {
    // The dock holds its own controls. Fit Kestrel's 30 × 16 × 45 silhouette
    // and allow for the boots projecting towards us as the camera tilts.
    unit = scale * (linkedUnit ? linkedUnit * ratio : compactUnit(w,h,plane));
    floor = .5 * h + center[2] * unit * u;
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
  // Store pan in projected voxel units so zooming and resizing preserve the target.
  const centerX = .5*w + unit * panX;
  floor += unit * panY;
  const axes = [[unit*c, unit*t*s], [unit*s, -unit*t*c], [0, -unit*u]];
  const facing = [s*u, -c*u, t];
  const project = (x, y, z) => [
    centerX + unit * (c*(x-sx/2) + s*(y-sy/2)),
    floor + unit * (t*(s*(x-sx/2) - c*(y-sy/2)) - u*z),
  ];
  function ground(x, y) {
    if (t < .04) return null;
    const a = (x-centerX) / unit, b = (y-floor) / (t*unit);
    const p = [Math.floor(sx/2 + c*a + s*b), Math.floor(sy/2 + s*a - c*b), 0];
    return inside(p) ? p : null;
  }
  return {w, h, centerX, floor, unit, s, c, t, axes, facing, project, ground};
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
  const {w, h, s, c, t, centerX, floor, unit} = view;
  if (t < .01 || floor > h + unit*50*t) return;
  ctx.save();
  ctx.setTransform(c*unit, s*t*unit, s*unit, -c*t*unit, centerX, floor);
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

export function createViewport(canvas, onEdit, onHover, {
  camera: initial, onCamera, onNavigate, onResize, compact = false, drawOverlays,
} = {}) {
  const ctx = canvas.getContext('2d');
  const scene = document.createElement('canvas'), back = scene.getContext('2d');
  const {cursor, touchAction} = canvas.style;
  const controller = new AbortController();
  const workspace = !!drawOverlays;
  const defaults = workspace ? {...home, panX:0, panY:0} : home;
  const camera = {...defaults, grid:true};
  if (workspace) camera.locked = false;
  let model, palette, shadow, view, image, pixels, ids, ratio, pointer, drag, linkedUnit;
  let frame = 0, dirty = true, tool = 'orbit', slot = 1, previous = 0;
  let markers = {}, refreshHover = false, shifted = false;
  canvas.style.touchAction = 'none';

  function rebuild() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!model || !width || !height) return;
    // Supersample single-density displays and cap memory on very large viewports.
    ratio = Math.min(Math.max(2, window.devicePixelRatio), Math.sqrt(3000000/(width*height)));
    const w = Math.round(width*ratio), h = Math.round(height*ratio);
    if (!image || image.width !== w || image.height !== h) {
      refreshHover = workspace;
      canvas.width = scene.width = w;
      canvas.height = scene.height = h;
      image = back.createImageData(w,h);
      pixels = new Uint32Array(image.data.buffer);
      ids = new Uint32Array(w*h);
    }
    view = projection(w,h,ratio,camera,compact,linkedUnit);
    renderModel(view,model,pixels,ids);
    back.putImageData(image,0,0);
    back.globalCompositeOperation = 'destination-over';
    floorPlane(back,view,shadow,camera.grid,ratio);
    dirty = false;
  }

  function pick(event, action = tool) {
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
      if (action === 'add') point[axis] += id%2 ? 1 : -1;
    } else if (action === 'add' || (workspace && action === 'cursor')) {
      point = view.ground(x,y);
    }
    // The workspace can preview an out-of-grid Add, but never commit it.
    if (!point || (!workspace && !inside(point)) || (action === 'add' && model.slots[address(point)])) return null;
    return {point, axis};
  }

  function activeTool() { return shifted && tool !== 'orbit' ? 'cursor' : tool; }
  function updateShift(e) {
    if (!workspace || shifted === e.shiftKey) return;
    shifted = e.shiftKey;
    if (!pointer) return;
    refreshHover = true;
    request(false);
  }
  function draw() {
    frame = 0;
    const action = activeTool();
    const hit = pick(drag?.moving ? null : pointer,action);
    const current = hit ? address(hit.point) : 0;
    const notify = previous !== current || (hit && refreshHover);
    previous = current;
    refreshHover = false;
    if (notify) {
      if (workspace) onHover(hit?.point ?? null,action);
      else onHover(hit?.point ?? null);
    }
    canvas.style.cursor = drag?.moving ? 'grabbing' : tool === 'orbit' ? 'grab' : 'crosshair';
    if (!view || dirty) return;
    ctx.clearRect(0,0,view.w,view.h);
    ctx.drawImage(scene,0,0);
    if (workspace) drawOverlays(ctx,view,model,ids,ratio,markers);
    else if (hit && tool !== 'orbit') highlight(ctx,view,hit,palette[slot],tool,ratio);
  }
  function request(rebuildScene = true) {
    dirty ||= rebuildScene;
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function getCamera() { return {...camera}; }
  function setCamera(next, notify = true, command) {
    if (!next) return;
    const view = Object.hasOwn(angles,next.view) ? next.view : camera.view;
    const base = view !== camera.view ? angles[view] : camera;
    const yaw = Number.isFinite(next.yaw) ? next.yaw : base.yaw;
    const minPitch = workspace || view === 'Bottom' ? -Math.PI/2 : -1.45;
    const pitch = Number.isFinite(next.pitch) ? clamp(next.pitch,minPitch,Math.PI/2) : base.pitch;
    const scale = Number.isFinite(next.scale) ? clamp(next.scale,.45,3.5) : camera.scale;
    const grid = typeof next.grid === 'boolean' ? next.grid : camera.grid;
    const panX = Number.isFinite(next.panX) ? next.panX : camera.panX;
    const panY = Number.isFinite(next.panY) ? next.panY : camera.panY;
    const locked = typeof next.locked === 'boolean' ? next.locked : camera.locked;
    const moved = camera.yaw !== yaw || camera.pitch !== pitch || camera.scale !== scale ||
      (workspace && (camera.panX !== panX || camera.panY !== panY));
    if (!moved && camera.grid === grid && camera.view === view && (!workspace || camera.locked === locked)) {
      // Two focus points can overlap here but differ in depth in another view.
      if (notify && command) onNavigate?.(getCamera(),command);
      return;
    }
    Object.assign(camera,{yaw,pitch,scale,grid,view});
    if (workspace) Object.assign(camera,{panX,panY,locked});
    if (workspace && moved) refreshHover = true;
    request();
    if (notify) {
      onCamera?.(getCamera());
      onNavigate?.(getCamera(),command);
    }
  }
  setCamera(initial,false);
  function zoom(delta, event) {
    const scale = clamp(camera.scale * 1.17 ** delta,.45,3.5);
    if (!workspace || !event) return setCamera({scale});
    if (dirty) rebuild();
    if (!view || dirty) return;
    // Keep the projected location under the wheel fixed at the new scale.
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left) * view.w/rect.width - view.w/2;
    const y = (event.clientY-rect.top) * view.h/rect.height - view.h/2;
    const deltaUnit = (camera.scale/scale-1)/view.unit;
    setCamera({scale, panX:camera.panX+x*deltaUnit, panY:camera.panY+y*deltaUnit});
  }
  function frameScale() {
    const frame = {scale:1,panX:0,panY:0};
    if (workspace && model && view) {
      // Keep the default framing unless edits extend past its margins.
      const fit = projection(view.w,view.h,ratio,{...camera,...frame},compact,linkedUnit);
      const halfWidth = fit.axes.reduce((r,[x]) => r + Math.abs(x)/2,0);
      const halfHeight = fit.axes.reduce((r,[,y]) => r + Math.abs(y)/2,0);
      for (const i of model.visible) {
        const [x,y,z] = model.points[i];
        const [u,v] = fit.project(x+.5,y+.5,z+.5);
        frame.scale = Math.min(frame.scale,
          .48*fit.w/(Math.abs(u-fit.w/2)+halfWidth),
          .48*fit.h/(Math.abs(v-fit.h/2)+halfHeight));
      }
    }
    return frame.scale;
  }
  function frameAll() {
    setCamera({scale:frameScale(),panX:0,panY:0},true,{frame:true});
  }
  function focus(xyz) {
    if (!workspace) return;
    if (dirty) rebuild();
    if (!view || dirty) return;
    const hover = xyz ?? pick(pointer,activeTool())?.point;
    const p = hover && inside(hover) ? hover : markers.cursor;
    if (!p || !inside(p)) return;
    const [x,y] = view.project(p[0]+.5,p[1]+.5,p[2]+.5);
    setCamera({scale:Math.max(2,camera.scale),
      panX:camera.panX+(view.w/2-x)/view.unit,panY:camera.panY+(view.h/2-y)/view.unit},true,{focus:p});
  }
  const resize = new ResizeObserver(() => {
    request();
    onResize?.();
  });
  resize.observe(canvas);
  const listen = (type, fn) => canvas.addEventListener(type, fn, {signal:controller.signal, passive:false});
  listen('wheel', e => {
    if (!e.deltaY || e.ctrlKey) return;
    e.preventDefault();
    if (workspace) { pointer = e; updateShift(e); }
    zoom(clamp(-e.deltaY/(e.deltaMode ? 3 : 95), -2, 2),e);
  });
  listen('pointerdown', e => {
    if (!e.isPrimary || (e.button !== 0 && !(workspace && e.button === 1)) || drag) return;
    if (workspace) {
      e.preventDefault();
      canvas.focus({preventScroll:true});
      updateShift(e);
      if (dirty) rebuild();
      if (!view || dirty) return;
    }
    canvas.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, button:e.button, x:e.clientX, y:e.clientY, yaw:camera.yaw, pitch:camera.pitch};
    if (workspace && (shifted || camera.locked)) {
      const rect = canvas.getBoundingClientRect();
      drag.pan = {x:camera.panX, y:camera.panY, dx:view.w/rect.width/view.unit, dy:view.h/rect.height/view.unit};
    }
    pointer = e;
    request(false);
  });
  listen('pointermove', e => {
    if (!e.isPrimary || (drag && drag.id !== e.pointerId)) return;
    pointer = e;
    updateShift(e);
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.hypot(dx,dy) > 4) drag.moving = true;
      if (drag.moving && drag.pan) {
        const pan = drag.pan;
        setCamera({panX: pan.x + dx*pan.dx, panY: pan.y + dy*pan.dy});
      } else if (drag.moving) {
        setCamera({yaw: drag.yaw - dx*.009, pitch: drag.pitch + dy*.007, view:'Orbit'});
      }
    }
    request(false);
  });
  listen('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const click = drag.button === 0 && !drag.moving && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) <= 4;
    drag = null;
    pointer = e.pointerType === 'touch' ? null : e;
    updateShift(e);
    const action = activeTool();
    if (click && action !== 'orbit') {
      const hit = pick(e,action);
      if (hit && inside(hit.point)) {
        const color = action === 'erase' ? 0 : slot;
        if (workspace) onEdit(hit.point,color,action);
        else onEdit(hit.point,color);
      }
    }
    request(false);
  });
  function leave() {
    pointer = null;
    if (workspace && previous) {
      previous = 0;
      onHover(null,activeTool());
    }
    request(false);
  }
  function cancel() {
    drag = null;
    leave();
    shifted = false;
  }
  listen('lostpointercapture', e => { if (drag?.id === e.pointerId) cancel(); });
  listen('pointerleave',leave);
  if (workspace) {
    listen('pointercancel',cancel);
    listen('blur',cancel);
    window.addEventListener('blur',cancel,{signal:controller.signal});
    window.addEventListener('keydown',updateShift,{signal:controller.signal});
    window.addEventListener('keyup',updateShift,{signal:controller.signal});
  }
  return {
    setCells(cells, colors) {
      palette = colors;
      model = surface(cells,colors);
      shadow = footprint(cells);
      request();
    },
    setTool(name, color) {
      if (workspace && (tool !== name || slot !== color)) refreshHover = true;
      tool = name; slot = color;
      request(false);
    },
    setMarkers(next) { markers = next ?? {}; request(false); },
    getCamera,
    setCamera,
    fitUnit() {
      return compactUnit(canvas.clientWidth,canvas.clientHeight,cameraPlane(camera));
    },
    setLinkedUnit(unit) {
      if (unit === linkedUnit) return;
      linkedUnit = unit;
      refreshHover = true;
      request();
    },
    setView(view) { if (Object.hasOwn(angles,view)) setCamera({...angles[view],view}); },
    reset() { setCamera(defaults,true,{frame:true}); },
    frameScale,
    frameAll,
    focus,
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
