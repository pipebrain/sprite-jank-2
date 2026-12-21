// Grid coordinates are integers. Image space is top-left, y down. +Z is up.
export const exampleSize=Object.freeze([32,20,48]);
export const size=[...exampleSize];
function projections([sx,sy,sz]) {
  return [
    {view:'front', label:'Front', width:sx, height:sz, ray:([x,y,z]) => [x,sz-1-z,y]},
    {view:'left',  label:'Side',  width:sy, height:sz, ray:([x,y,z]) => [y,sz-1-z,sx-1-x]},
    {view:'top',   label:'Top',   width:sx, height:sy, ray:([x,y,z]) => [x,sy-1-y,sz-1-z]},
  ];
}
export const views=projections(size);
// One active document per editor. Keep references held by the viewport and
// tools stable. A pending file or example must never alter this active grid.
export let exampleFraming=true;
export function configureGrid(dimensions,example=false) {
  exampleFraming=example;
  size.splice(0,3,...dimensions);
  views.splice(0,3,...projections(dimensions));
}
export const key = ([x,y,z]) => x + size[0] * (y + z*size[1]);
export const inside = p => p.length >= 3 && size.every((n,i) => Number.isInteger(p[i]) && p[i]>=0 && p[i]<n);
const alphabet = '.123456789ABC';

// Slot zero is always empty. Only a full 256-colour palette needs a
// second byte to distinguish its last opaque colour from transparency.
export function slotBuffer(length,palette) {
  return palette?.length>256 ? new Uint16Array(length) : new Uint8Array(length);
}

export function renderView(cells, {width,height,ray}) {
  let slots = new Uint8Array(width*height);
  // A ray can cross 512 cells. Depth 255 is a valid voxel coordinate.
  const depth = new Uint16Array(width*height).fill(0xffff);
  for (const cell of cells) {
    // Projections can also be rendered directly from a cell list, without
    // the owning document. Widen once on demand, preserving earlier pixels.
    if (cell[3]>255 && slots.BYTES_PER_ELEMENT===1) slots=new Uint16Array(slots);
    const [u,v,d] = ray(cell), i = v*width + u;
    if (d < depth[i]) {
      slots[i] = cell[3];
      depth[i] = d;
    }
  }
  return slots;
}

export function rgba(slots, palette) {
  const data = new Uint8ClampedArray(slots.length*4);
  const colors = palette.map(c => [...c.slice(1,7).match(/../g).map(hex=>parseInt(hex,16)),255]);
  slots.forEach((s,i)=>{ if (s) data.set(colors[s],i*4); });
  return data;
}

export function quantize(data, palette) {
  const slots = slotBuffer(data.length/4,palette);
  const colors = palette.map(hex=>parseInt(hex.slice(1,7),16));
  const matches = new Map();
  // Resolve exact matches up front. Duplicate entries and equidistant
  // shades use the first matching slot, just like the original importer.
  for(let s=colors.length-1;s>0;s--)matches.set(colors[s],s);
  for (let i=0;i<slots.length;i++) {
    if (data[4*i+3] < 128) continue;
    const r=data[4*i],g=data[4*i+1],b=data[4*i+2],rgb=(r<<16)|(g<<8)|b;
    let slot=matches.get(rgb);
    if (slot===undefined) {
      let min=Infinity;
      for(let s=1;s<colors.length;s++){
        const color=colors[s];
        const dr=(color>>16)-r, dg=((color>>8)&255)-g, db=(color&255)-b;
        const delta=dr*dr+dg*dg+db*db;
        if(delta<min){min=delta;slot=s;}
      }
      matches.set(rgb,slot);
    }
    slots[i]=slot;
  }
  return slots;
}

function registration(ref,view) {
  const left = Math.floor((view.width-ref.width)/2)+ref.x;
  const top = (view.view==='top' ? Math.floor((view.height-ref.height)/2) : view.height-ref.height)+ref.y;
  return {left,top};
}

