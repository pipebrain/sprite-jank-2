import {exampleFraming, inside, size, slotBuffer} from './model.js';

// The empty one-cell border lets face and ambient occlusion checks use linear offsets.
function gridIndex([sx,sy,sz]) {
  const stride = [1, sx + 2, (sx + 2) * (sy + 2)];
  const volume = stride[2] * (sz + 2);
  const address = ([x, y, z]) => x + 1 + (y + 1) * stride[1] + (z + 1) * stride[2];
  return {stride,volume,address};
}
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
const signedViews = [['Left','Side'], ['Front','Back'], ['Bottom','Top']];

// Exact quarter turns keep orthographic faces on the pixel grid. In screen
// coordinates +Y is down, so a positive turn is clockwise.
const turns = n => (n % 4 + 4) % 4;
function rotate(x, y, roll) {
  switch (turns(roll)) {
    case 1: return [-y,x];
    case 2: return [-x,-y];
    case 3: return [y,-x];
    default: return [x,y];
  }
}

// Lighting is optional for sprites. Palette slots in the document stay exact.
const light = [
  [.92, .94, .99], [.67, .75, .86], [1, 1, 1], [.78, .84, .90],
  [.52, .59, .70], [1.11, 1.09, 1.06],
];
function faceColor(palette, slots, stride, shaded) {
  const rgb = palette.map(hex => hex.slice(1, 7).match(/../g).map(v => parseInt(v, 16)));
  const bytes = new Uint8ClampedArray([0,0,0,255]);
  const pixel = new Uint32Array(bytes.buffer);
  if (!shaded) {
    const flat = rgb.map(color => { bytes.set(color); return pixel[0]; });
    return i => flat[slots[i]];
  }
  const occupied = i => slots[i] ? 1 : 0;
  return (i,n,f) => {
    const axis = f >> 1, a = stride[(axis + 1) % 3], b = stride[(axis + 2) % 3];
    const sides = occupied(n+a) + occupied(n-a) + occupied(n+b) + occupied(n-b);
    const corners = occupied(n+a+b) + occupied(n+a-b) + occupied(n-a+b) + occupied(n-a-b);
    const shade = 1 - .09 * sides - .028 * corners;
    for (let c = 0; c < 3; c++) {
      bytes[c] = (rgb[slots[i]][c] * light[f][c] + (f === 5 ? 7 : 0)) * shade;
    }
    return pixel[0];
  };
}

function surface(cells, palette, {stride,volume,address}) {
  const slots = slotBuffer(volume,palette);
  // Face colours and picking IDs only need space for occupied cells.
  // Reserve ID 0 for unoccupied pixels, even on a one-cell grid.
  const points = [null];
  const colors = new Uint32Array((cells.length + 1) * 6);
  const visible = [];
  for (const cell of cells) slots[address(cell)] = cell[3];
  const color = faceColor(palette,slots,stride,true);
  for (const cell of cells) {
    const i = address(cell);
    let exposed = false;
    for (let f = 0; f < 6; f++) {
      const n = i + (f % 2 ? 1 : -1) * stride[f >> 1];
      if (slots[n]) continue;
      exposed = true;
      colors[points.length*6+f] = color(i,n,f);
    }
    if (exposed) {
      visible.push(points.length);
      points.push(cell.slice(0,3));
    }
  }
  return {slots, points, colors, visible, stride};
}

// Express the compact camera's screen axes in grid coordinates. This also
// works for an inactive tab with a saved camera and no canvas dimensions.
export function cameraPlane(camera) {
  const [sx,sy,sz] = size;
  const kestrel = exampleFraming;
  const preset = angles[camera.view] || home;
  const {yaw = preset.yaw, pitch = preset.pitch} = camera;
  const s = Math.sin(yaw), c = Math.cos(yaw), t = Math.sin(pitch), u = Math.cos(pitch);
  const roll = Number.isInteger(camera.roll) ? turns(camera.roll) : 0;
  const axes = [rotate(c,t*s,roll),rotate(s,-t*c,roll),rotate(0,-u,roll)];
  return {s,c,t,u,roll,kestrel, right:axes.map(a=>a[0]), down:axes.map(a=>a[1]),
    center:[sx/2,sy/2,kestrel ? 22.5-3*t : sz/2]};
}

// Pixels per voxel at 100% zoom. Use the same fit for the canvas and for
// measuring each pane's available space in CSS pixels before linking.
function compactUnit(w, h, {s,c,t,u,roll,kestrel}) {
  if (roll % 2) [w,h] = [h,w];
  if (!kestrel) {
    const [sx,sy,sz] = size;
    const width = sx*Math.abs(c) + sy*Math.abs(s);
    const height = sz*u + (sx*Math.abs(s) + sy*Math.abs(c))*Math.abs(t);
    return .9 * Math.min(w/width,h/height);
  }
  const width = 30 * Math.abs(c) + 16 * Math.abs(s);
  const depth = 16 * Math.abs(c) + 30 * Math.abs(s);
  return Math.min(.92 * w / width, .87 * h / (45 * u + 16 * Math.abs(t)),
    .96 * h / (45 * u + depth * Math.abs(t)));
}

