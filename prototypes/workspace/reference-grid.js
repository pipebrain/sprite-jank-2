import {maxGridCells,validateGuidePixels,validateSize} from './project-file.js';

// Image columns and rows project onto these grid axes in model.js.
const planes=[
  {label:'Front',across:0,up:2},
  {label:'Side',across:1,up:2},
  {label:'Top',across:0,up:1}
];

export function referenceSize(size,index,{width,height}){
  const {across,up}=planes[index];
  const next=[...size];
  next[across]=Math.max(size[across],width);
  next[up]=Math.max(size[up],height);
  return next;
}

export function newReferenceSize(index,{width,height}){
  const {across,up}=planes[index];
  const depth=Math.min(16,Math.floor(maxGridCells/(width*height)));
  const size=[depth,depth,depth];
  size[across]=width;
  size[up]=height;
  return validateSize(size);
}

function keepGuide(ref,{across,up},before,after,Slots){
  const width=after[across],height=after[up];
  if(!ref)return {width,height,x:0,y:0,enabled:false,slots:new Slots(width*height)};
  // registered() centres columns and anchors rows at the bottom, except
  // for Top. Its rows run down from +Y, so the lower margin rounds up.
  const x=ref.x+Math.floor((before[across]-ref.width)/2)-Math.floor((width-ref.width)/2);
  const y=up===1?ref.y+Math.ceil((height-ref.height)/2)-Math.ceil((before[up]-ref.height)/2):ref.y;
  return {...ref,x,y};
}

// Build a single history entry without changing the editor's active grid.
export function growForReference(doc,index,reference){
  if(doc.example)throw Error('Kestrel reconstruction uses a fixed grid.');
  if(!Number.isInteger(index)||!planes[index])throw Error('Choose Front, Side or Top.');
  const size=validateSize(referenceSize(doc.size,index,reference));
  const {width,height}=reference;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)
    throw Error('Invalid reference pixels.');
  validateGuidePixels(reference,doc.palette);
  const Slots=doc.palette.length>256?Uint16Array:Uint8Array;
  const refs=planes.map((plane,i)=>i===index
    ?{...reference,x:0,y:0,enabled:true,custom:true,shifted:false,modified:false}
    :keepGuide(doc.refs[i],plane,doc.size,size,Slots));
  // Only X and Y affect the linear address, including deletion overrides.
  const [sx,sy]=size;
  let edits=doc.edits;
  if(sx!==doc.size[0]||sy!==doc.size[1]){
    edits=new Map();
    for(const cell of doc.edits.values())edits.set(cell[0]+sx*(cell[1]+sy*cell[2]),cell);
  }
  return {...doc,size,refs,edits,label:'Import '+planes[index].label};
}