// Register the source pixels independently of the palette-indexed mask.
// Preserve partial alpha and all RGB channels, even below the mask threshold.
export function registeredRGBA(ref,view) {
  const data=new Uint8ClampedArray(view.width*view.height*4);
  const {left,top}=registration(ref,view);
  const x0=Math.max(0,-left), x1=Math.min(ref.width,view.width-left);
  const y0=Math.max(0,-top), y1=Math.min(ref.height,view.height-top);
  if(x1<=x0)return data;
  for(let y=y0;y<y1;y++){
    const row=y*ref.width;
    data.set(ref.rgba.subarray(4*(row+x0),4*(row+x1)),4*((top+y)*view.width+left+x0));
  }
  return data;
}

// Offsets never mutate the underlying pixels, even if part of a view moves outside the grid.
export function registered(ref, view) {
  const length=view.width*view.height;
  const wide=ref.slots instanceof Uint16Array || (Array.isArray(ref.slots)&&ref.slots.some(s=>s>255));
  const slots=wide ? new Uint16Array(length) : new Uint8Array(length);
  let clipped = 0;
  const {left,top}=registration(ref,view);
  ref.slots.forEach((s,i)=>{
    if (!s) return;
    const u=i%ref.width+left, v=Math.floor(i/ref.width)+top;
    if (u<0 || v<0 || u>=view.width || v>=view.height) clipped++;
    else slots[v*view.width+u]=s;
  });
  return {slots,clipped};
}

export function example(pristine, shifted=false) {
  const refs = pristine.map(r=>({...r,slots:r.slots.slice(),x:0,y:0,enabled:true}));
  if (shifted) {
    const r=refs[1];
    const {slots,clipped} = registered({...r,y:-3},projections(exampleSize)[1]);
    if (clipped) throw Error('Shifted example needs three empty rows above the antenna.');
    refs[1]={...r,slots,shifted:true};
  }
  return refs;
}

export function requestFor(refs,dimensions=size) {
  const planes=projections(dimensions);
  const inputs = [];
  refs.forEach((ref,i) => {
    if (!ref.enabled) return;
    const {view,width,height}=planes[i];
    const {slots}=registered(ref,planes[i]);
    const legend = {};
    const rows = Array.from({length:height},(_,v)=>{
      let row = '';
      for (const s of slots.subarray(v*width,(v+1)*width)) {
        if (s>=alphabet.length) throw Error('Invalid palette slot.');
        if (s) legend[alphabet[s]] = s;
        row += alphabet[s];
      }
      return row;
    });
    inputs.push({view,rows,legend});
  });
  if (inputs.length<2) throw Error('Keep at least two references enabled.');
  return {size:[...dimensions],origin:[0,0,0],cellsPerPixel:1,coverage:0.5,views:inputs};
}

// The truth model is used only for evaluation, never in the worker request or edit path.
export function compare(sets, extraMissing=0) {
  const [expected, actual]=sets;
  let hit=0, missing=extraMissing, excess=0;
  expected.forEach((slot,i)=>{
    if (slot) { if (actual[i]) hit++; else missing++; }
    else if (actual[i]) excess++;
  });
  return {hit,missing,excess,iou:hit/(hit+missing+excess || 1)};
}

export function measurements(cells, refs, truthCells) {
  const masks=refs.map((ref,i)=>{
    const target=registered(ref,views[i]);
    const projected=renderView(cells,views[i]);
    return {...compare([target.slots,projected],target.clipped), clipped:target.clipped,
            target:target.slots,projected,enabled:ref.enabled};
  });
  const active=masks.filter(m=>m.enabled);
  const sum=field=>active.reduce((n,m)=>n+m[field],0);
  const hit=sum('hit'), missing=sum('missing'), excess=sum('excess');
  const occupancy = input => {
    const occupied = new Uint8Array(size[0]*size[1]*size[2]);
    for (const c of input) occupied[key(c)] = 1;
    return occupied;
  };
  const volume = truthCells && !refs.some(r=>r.custom)
    ? compare([occupancy(truthCells),occupancy(cells)]) : null;
  return {masks,hit,missing,excess,clipped:sum('clipped'),iou:hit/(hit+missing+excess || 1),volume};
}

