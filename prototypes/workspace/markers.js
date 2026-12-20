// Draw over the cached image. Picking IDs and the projection use backing pixels,
// while line widths and the cursor stay the same size in CSS pixels.
const ink = '#0a1019', orange = '#ff8b30', cyan = '#53ebff', red = '#ff4864';
const center = (view, [x,y,z]) => view.project(x+.5, y+.5, z+.5);
const depth = ([x,y,z], [a,b,c]) => x*a + y*b + z*c;

function obscured(view, model, ids, point, [x,y]) {
  if (x < 0 || x >= view.w || y < 0 || y >= view.h) return false;
  const id = ids[Math.floor(y)*view.w + Math.floor(x)];
  if (!id) return false;
  const front = model.points[Math.floor(id/6)];
  return depth(front, view.facing) > depth(point, view.facing) + 1e-6;
}

// Walk the six corners between the nearest and farthest corners of the
// cube. In a cardinal view two edges collapse, leaving an exact square.
function silhouette(view, [x,y,z]) {
  const near = view.facing.map(v => Number(v > 0));
  const path = new Path2D();
  for (const [a,b,c] of [[1,0,0],[1,1,0],[0,1,0],[0,1,1],[0,0,1],[1,0,1]]) {
    const corner = view.project(x + (near[0]^a), y + (near[1]^b), z + (near[2]^c));
    if (a && !b && !c) path.moveTo(...corner);
    else path.lineTo(...corner);
  }
  path.closePath();
  return path;
}

function outline(ctx, path, color, width, ratio) {
  ctx.strokeStyle = ink;
  ctx.lineWidth = (width + 1.8)*ratio;
  ctx.stroke(path);
  ctx.strokeStyle = color;
  ctx.lineWidth = width*ratio;
  ctx.stroke(path);
}

// Show a bounded selection even for a large box without drawing thousands
// of individual hidden edges. The cell count in Settings excludes empty space.
function selectionBox(ctx,view,ratio,points){
  const lo=points[0].slice(),hi=points[0].slice();
  for(const p of points)for(let d=0;d<3;d++){
    lo[d]=Math.min(lo[d],p[d]);
    hi[d]=Math.max(hi[d],p[d]+1);
  }
  const path=new Path2D();
  for(let d=0;d<3;d++)for(let face=0;face<4;face++){
    const p=lo.slice();
    for(let n=0;n<2;n++){
      const axis=(d+1+n)%3;
      if(face&(1<<n))p[axis]=hi[axis];
    }
    path.moveTo(...view.project(...p));
    p[d]=hi[d];path.lineTo(...view.project(...p));
  }
  outline(ctx,path,cyan,1.25,ratio);
}

// Keep the front grid of a brush. Outlining every full voxel would also
// draw all the buried edges through it, especially on oblique views.
function brushFaces(view, point, cells) {
  const path = new Path2D();
  view.facing.forEach((direction, axis) => {
    if (Math.abs(direction) < 1e-7) return;
    const p = point.slice();
    p[axis] += Math.sign(direction);
    if (cells.has(p.join())) return;
    if (direction < 0) p[axis]++;
    const a = (axis + 1)%3, b = (axis + 2)%3;
    path.moveTo(...view.project(...p));
    p[a]++; path.lineTo(...view.project(...p));
    p[b]++; path.lineTo(...view.project(...p));
    p[a]--; path.lineTo(...view.project(...p));
    path.closePath();
  });
  return path;
}

