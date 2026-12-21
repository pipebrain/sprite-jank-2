// The original .spritejank.zip is a sprite-sheet archive. Voxel projects use a
// separate JSON file, with all dimensions and palette data local to the file.
const format='spritejank-project',version=2,type='voxel';
export const maxGridAxis=512,maxGridCells=2_097_152;
// A dense v2 project or v1 snapshot can hold two complete cell lists.
// Each four-integer entry with its separator takes at most 17 bytes.
export const maxProjectBytes=80*1024*1024;
export const projectSizeError='Choose a project file up to '+maxProjectBytes/(1024*1024)+' MiB.';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi;
const printable=(s,limit)=>typeof s==='string'&&s.trim().length>0&&s.length<=limit&&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);

export function validateReferenceFilename(name){
  check(printable(name,512),'Rename the PNG using 1–512 printable characters.');
}

export function validateSize(size){
  check(Array.isArray(size)&&size.length===3&&[...size].every(n=>integer(n,1,maxGridAxis)),
    'Use three whole dimensions from 1 to '+maxGridAxis+'.');
  check(size[0]*size[1]*size[2]<=maxGridCells,
    'The grid can contain at most '+maxGridCells.toLocaleString('en-US')+' cells.');
  return [...size];
}

export function projectFilename(name){
  const stem=String(name).replace(/\.spritejank\.json$/i,'')
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,'-').trim().replace(/[. ]+$/,'')||'Untitled';
  return stem+'.spritejank.json';
}

function references(raw,[x,y,z],writing){
  check(Array.isArray(raw)&&(raw.length===0||raw.length===3),'Expected zero or three references.');
  const planes=[['front',x,z],['left',y,z],['top',x,y]];
  return Array.from(raw,(r,i)=>{
    const [view,w,h]=planes[i];
    check(r&&(r.view===view||(writing&&r.view===undefined))&&integer(r.width,1,w)&&integer(r.height,1,h)&&
      integer(r.x,-w,w)&&integer(r.y,-h,h)&&typeof r.enabled==='boolean','Invalid '+view+' reference.');
    const validSlots=writing?r.slots instanceof Uint8Array:Array.isArray(r.slots);
    check(validSlots&&r.slots.length===r.width*r.height&&r.slots.every(n=>integer(n,0,12)),
      'Invalid '+view+' reference pixels.');
    const ref={width:r.width,height:r.height,x:r.x,y:r.y,enabled:r.enabled,
      slots:writing?Array.from(r.slots):Uint8Array.from(r.slots)};
    if(writing)ref.view=view;
    for(const key of ['modified','shifted','custom']){
      if(r[key]===undefined)continue;
      check(typeof r[key]==='boolean','Invalid reference flag.');
      ref[key]=r[key];
    }
    if(r.filename!==undefined){
      validateReferenceFilename(r.filename);
      ref.filename=r.filename;
    }
    return ref;
  });
}

function validate(raw,{writing=false,imported=false}={}){
  const size=validateSize(raw.size);
  const [sx,sy,sz]=size,volume=sx*sy*sz;
  check(printable(raw.name,128),'Use a project name of 1–128 characters.');
  check(Array.isArray(raw.palette)&&raw.palette.length===13&&[...raw.palette].every((hex,i)=>
    typeof hex==='string'&&(i?/^#[0-9a-f]{6}$/i:/^#[0-9a-f]{6}00$/i).test(hex)),
  'Expected a transparent slot and twelve RGB colours.');
  check(Array.isArray(raw.names)&&raw.names.length===13&&[...raw.names].every(name=>printable(name,128)),
    'Expected thirteen colour names.');
  const refs=references(raw.refs,size,writing);
  const label=imported?'Import snapshot':raw.label;
  const blocked=imported?false:raw.blocked;
  const exampleGrid=size.join()==='32,20,48'&&refs.length===3;
  // Legacy Kestrel still reconstructs when one of its masks was imported.
  // A named freeform project with references uses them only as guides.
  const kestrel=raw.name==='Kestrel'&&exampleGrid;
  const example=imported&&raw.example===undefined?(kestrel?(refs.some(r=>r.shifted)?'shifted':'kestrel'):null):raw.example;
  check(printable(label,256)&&typeof blocked==='boolean'&&[null,'kestrel','shifted'].includes(example),
    'Invalid project state.');
  check(!blocked||example!==null,'Only a reconstruction can be blocked.');
  if(example!==null){
    check(exampleGrid,'Reconstruction requires a 32 × 20 × 48 grid and three references.');
    check(refs.filter(ref=>ref.enabled).length>=2,'Reconstruction requires at least two enabled references.');
  }

  const base=imported?raw.cells:raw.base;
  check(Array.isArray(base)&&base.length<=volume,'Invalid base cell list.');
  check(writing?raw.edits instanceof Map&&raw.edits.size<=volume:
    Array.isArray(raw.edits)&&raw.edits.length<=volume,'Invalid edit list.');
  function address(cell,allowEmpty){
    check(Array.isArray(cell)&&cell.length===4&&integer(cell[0],0,sx-1)&&integer(cell[1],0,sy-1)&&
      integer(cell[2],0,sz-1)&&integer(cell[3],allowEmpty?0:1,12),'Invalid voxel coordinates or colour slot.');
    return cell[0]+sx*(cell[1]+sy*cell[2]);
  }
  const slots=new Uint8Array(volume);
  for(const cell of base){
    const id=address(cell,false);
    check(!slots[id],'Duplicate voxel in the base.');
    slots[id]=cell[3];
  }
  const edits=writing?raw.edits:new Map();
  for(const [index,cell] of raw.edits.entries()){
    const id=address(cell,true);
    if(writing){
      check(index===id,'The edit key does not match its voxel.');
      continue;
    }
    check(!edits.has(id),'Duplicate voxel in the edits.');
    if(imported)check(slots[id]===cell[3],'Snapshot edits disagree with its visible cells.');
    edits.set(id,cell);
  }
  // A v1 export records the final cells, not the original colours underneath
  // edits. Keep the unedited cells as the base and retain deletion overrides.
  return {name:raw.name,size,palette:raw.palette,names:raw.names,refs,
    base:imported?base.filter(c=>!edits.has(address(c,false))):base,
    edits:writing?[...edits.values()]:edits,blocked,label,example};
}

export function encodeProject(doc){
  return JSON.stringify({format,version,type,...validate(doc,{writing:true})})+'\n';
}

export function parseProject(text){
  check(typeof text==='string'&&text.length<=maxProjectBytes,projectSizeError);
  check(!text.startsWith('PK\x03\x04'),'Sprite-sheet ZIP archives cannot be opened as voxel projects.');
  let raw;
  try{raw=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('The project is not valid JSON.');}
  const imported=raw?.version===1&&raw.format===undefined&&Array.isArray(raw.cells);
  if(!imported){
    check(raw?.format===format&&raw.type===type,'Choose a SpriteJank voxel project or a Kestrel snapshot.');
    check(raw.version===version,'Unsupported voxel project version.');
  }
  return {doc:validate(raw,{imported}),imported};
}

export const decodeProject=text=>parseProject(text).doc;