function projection(w, h, ratio, camera, compact, linkedUnit) {
  const [sx,sy] = size;
  const {scale, panX = 0, panY = 0} = camera;
  const plane = cameraPlane(camera);
  const {s,c,t,u,center,roll,right,down} = plane;
  // Use a fixed framing box so edits never shift the camera.
  let unit, floor;
  if (compact || !plane.kestrel) {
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
  let centerX = .5*w + unit * panX;
  if (roll) {
    const [dx,dy] = rotate(0,floor-.5*h,roll);
    centerX += dx;
    floor = .5*h + dy;
  }
  floor += unit * panY;
  const axes = right.map((x,i)=>[unit*x,unit*down[i]]);
  const facing = [s*u, -c*u, t];
  const project = roll ? (x,y,z) => [
    centerX + unit * (right[0]*(x-sx/2) + right[1]*(y-sy/2) + right[2]*z),
    floor + unit * (down[0]*(x-sx/2) + down[1]*(y-sy/2) + down[2]*z),
  ] : (x, y, z) => [
    centerX + unit * (c*(x-sx/2) + s*(y-sy/2)),
    floor + unit * (t*(s*(x-sx/2) - c*(y-sy/2)) - u*z),
  ];
  function ground(x, y) {
    if (t < .04) return null;
    const [dx,dy] = rotate(x-centerX,y-floor,-roll);
    const a = dx / unit, b = dy / (t*unit);
    const p = [Math.floor(sx/2 + c*a + s*b), Math.floor(sy/2 + s*a - c*b), 0];
    return inside(p) ? p : null;
  }
  return {w, h, centerX, floor, unit, s, c, t, roll, axes, facing, project, ground};
}

// Bias exact edge ties by a fraction of a millionth of a pixel so that
// neighbouring faces agree on coverage even on diagonal and cardinal views.
const sampleX = .5 + 1e-7, sampleY = .5 + 4e-8;

// Scan each axis-aligned face as a projected parallelogram. The same spans
// write the image and the picking IDs.
function faceWriter(view, pixels, ids, axis, getColor) {
  const {w, h, axes, facing} = view;
  const face = 2*axis + Number(facing[axis] > 0);
  let [ox, oy] = face % 2 ? axes[axis] : [0, 0];
  let [ax, ay] = axes[(axis+1)%3], [bx, by] = axes[(axis+2)%3];
  if (ay < 0) { ox += ax; oy += ay; ax = -ax; ay = -ay; }
  if (by < 0) { ox += bx; oy += by; bx = -bx; by = -by; }
  const da = ay ? ax/ay : 0, db = by ? bx/by : 0;
  return (x, y, i) => {
    const id = i*6 + face, color = getColor(i,face);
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
        if (ids) ids[j] = id;
      }
    }
  };
}