export function materialize(doc) {
  if (!doc.edits.size) return doc.base;
  const result=doc.base.filter(c=>!doc.edits.has(key(c)));
  for (const cell of doc.edits.values()) if (cell[3]) result.push(cell);
  return result.sort((a,b)=>a[0]-b[0] || a[1]-b[1] || a[2]-b[2]);
}

export function editCell(doc,point,slot) {
  return editCells(doc,[point],slot);
}

function validSlot(doc,slot) {
  return Number.isInteger(slot) && slot>=0 && slot<(doc.palette?.length??alphabet.length);
}

// A brush or flood fill is one transaction. Index the base once and copy the
// override map only on the first real change, even for a large selection.
export function editCells(doc,points,slot) {
  if (doc.blocked || !validSlot(doc,slot)) return doc;
  return writeCells(doc,points,slot);
}

// A transform can change several colours and clear vacated cells at once.
// Use the same sparse overrides and no-op rules as a uniform brush stroke.
export function editPatch(doc,cells) {
  if(doc.blocked||!cells.length)return doc;
  // Reject the entire transform if either endpoint of a swap is invalid.
  if(cells.some(c=>c.length!==4||!inside(c)||!validSlot(doc,c[3])))return doc;
  return writeCells(doc,cells);
}

function writeCells(doc,points,uniform) {
  // One or two bytes per grid cell (at most 4 MiB) avoid building millions of
  // temporary [key, colour] pairs when painting a dense base.
  const base=points.length>1&&doc.base.length ? slotBuffer(size[0]*size[1]*size[2],doc.palette) : null;
  if(base)for(const cell of doc.base)base[key(cell)]=cell[3];
  let edits=doc.edits;
  for(const point of points){
    if(uniform!==undefined&&(point.length!==3||!inside(point)))continue;
    const slot=uniform??point[3];
    const id=key(point);
    const original=(base ? base[id] : doc.base.find(c=>key(c)===id)?.[3]) ?? 0;
    if((edits.get(id)?.[3] ?? original)===slot)continue;
    if(edits===doc.edits)edits=new Map(edits);
    if(original===slot)edits.delete(id);
    else edits.set(id,[point[0],point[1],point[2],slot]);
  }
  return edits===doc.edits?doc:{...doc,edits};
}

export async function rebuild(previous,refs,solve,reset=false,dimensions=size) {
  const input=requestFor(refs,dimensions);
  let cells=[];
  if (input.views.every(v=>Object.keys(v.legend).length)) {
    const result=await solve(input);
    if (result.error) throw Error(result.error);
    cells=result.cells;
  }
  if (!cells.length) {
    if (!previous) throw Error('The starting references have no intersection.');
    return {...previous,refs,blocked:true};
  }
  const candidate={refs,base:cells,edits:reset || !previous ? new Map() : previous.edits,blocked:false};
  if (previous && !materialize(candidate).length) return {...previous,refs,blocked:true};
  return candidate;
}

export function history(state,action) {
  if(action?.type==='replaceDocument')return {past:[],present:action.doc,future:[]};
  const {past,present,future}=state;
  if (action==='undo') return past.length ? {past:past.slice(0,-1),present:past.at(-1),future:[present,...future]} : state;
  if (action==='redo') return future.length ? {past:[...past,present],present:future[0],future:future.slice(1)} : state;
  const next=typeof action==='function' ? action(present) : action;
  if (next===present) return state;
  return {past:present?[...past.slice(-63),present]:[],present:next,future:[]};
}