function brush(ctx, view, model, ids, ratio, ghost, overlap) {
  if(ghost.tool==='box'&&ghost.points.length>1)return selectionBox(ctx,view,ratio,ghost.points);
  const danger = ghost.invalid || ghost.tool === 'erase';
  const color = danger ? red : ghost.tool === 'cursor' ? cyan :
    ghost.tool === 'select' ? '#ffffff' : ghost.color;
  const edge = danger || ghost.tool === 'cursor' ? color : '#ffffff';
  const dash = Math.max(1.8*ratio, Math.min(4*ratio, view.unit*.45));
  const points = ghost.points?.length ? ghost.points : [ghost.point];
  const cells = new Set(points.map(p=>p.join()));
  ctx.save();
  for (const point of points) {
    const hidden = obscured(view, model, ids, point, center(view, point));
    const path = cells.size === 1 ? silhouette(view, point) : brushFaces(view, point, cells);
    ctx.fillStyle = color + (hidden ? '50' : '99');
    ctx.fill(path);
    ctx.setLineDash(hidden || ghost.invalid ? [dash, dash*.8] : []);
    const primary = cells.size === 1 || ghost.point.every((n,i)=>n === point[i]);
    ctx.globalAlpha = primary ? 1 : .72;
    outline(ctx, path, edge, primary ? 1.55 : .95, ratio);
    ctx.globalAlpha = 1;
  }
  // Preserve the exact cell footprint even at far zoom. Brackets make a
  // tiny target findable when it doesn't already have a cursor around it.
  if (cells.size === 1 && view.unit < 7*ratio && !overlap) {
    ctx.translate(...center(view, points[0]));
    ctx.scale(ratio, ratio);
    ctx.setLineDash([]);
    const corners = new Path2D('M-7 -3 V-7 H-3 M3 -7 H7 V-3 M7 3 V7 H3 M-3 7 H-7 V3');
    outline(ctx, corners, edge, 1.3, 1);
  }
  ctx.restore();
}

// Show a direction cue if another camera is zoomed past the shared point.
// Inset the ghost one extra step so it cannot cover the cursor arrow.
function edge(ctx, view, ratio, [x,y], color, ghost=false) {
  const {w,h} = view;
  if (x >= 0 && y >= 0 && x < w && y < h) return false;
  const dx=x-w/2,dy=y-h/2,pad=Math.min((ghost?29:10)*ratio,w/4,h/4);
  const t=Math.min((w/2-pad)/Math.abs(dx),(h/2-pad)/Math.abs(dy));
  ctx.save();
  ctx.translate(w/2 + t*dx,h/2 + t*dy);
  ctx.rotate(Math.atan2(dy,dx));
  ctx.scale(ratio,ratio);
  const arrow=new Path2D(ghost?'M7 0 L1 -5 H-6 V5 H1 Z':'M7 0 L-6 -6 L-3 0 L-6 6 Z');
  ctx.fillStyle=color;
  ctx.fill(arrow);
  outline(ctx,arrow,'#fff',1.25,1);
  ctx.restore();
  return true;
}

function cursor(ctx, view, ratio, [x,y], overlap) {
  ctx.translate(x,y);
  ctx.scale(ratio,ratio);
  const radius = overlap ? Math.min(13, Math.max(8, .8*view.unit/ratio+2)) : 8;
  const ring = new Path2D(), arms = new Path2D();
  ring.arc(0,0,radius,0,Math.PI*2);
  for (const sign of [-1,1]) {
    arms.moveTo(sign*(radius-3),0);
    arms.lineTo(sign*(radius+6),0);
    arms.moveTo(0,sign*(radius-3));
    arms.lineTo(0,sign*(radius+6));
  }
  outline(ctx, arms, '#fff', 1.3, 1);
  outline(ctx, ring, orange, 2, 1);
  ctx.setLineDash([Math.PI*radius/4, Math.PI*radius/4]);
  ctx.strokeStyle = '#fff';
  ctx.stroke(ring);
  if (!overlap) {
    ctx.fillStyle = ink;
    ctx.fillRect(-2,-2,4,4);
    ctx.fillStyle = orange;
    ctx.fillRect(-1,-1,2,2);
  }
}

export function drawOverlays(ctx, view, model, ids, ratio, markers) {
  if (!markers) return;
  const {selection,selectedPoints,anchor, ghost, cursor: point} = markers;
  const target = point && center(view, point);
  function overlaps(p) {
    if (!target || !p) return false;
    const [x,y] = center(view, p);
    return Math.hypot(x-target[0], y-target[1]) < 2*ratio;
  }
  ctx.save();
  ctx.lineJoin = 'round';
  if(selectedPoints?.length>1)selectionBox(ctx,view,ratio,selectedPoints);
  else if(selection)outline(ctx,silhouette(view,selection),cyan,1.25,ratio);
  if(anchor)outline(ctx,silhouette(view,anchor),orange,1.5,ratio);
  const overlap = overlaps(ghost?.point);
  if (ghost) {
    brush(ctx, view, model, ids, ratio, ghost, overlap);
    edge(ctx,view,ratio,center(view,ghost.point),ghost.invalid||ghost.tool==='erase'?red:ghost.color,true);
  }
  if (target && !edge(ctx,view,ratio,target,orange)) cursor(ctx, view, ratio, target, overlap || overlaps(selection));
  ctx.restore();
}