function renderModel(view, model, pixels, ids) {
  const {colors, points, visible, stride} = model;
  const writers = [];
  view.facing.forEach((v, axis) => {
    if (Math.abs(v) > 1e-7) writers.push(faceWriter(view, pixels, ids, axis, (i,f)=>colors[i*6+f]));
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
    for (const draw of writers) draw(x, y, i);
  }
}

export const maxSpriteSide = 2048;

// Use the selected camera's orientation, independent of viewport size,
// framing, overlays and navigation. Fit the actual projected voxel corners.
export function renderSprite(cells, palette, camera, w, h, shaded=false) {
  if (![w,h].every(n=>Number.isInteger(n) && n>=1 && n<=maxSpriteSide))
    throw Error('Use whole sprite dimensions from 1 to '+maxSpriteSide+' pixels.');
  if (!cells.length) throw Error('Add voxels before exporting a sprite.');
  const {right,down,s,c,t,u} = cameraPlane(camera);
  const facing = [s*u,-c*u,t];
  const dot = (row,x,y,z) => row[0]*x + row[1]*y + row[2]*z;
  const lo = [Infinity,Infinity,Infinity], hi = [-Infinity,-Infinity,-Infinity];
  let left=Infinity, top=Infinity, rightmost=-Infinity, bottom=-Infinity;
  for (const cell of cells) {
    for (let a=0; a<3; a++) {
      lo[a] = Math.min(lo[a],cell[a]);
      hi[a] = Math.max(hi[a],cell[a]);
    }
    const x = cell[0]+.5, y = cell[1]+.5, z = cell[2]+.5;
    const px = dot(right,x,y,z), py = dot(down,x,y,z);
    left = Math.min(left,px);
    rightmost = Math.max(rightmost,px);
    top = Math.min(top,py);
    bottom = Math.max(bottom,py);
  }
  const span = row => Math.abs(row[0])+Math.abs(row[1])+Math.abs(row[2]);
  const unit = Math.min(w/(rightmost-left+span(right)),h/(bottom-top+span(down)));
  const cx = (w-unit*(left+rightmost))/2, cy = (h-unit*(top+bottom))/2;
  const axes = right.map((v,i)=>[unit*v,unit*down[i]]);

  // Sweep the occupied box in the same far-to-near order as renderModel.
  // A single slot grid avoids another surface cache, sort and picking buffer.
  const {stride,volume,address} = gridIndex(hi.map((v,i)=>v-lo[i]+1));
  const slots = slotBuffer(volume,palette), pixels = new Uint32Array(w*h);
  const offset = address(lo.map(v=>-v));
  for (const cell of cells) slots[offset+dot(stride,cell[0],cell[1],cell[2])] = cell[3];
  const color = faceColor(palette,slots,stride,shaded);
  const step = facing.map(v=>v<0 ? -1 : 1);
  const writers = [];
  facing.forEach((v,axis)=>{
    if (Math.abs(v)<=1e-7) return;
    const delta = step[axis]*stride[axis];
    writers.push(faceWriter({w,h,axes,facing},pixels,null,axis,
      (i,f)=>slots[i+delta] ? 0 : color(i,i+delta,f)));
  });
  const start = step.map((v,i)=>v>0 ? lo[i] : hi[i]);
  const stop = step.map((v,i)=>(v>0 ? hi[i] : lo[i])+v);
  for (let z=start[2]; z!==stop[2]; z+=step[2]) {
    for (let y=start[1]; y!==stop[1]; y+=step[1]) {
      const row = offset + y*stride[1] + z*stride[2];
      for (let x=start[0]; x!==stop[0]; x+=step[0]) {
        if (!slots[row+x]) continue;
        const px = cx + unit*dot(right,x,y,z), py = cy + unit*dot(down,x,y,z);
        for (const draw of writers) draw(px,py,row+x);
      }
    }
  }
  if (!pixels.some(Boolean)) throw Error('The sprite would be empty. Choose a larger size.');
  return new Uint8ClampedArray(pixels.buffer);
}

// A soft contact shadow follows the footprint when a foot is edited.
function footprint(cells) {
  const [sx,sy] = size;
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
  const {w, h, t, centerX, floor, unit, roll, axes} = view;
  if (t < .01 || (!roll && floor > h + unit*50*t)) return;
  ctx.save();
  ctx.setTransform(...axes[0], ...axes[1], centerX, floor);
  ctx.globalAlpha = Math.min(1, t*8);
  if (grid) {
    const extent = Math.max(30, .68*(roll % 2 ? h : w)/unit);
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

const planeAxis = {xy:2,xz:1,yz:0};
const autoAxis = {Front:1,Back:1,Side:0,Left:0,Top:2,Bottom:2,Orbit:2};
const axisColor = ['#ef7a83a8','#81d696a8','#6db1ffa8'];

function constructionLayer(plane, camera, cursor) {
  if (plane==='off') return null;
  const axis = plane==='auto' ? autoAxis[camera.view] : planeAxis[plane];
  return {axis,index:cursor?.[axis] ?? Math.floor(size[axis]/2)};
}

// Intersect the orthographic pick ray with the centres of cells in a layer.
// The two projected grid axes also define the exact grid drawn beneath it.
function layerPlane(view,{axis,index}) {
  const a = (axis+1)%3, b = (axis+2)%3;
  const point = [0,0,0];
  point[axis] = index+.5;
  const [x0,y0] = view.project(...point);
  const [ax,ay] = view.axes[a], [bx,by] = view.axes[b];
  const det = ax*by-ay*bx;
  const parallel = Math.abs(view.facing[axis]) < 1e-6;
  return {
    axis,
    pick(x,y,snap=1) {
      if (parallel) return null;
      const p = [0,0,0];
      p[axis] = index;
      p[a] = Math.floor(((x-x0)*by-(y-y0)*bx)/det);
      p[b] = Math.floor(((y-y0)*ax-(x-x0)*ay)/det);
      if (!inside(p)) return null;
      // Snap only within the plane, to valid grid multiples. Test the
      // unsnapped hit first so points outside the grid never attach to it.
      if (snap>1) for (const i of [a,b]) {
        p[i] = snap*Math.min(Math.round(p[i]/snap),Math.floor((size[i]-1)/snap));
      }
      return p;
    },
    draw(ctx,ratio,{spacing,width}) {
      // Automatic divisions depend on the shortest screen-space distance
      // between parallel lines, not just the nominal voxel side.
      const gap = Math.abs(det) / Math.max(Math.hypot(ax,ay),Math.hypot(bx,by));
      const auto = clamp(2**Math.ceil(Math.log2(10*ratio/gap)),1,128);
      const step = spacing==='auto' ? auto : spacing==='brush' ? width : spacing;
      ctx.save();
      function lines(i,j,ux,uy,vx,vy) {
        function line(n,color,weight) {
          ctx.beginPath();
          ctx.moveTo(x0+n*ux,y0+n*uy);
          ctx.lineTo(x0+n*ux+size[j]*vx,y0+n*uy+size[j]*vy);
          ctx.lineWidth = ratio*weight;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
        line(0,axisColor[j],1.35);
        line(size[i],'#adc9df85',1.1);
        if (parallel) return;
        for (let n=step;n<size[i];n+=step) {
          const major = n%(step*8)===0;
          line(n,major?'#b4d1f260':'#a3c7ec34',major?1.15:.8);
        }
      }
      lines(a,b,ax,ay,bx,by);
      lines(b,a,bx,by,ax,ay);
      ctx.restore();
    },
  };
}

const shapes = new Set(['line','rectangle','box']);
const brushes = new Set(['add','erase','paint']);
export const isStrokeTool = action => brushes.has(action) || shapes.has(action) || action==='marquee';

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
  resolveInput, onStroke, onInput, onMarquee,
} = {}) {
  const ctx = canvas.getContext('2d');
  const scene = document.createElement('canvas'), back = scene.getContext('2d');
  const {cursor, touchAction} = canvas.style;
  const controller = new AbortController();
  const workspace = !!drawOverlays;
  const grid = gridIndex(size);
  const {address} = grid;
  const defaults = workspace ? {...home, panX:0, panY:0, roll:0} : home;
  const camera = {...defaults, grid:true};
  if (workspace) camera.locked = false;
  let model, palette, shadow, view, image, pixels, ids, ratio, pointer, drag, linkedUnit;
  let frame = 0, dirty = true, tool = 'orbit', slot = 1, previous = 0;
  let operation, through=false, onProjection, onHandle;
  const places = action => action==='add' || (operation==='add' && (action==='line'||action==='rectangle'));
  let markers = {}, refreshHover = false, cells, slice, layer;
  let construction = {plane:'auto',spacing:'auto',width:1,snap:1};
  let modifiers = '', space = false, pair;
  const touches = new Map();
  canvas.style.touchAction = 'none';

  function prepareModel() {
    if (!cells) return;
    const visible = slice ? cells.filter(p=>p[slice.axis]===slice.index) : cells;
    model = surface(visible,palette,grid);
    shadow = slice ? null : footprint(cells);
    request();
  }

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
    const plane = slice || (workspace && constructionLayer(construction.plane,camera,markers.cursor));
    layer = plane && layerPlane(view,plane);
    if (camera.grid && layer) layer.draw(back,ratio,construction);
    if (!slice) floorPlane(back,view,shadow,!workspace && camera.grid,ratio);
    dirty = false;
    // Overlay handles use CSS pixels and exactly the same fit and pan as the model.
    onProjection?.(projection(width,height,1,camera,compact,linkedUnit));
  }

  function pick(event, action = tool, stroke) {
    if (dirty) rebuild();
    if (!view || dirty || !event) return null;
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left)*view.w/rect.width;
    const y = (event.clientY-rect.top)*view.h/rect.height;
    if (!(x >= 0 && x < view.w && y >= 0 && y < view.h)) return null;
    const id = ids[Math.floor(y)*view.w + Math.floor(x)];
    let axis = id ? (id%6) >> 1 : 2;
    let point;
    const snap = !id && (places(action) || action==='cursor') ? construction.snap : 1;
    if (slice && (places(action) || (!id && (action==='cursor' || shapes.has(action))))) {
      axis = slice.axis;
      point = layer?.pick(x,y,snap);
    } else if (stroke?.plane && (!id || action==='rectangle')) {
      axis = stroke.axis;
      point = stroke.plane.pick(x,y,snap);
    } else if (!slice && !places(action) && markers.anchorAxis!=null &&
               (action==='rectangle' || (action==='line' && !id))) {
      // A second click can fall through a gap. Use the first face just
      // like a drag so the preview and edit stay on the same layer.
      axis = markers.anchorAxis;
      point = layerPlane(view,{axis,index:markers.anchor[axis]}).pick(x,y);
    } else if (id) {
      point = model.points[Math.floor(id/6)].slice();
      if (places(action)) point[axis] += id%2 ? 1 : -1;
    } else if (places(action) || (workspace && action === 'cursor')) {
      if (workspace) {
        if (!layer) return null;
        axis = layer.axis;
        point = layer.pick(x,y,snap);
      } else point = view.ground(x,y);
    }
    // The workspace can preview an out-of-grid Add, but never commit it.
    if (!point || (!workspace && !inside(point)) || (action === 'add' && model.slots[address(point)])) return null;
    return {point, axis:slice?.axis ?? axis};
  }

  function resolve(input) {
    if (resolveInput) {
      const touch = input==='Touch1' || input==='Touch2' || input==='Pinch';
      return resolveInput(touch ? input : modifiers+input);
    }
    if (input==='Wheel' || input==='Pinch') return 'pointer.zoom';
    if (input==='Mouse2' || input==='Touch2') return input==='Touch2' || modifiers.includes('Shift+') ? 'pointer.pan' : 'pointer.orbit';
    if (input==='Mouse1' || input==='Touch1') return modifiers.includes('Shift+') ? 'pointer.cursor' : 'pointer.apply';
  }
  function actionFor(command) {
    if (command==='pointer.cursor') return 'cursor';
    if (command==='pointer.sample') return 'eyedropper';
    if (command==='pointer.apply') return tool;
    return null;
  }
  function activeTool() {
    if (!workspace) return tool;
    return drag ? drag.action : actionFor(resolve(pointer?.pointerType==='touch'?'Touch1':'Mouse1'));
  }
  function updateModifiers(e) {
    if (!workspace) return;
    if (e.code==='Space' || e.key===' ') space = e.type==='keydown';
    const next = (e.ctrlKey?'Ctrl+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+
      (e.metaKey?'Meta+':'')+(space?'Space+':'');
    if (modifiers===next) return;
    modifiers = next;
    if (!pointer || drag) return;
    refreshHover = true;
    request(false);
  }
  function draw() {
    frame = 0;
    const action = activeTool();
    const hit = pick(drag?.moving || !action || pair ? null : pointer,action);
    const current = hit ? address(hit.point) : 0;
    const notify = previous !== current || (hit && refreshHover);
    previous = current;
    refreshHover = false;
    if (notify) {
      if (workspace) onHover(hit?.point ?? null,action);
      else onHover(hit?.point ?? null);
    }
    canvas.style.cursor = drag?.mode==='marquee' ? 'crosshair' : pair || (drag?.moving&&!drag.stroke) ? 'grabbing' :
      !action || action === 'orbit' ? 'grab' : 'crosshair';
    if (!view || dirty) return;
    ctx.clearRect(0,0,view.w,view.h);
    ctx.drawImage(scene,0,0);
    if (workspace) drawOverlays(ctx,view,model,ids,ratio,markers);
    else if (hit && tool !== 'orbit') highlight(ctx,view,hit,palette[slot],tool,ratio);
    if (drag?.marquee) {
      const [x,y,right,bottom]=drag.marquee;
      ctx.save();
      ctx.fillStyle='#53ebff1c';
      ctx.fillRect(x,y,right-x,bottom-y);
      ctx.lineWidth=ratio;
      ctx.strokeStyle='#152332';
      ctx.strokeRect(x,y,right-x,bottom-y);
      ctx.setLineDash([5*ratio,3*ratio]);
      ctx.strokeStyle='#7bf1ff';
      ctx.strokeRect(x,y,right-x,bottom-y);
      ctx.restore();
    }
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
    const roll = workspace && Number.isInteger(next.roll) ? turns(next.roll) : camera.roll;
    const [px,py] = roll===camera.roll ? [camera.panX,camera.panY] :
      rotate(camera.panX,camera.panY,roll-camera.roll);
    const panX = Number.isFinite(next.panX) ? next.panX : px;
    const panY = Number.isFinite(next.panY) ? next.panY : py;
    const locked = typeof next.locked === 'boolean' ? next.locked : camera.locked;
    const moved = camera.yaw !== yaw || camera.pitch !== pitch || camera.scale !== scale ||
      (workspace && (camera.panX !== panX || camera.panY !== panY || camera.roll !== roll));
    if (!moved && camera.grid === grid && camera.view === view && (!workspace || camera.locked === locked)) {
      // Two focus points can overlap here but differ in depth in another view.
      if (notify && command) onNavigate?.(getCamera(),command);
      return;
    }
    Object.assign(camera,{yaw,pitch,scale,grid,view});
    if (workspace) Object.assign(camera,{panX,panY,locked,roll});
    if (workspace && moved) refreshHover = true;
    request();
    if (notify) {
      onCamera?.(getCamera());
      onNavigate?.(getCamera(),command);
    }
  }
  setCamera(initial,false);
  function panBy(dx,dy) {
    if (!workspace || (!dx && !dy)) return;
    if (!view) rebuild();
    if (!view) return;
    const rect = canvas.getBoundingClientRect();
    setCamera({panX:camera.panX+dx*view.w/rect.width/view.unit,
      panY:camera.panY+dy*view.h/rect.height/view.unit});
  }
  function orbitBy(dx,dy) {
    if (camera.locked || (!dx && !dy)) return;
    if (camera.roll) [dx,dy] = rotate(dx,dy,camera.roll);
    setCamera({yaw:camera.yaw+dx*rad,pitch:camera.pitch+dy*rad,view:'Orbit'});
  }
  function setView(view) {
    if (Object.hasOwn(angles,view)) setCamera({...angles[view],view,roll:0});
  }
  function orient(direction) {
    if (!workspace || !Array.isArray(direction) || direction.length!==3 ||
        !direction.every(n=>[-1,0,1].includes(n)) || !direction.some(Boolean)) return;
    const [x,y,z] = direction;
    if (Math.abs(x)+Math.abs(y)+Math.abs(z)===1) {
      const axis = direction.findIndex(Boolean);
      return setView(signedViews[axis][Number(direction[axis]>0)]);
    }
    setCamera({yaw:Math.atan2(x,-y),pitch:Math.atan2(z,Math.hypot(x,y)),view:'Orbit',roll:0});
  }
  function flip() {
    const pair = signedViews.find(names=>names.includes(camera.view));
    if (pair) {
      const view = pair.find(name=>name!==camera.view);
      setCamera({...angles[view],view});
    } else {
      setCamera({yaw:camera.yaw+Math.PI,pitch:-camera.pitch});
    }
  }
  function zoom(delta, event, from = event) {
    const scale = clamp(camera.scale * 1.17 ** delta,.45,3.5);
    if (!workspace || !event) return setCamera({scale});
    if (dirty) rebuild();
    if (!view || dirty) return;
    // Keep the world point beneath the wheel or moving pinch midpoint.
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX-rect.left) * view.w/rect.width - view.w/2;
    const y = (event.clientY-rect.top) * view.h/rect.height - view.h/2;
    const deltaUnit = (camera.scale/scale-1)/view.unit;
    const dx = (event.clientX-from.clientX)*view.w/rect.width/view.unit;
    const dy = (event.clientY-from.clientY)*view.h/rect.height/view.unit;
    setCamera({scale, panX:camera.panX+x*deltaUnit+dx, panY:camera.panY+y*deltaUnit+dy});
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
    const action = activeTool();
    const hover = xyz ?? markers.ghost?.point ?? (action && pick(pointer,action)?.point);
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
  function listen(type,fn) {
    const options={signal:controller.signal, passive:false};
    canvas.addEventListener(type,fn,options);
    // The SVG handles are siblings of the canvas. Route their initial hit
    // through the same input profile, capture, pinch and cancellation logic.
    if (workspace && (type==='pointerdown'||type==='wheel')) {
      canvas.parentElement.addEventListener(type,e=>{
        if (onHandle && e.target.closest('.transform-handles')) fn(e);
      },options);
    }
  }
  function leave() {
    pointer = null;
    if (workspace && previous) {
      previous = 0;
      onHover(null,activeTool());
    }
    request(false);
  }
  function finishStroke(phase) {
    if (drag?.mode==='handle') onHandle?.(phase,drag.handle,drag.event);
    if (drag?.mode==='marquee') {
      if (drag.marquee) onMarquee(phase,phase==='cancel'?[]:drag.points);
      else if (phase==='end') {
        const hit=pick(drag.anchor,'marquee');
        onMarquee('end',hit?[hit.point]:[]);
      }
    }
    if (drag?.stroke) onStroke(phase,drag.last,drag.slot,drag.action,drag.axis);
    drag = null;
  }
  function marquee(e) {
    if (dirty) rebuild();
    if (dirty) return;
    const rect=canvas.getBoundingClientRect();
    const x=px=>clamp((px-rect.left)*view.w/rect.width,0,view.w);
    const y=py=>clamp((py-rect.top)*view.h/rect.height,0,view.h);
    const left=x(Math.min(drag.x,e.clientX)), right=x(Math.max(drag.x,e.clientX));
    const top=y(Math.min(drag.y,e.clientY)), bottom=y(Math.max(drag.y,e.clientY));
    const phase=drag.marquee?'update':'begin';
    drag.marquee=[left,top,right,bottom];
    drag.points=marqueePoints(left,top,right,bottom);
    onMarquee(phase,drag.points);
  }
  function marqueePoints(left,top,right,bottom){
    const points=[];
    if (through) {
      // The picking buffer has no buried cells. Project the complete model.
      for (const p of cells) {
        if (slice && p[slice.axis]!==slice.index) continue;
        const [u,v]=view.project(p[0]+.5,p[1]+.5,p[2]+.5);
        if (u>=left && u<=right && v>=top && v<=bottom) points.push(p.slice(0,3));
      }
    } else {
      // Accept even a partially visible face. Several faces can refer to one voxel.
      const seen=new Set();
      for (let row=Math.floor(top);row<bottom;row++) {
        for (let i=row*view.w+Math.floor(left),end=row*view.w+right;i<end;i++) {
          if (ids[i]) seen.add(Math.floor(ids[i]/6));
        }
      }
      for (const index of seen) points.push(model.points[index]);
    }
    return points;
  }
  function cancel() {
    finishStroke('cancel');
    touches.clear();
    pair = null;
    leave();
    space = false;
    modifiers = '';
  }
  function startStroke() {
    const {action,start} = drag;
    if (!start || !inside(start.point)) return;
    drag.stroke = true;
    drag.axis = start.axis;
    drag.last = start.point;
    if (!slice && shapes.has(action)) {
      drag.plane = layerPlane(view,{axis:start.axis,index:start.point[start.axis]});
    }
    onStroke('begin',start.point,drag.slot,action,start.axis);
  }
  function trace(event) {
    // Sample the visible surface, not a 3D line through a limb and the torso
    // behind it. Shape tools use only the endpoint and the initial face.
    const {action,lastX,lastY} = drag;
    const dx = event.clientX-lastX, dy = event.clientY-lastY;
    const step = Math.max(.5,.55*view.unit/ratio);
    const count = shapes.has(action) ? 1 : clamp(Math.ceil(Math.hypot(dx,dy)/step),1,512);
    for (let i=1; i<=count; i++) {
      const hit = pick({clientX:lastX+dx*i/count,clientY:lastY+dy*i/count},action,drag);
      if (!hit || !inside(hit.point) || address(drag.last)===address(hit.point)) continue;
      drag.last = hit.point;
      onStroke('update',drag.last,drag.slot,action,drag.axis);
    }
  }
  function moveDrag(e) {
    const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
    if (!drag.moving) {
      if (Math.hypot(dx,dy)<=4) return;
      drag.moving = true;
      if (drag.mode==='stroke') startStroke();
    }
    if (drag.mode==='handle') {
      drag.event=e;
      onHandle?.('update',drag.handle,e);
    }
    else if (drag.mode==='marquee') marquee(e);
    else if (drag.stroke) trace(e);
    else if (drag.mode==='pan') panBy(e.clientX-drag.lastX,e.clientY-drag.lastY);
    else if (drag.mode==='zoom') zoom((drag.lastY-e.clientY)/55,drag.anchor);
    else if (drag.mode==='orbit') {
      const [x,y] = rotate(-dx*.009,dy*.007,camera.roll);
      setCamera({yaw:drag.yaw+x,pitch:drag.pitch+y,view:'Orbit'});
    }
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;
  }
  function twoFingers() {
    const [a,b] = touches.values();
    return {clientX:(a.clientX+b.clientX)/2, clientY:(a.clientY+b.clientY)/2,
      distance:Math.max(1,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
  }
  function movePair() {
    const prev = pair, next = pair = twoFingers();
    const motion = resolve('Touch2');
    const pan = motion==='pointer.pan' || (motion==='pointer.orbit' && camera.locked);
    const dx = next.clientX-prev.clientX, dy = next.clientY-prev.clientY;
    if (motion==='pointer.zoom' || resolve('Pinch')==='pointer.zoom') {
      zoom(Math.log(next.distance/prev.distance)/Math.log(1.17),next,pan?prev:next);
    } else if (pan) panBy(dx,dy);
    if (!pan && motion==='pointer.orbit') orbitBy(-dx*.009/rad,dy*.007/rad);
  }
  listen('wheel', e => {
    if ((!workspace && !e.deltaY) || (e.ctrlKey && !resolveInput)) return;
    updateModifiers(e);
    const command = resolve('Wheel');
    if (!command || (!e.deltaX && !e.deltaY)) return;
    e.preventDefault();
    if (workspace) pointer = e;
    if (command==='pointer.zoom') zoom(clamp(-e.deltaY/(e.deltaMode?3:95),-2,2),e);
    else if (command==='pointer.pan') panBy(-e.deltaX,-e.deltaY);
    else if (command==='pointer.orbit') orbitBy(-e.deltaX*.1,-e.deltaY*.1);
    else onInput?.(command);
  });
  listen('pointerdown', e => {
    const touch = workspace && e.pointerType==='touch';
    if (touch && drag && !touches.has(drag.id)) return;
    if (!touch && (!e.isPrimary || drag || pair || (!workspace && e.button!==0))) return;
    updateModifiers(e);
    const input = touch?'Touch1':['Mouse1','Mouse2','Mouse3'][e.button];
    if (!input) return;
    const command = resolve(input);
    if (!command && !touch) return;
    if (workspace) {
      e.preventDefault();
      canvas.focus({preventScroll:true});
      if (dirty) rebuild();
      if (!view || dirty) return;
    }
    if (touch) {
      canvas.setPointerCapture(e.pointerId);
      touches.set(e.pointerId,e);
      if (touches.size>1) {
        // A second contact takes over the gesture, including any uncommitted
        // brush preview. Wait for both fingers to lift before the next tap.
        finishStroke('cancel');
        pair = twoFingers();
        leave();
        return;
      }
    }
    if (!command) return;
    if (!command.startsWith('pointer.')) {
      onInput?.(command);
      return;
    }
    if (!touch) canvas.setPointerCapture(e.pointerId);
    const handle=onHandle && command==='pointer.apply' && e.target.closest('[data-handle]')?.dataset.handle;
    const action = handle ? null : actionFor(command);
    // Rotation lock changes the orbit fallback. Explicit gestures and tool
    // strokes keep their bindings even when the camera cannot rotate.
    let mode = camera.locked ? 'pan' : 'orbit';
    if (handle) mode = 'handle';
    else if (command==='pointer.zoom') mode = 'zoom';
    else if (command==='pointer.pan' || command==='pointer.cursor') mode = 'pan';
    else if (command==='pointer.apply' && action==='marquee' && onMarquee) mode = 'marquee';
    else if (command==='pointer.apply' && onStroke && isStrokeTool(action)) mode = 'stroke';
    drag = {id:e.pointerId, action, mode, handle, event:e, slot:action==='erase'||(action===tool&&operation==='erase')?0:slot,
      x:e.clientX, y:e.clientY, lastX:e.clientX, lastY:e.clientY, yaw:camera.yaw, pitch:camera.pitch,
      anchor:e, start:mode==='stroke'?pick(e,action):null};
    if (handle) onHandle('begin',handle,e);
    pointer = e;
    request(false);
  });
  listen('pointermove', e => {
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId,e);
      if (pair) {
        if (touches.size===2) movePair();
        return;
      }
    }
    if (!e.isPrimary || pair || (drag && drag.id!==e.pointerId)) return;
    pointer = e;
    updateModifiers(e);
    if (drag) moveDrag(e);
    request(false);
  });
  listen('pointerup', e => {
    if (touches.delete(e.pointerId) && pair) {
      if (!touches.size) pair = null;
      else if (touches.size===2) pair = twoFingers();
      request(false);
      return;
    }
    if (!drag || drag.id!==e.pointerId) return;
    if (workspace && (e.clientX!==drag.lastX || e.clientY!==drag.lastY)) moveDrag(e);
    const {moving,action,slot:color} = drag;
    const click = !moving && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=4;
    finishStroke('end');
    pointer = e.pointerType==='touch' ? null : e;
    updateModifiers(e);
    if (click && action && action!=='orbit' && action!=='marquee') {
      const hit = pick(e,action);
      if (hit && inside(hit.point)) {
        if (workspace && onStroke) onEdit(hit.point,color,action,hit.axis);
        else if (workspace) onEdit(hit.point,color,action);
        else onEdit(hit.point,color);
      }
    }
    request(false);
  });
  listen('lostpointercapture', e => { if (drag?.id===e.pointerId || touches.has(e.pointerId)) cancel(); });
  listen('pointerleave',leave);
  if (workspace) {
    listen('contextmenu',e=>{if (resolve('Mouse3')) e.preventDefault();});
    listen('pointercancel',cancel);
    listen('blur',cancel);
    window.addEventListener('blur',cancel,{signal:controller.signal});
    window.addEventListener('keydown',e=>{
      if (e.key==='Escape' && (drag || pair)) {
        // A cancelled selection or handle drag consumes Escape. Only a
        // second press should reach the workspace's deselect shortcut.
        if (drag?.mode==='marquee'||drag?.mode==='handle') e.preventDefault();
        cancel();
      }
      else updateModifiers(e);
    },{signal:controller.signal,capture:true});
    window.addEventListener('keyup',updateModifiers,{signal:controller.signal});
  }
  return {
    isVisible() { return !!(canvas.clientWidth && canvas.clientHeight && canvas.getClientRects().length); },
    marqueeBetween(a,b) {
      if(dirty)rebuild();
      if(!view||dirty)throw Error('Choose a visible viewport.');
      const centre=p=>view.project(p[0]+.5,p[1]+.5,p[2]+.5);
      const [x,y]=centre(a),[u,v]=centre(b);
      // Include both endpoints even when a line has zero screen width.
      return marqueePoints(Math.max(0,Math.min(x,u)-.5),Math.max(0,Math.min(y,v)-.5),
        Math.min(view.w,Math.max(x,u)+.5),Math.min(view.h,Math.max(y,v)+.5));
    },
    focusCanvas() { canvas.focus({preventScroll:true}); },
    setCells(next, colors) {
      cells = next;
      palette = colors;
      prepareModel();
    },
    setSlice(next) {
      const {axis,index} = next || {};
      if (!workspace || (axis===slice?.axis && index===slice?.index)) return;
      if (next && (!Number.isInteger(axis) || !Number.isInteger(index) ||
          axis<0 || axis>2 || index<0 || index>=size[axis])) return;
      if (drag) finishStroke('cancel');
      slice = next ? {axis,index} : null;
      refreshHover = true;
      prepareModel();
    },
    setTool(name, color, op = name==='line'||name==='rectangle'?'add':name, selectThrough=false) {
      const changed=tool!==name||operation!==op||selectThrough!==through;
      if (workspace && changed && ['stroke','marquee','handle'].includes(drag?.mode)) finishStroke('cancel');
      if (workspace && (changed || slot !== color)) refreshHover = true;
      tool = name; slot = color; operation = op; through=selectThrough;
      request(false);
    },
    watchProjection(listener,handler) {
      onProjection=listener;
      onHandle=handler;
      request();
      return ()=>{
        if (onProjection!==listener) return;
        onProjection=onHandle=null;
        if (drag?.mode==='handle') drag=null;
      };
    },
    setMarkers(next) {
      const moved = !slice && layer && markers.cursor?.[layer.axis]!==next?.cursor?.[layer.axis];
      markers = next ?? {};
      if (moved) refreshHover = true;
      request(!!moved);
    },
    setConstruction({plane='auto',spacing='auto',width=1,snap=1}) {
      const validStep = n=>Number.isSafeInteger(n) && n>0;
      if (!workspace || !['auto','off','xy','xz','yz'].includes(plane) ||
          (!['auto','brush'].includes(spacing) && !validStep(spacing)) ||
          !validStep(width) || !validStep(snap)) return;
      const redraw = construction.plane!==plane || construction.spacing!==spacing ||
        (spacing==='brush' && construction.width!==width);
      if (redraw || construction.snap!==snap) {
        refreshHover = true;
        request(redraw);
      }
      construction = {plane,spacing,width,snap};
    },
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
    setView,orient,flip,
    rollBy(n) {
      if (workspace && Number.isInteger(n)) setCamera({roll:camera.roll+n});
    },
    reset() { setCamera(defaults,true,{frame:true}); },
    frameScale,
    frameAll,
    focus,
    panBy,
    orbitBy,
    zoom,
    turn(degrees) {
      if (degrees && Number.isFinite(degrees)) {
        setCamera({yaw:camera.yaw + degrees * rad, pitch:camera.pitch, view:'Orbit'});
      }
    },
    setGrid(enabled) { setCamera({grid:!!enabled}); },
    destroy() {
      if (drag?.stroke||drag?.marquee) finishStroke('cancel');
      onProjection=onHandle=null;
      controller.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
      canvas.style.cursor = cursor;
      canvas.style.touchAction = touchAction;
    },
  };
}
