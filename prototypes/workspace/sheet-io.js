import {createZipBytes} from '../../web/src/engine/browser-wad.js';
import {png} from '../gate0/adapters/png.js';

export const maxRecipeBytes=1024*1024;
const maxSide=8192,maxInputPixels=16_777_216,maxOutputPixels=8_388_608,maxArchivePixels=33_554_432;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const label=(s,limit=128)=>typeof s==='string'&&s.length<=limit&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);
const isRGBA=a=>a instanceof Uint8ClampedArray||a instanceof Uint8Array;
const json=data=>JSON.stringify(data,null,2)+'\n';

// FNV-1a over the decoded source (before keying). A quick accidental mismatch
// check for recipes, independent of filename and PNG compression settings.
function digest(bytes){
  let hash=0x811c9dc5;
  for(let i=0;i<bytes.length;i++)hash=Math.imul(hash^bytes[i],0x01000193);
  return hash;
}
export function fingerprint(rgba,native,indices){
  check(isRGBA(rgba)&&rgba.length>0&&rgba.length%4===0&&rgba.length<=4*maxInputPixels,'Invalid sheet pixels.');
  let hash=digest(rgba);
  if(native)hash=(hash^digest(new TextEncoder().encode(JSON.stringify(native)))^(indices?digest(indices):0))>>>0;
  return 'fnv1a-'+(hash>>>0).toString(16).padStart(8,'0');
}

function dimensions({width,height}){
  check(integer(width,1,maxSide)&&integer(height,1,maxSide)&&width*height<=maxInputPixels,
    'Use a sheet up to 8,192 pixels per side and 16,777,216 pixels total.');
}

function checkRect(sheet,frame){
  check(frame&&integer(frame.x,0,sheet.width-1)&&integer(frame.y,0,sheet.height-1)&&
    integer(frame.width,1,sheet.width-frame.x)&&integer(frame.height,1,sheet.height-frame.y),
    'Keep each frame within the sheet.');
  check(frame.owner==null||integer(frame.owner,1,256),'Invalid frame mask.');
}

function checkScale(scale){
  check(integer(scale,1,400),'Use a whole scale from 1 to 400 percent.');
}

// Never pass fields from an imported recipe straight to the worker or UI.
function recipeData(source,raw){
  dimensions(source);
  const {mode,background,key,alpha,tolerance,columns,rows,gap,margin}=raw.settings??{};
  check((source.origin?mode==='native':['auto','grid','strip'].includes(mode))&&['auto','alpha','corner','key','none'].includes(background)&&
    ((background!=='key'&&key===undefined)||(typeof key==='string'&&/^#[\da-f]{6}$/i.test(key)))&&
    integer(alpha,0,255)&&integer(tolerance,0,255),'Invalid sheet detection settings.');
  check(integer(columns,1,256)&&integer(rows,1,256)&&integer(gap,0,maxSide)&&integer(margin,0,maxSide),
    'Invalid sheet layout.');
  if(mode==='grid'){
    check(columns*rows<=256&&columns+(columns-1)*gap+margin*2<=source.width&&
      rows+(rows-1)*gap+margin*2<=source.height,'The grid does not fit this sheet.');
  }
  const settings={mode,background,alpha,tolerance,columns,rows,gap,margin};
  if(key!==undefined)settings.key=key;
  checkScale(raw.scale);
  check(Array.isArray(raw.frames)&&raw.frames.length<=256,'Use up to 256 frames.');
  const frames=Array.from(raw.frames,frame=>{
    checkRect(source,frame);
    const {x,y,width,height,pivotX,pivotY,name,angle,pose,enabled,owner}=frame;
    // Anchors can lie outside a tight crop, e.g. for a detached weapon.
    check(integer(pivotX,-maxSide,maxSide)&&integer(pivotY,-maxSide,maxSide),'Invalid frame pivot.');
    check(label(name)&&label(angle)&&label(pose)&&typeof enabled==='boolean',
      'Use printable frame names, angles and poses up to 128 characters.');
    const result={x,y,width,height,pivotX,pivotY,name,angle,pose,enabled};
    if(owner!=null)result.owner=owner;
    if(frame.nativeIndex!=null){
      check(source.origin&&integer(frame.nativeIndex,0,source.nativeFrames.length-1),'Unrecognized game frame.');
      // Native facts belong to the supplied game files, never to untrusted
      // recipe text. An artist can rename, move, reorder or delete the cuts.
      result.nativeIndex=frame.nativeIndex;
      result.source=source.nativeFrames[frame.nativeIndex].source;
    }
    return result;
  });
  return {settings,frames,scale:raw.scale};
}

function describe(sheet){
  const {name,width,height,fingerprint}=sheet;
  check(label(name,512)&&name.trim()&&typeof fingerprint==='string'&&/^fnv1a-[0-9a-f]{8}$/.test(fingerprint),
    'Invalid sheet name or fingerprint.');
  return {name,width,height,fingerprint,...(sheet.origin?{origin:sheet.origin}:{})};
}

export function encodeRecipe(sheet){
  return json({format:'spritejank-sheet-recipe',version:1,source:describe(sheet),...recipeData(sheet,sheet)});
}

export function parseRecipe(text,sheet){
  check(typeof text==='string'&&text.length<=maxRecipeBytes&&new TextEncoder().encode(text).length<=maxRecipeBytes,
    'Choose a recipe up to 1 MiB.');
  let raw;
  try{raw=JSON.parse(text.replace(/^\uFEFF/,''));}catch{throw Error('The recipe is not valid JSON.');}
  check(raw?.format==='spritejank-sheet-recipe'&&raw.version===1&&raw.source,'Choose a SpriteJank sheet recipe.');
  const source=describe(raw.source);
  check(source.width===sheet.width&&source.height===sheet.height&&source.fingerprint===sheet.fingerprint&&
    JSON.stringify(source.origin)===JSON.stringify(sheet.origin),
    'This recipe belongs to a different sheet. Open the matching PNG first.');
  return recipeData(sheet,raw);
}

export function frameSize({scale},frame){
  return {width:Math.max(1,Math.round(frame.width*scale/100)),height:Math.max(1,Math.round(frame.height*scale/100))};
}

function outputSize(sheet,frame){
  const size=frameSize(sheet,frame);
  check(size.width<=maxSide&&size.height<=maxSide&&size.width*size.height<=maxOutputPixels,
    'Reduce the scale. Each PNG can have up to 8,192 pixels per side and 8,388,608 pixels total.');
  return size;
}

// Sample at destination pixel centres, without a canvas round trip that
// would premultiply and round partially transparent source colours.
export function cropFrame(sheet,frame,native=false){
  dimensions(sheet);
  checkRect(sheet,frame);
  checkScale(sheet.scale);
  const {rgba:src,owners,indices}=sheet,pixels=sheet.width*sheet.height;
  check(isRGBA(src)&&src.length===4*pixels,'Invalid sheet pixels.');
  check(!owners||(owners instanceof Uint16Array&&owners.length===pixels),'Invalid sheet masks.');
  check(!indices||(indices instanceof Uint8Array&&indices.length===pixels),'Invalid palette indices.');
  const {width,height}=native?frame:outputSize(sheet,frame);
  const rgba=new Uint8ClampedArray(4*width*height);
  const slots=indices&&new Uint8Array(width*height);
  const xs=Uint16Array.from({length:width},(_,i)=>frame.x+Math.floor((i+.5)*frame.width/width));
  for(let y=0;y<height;y++){
    const row=(frame.y+Math.floor((y+.5)*frame.height/height))*sheet.width;
    for(let x=0;x<width;x++){
      const i=row+xs[x];
      if(owners&&frame.owner&&owners[i]&&owners[i]!==frame.owner)continue;
      const off=i*4,out=(y*width+x)*4;
      if(slots)slots[y*width+x]=indices[i];
      rgba[out]=src[off];rgba[out+1]=src[off+1];rgba[out+2]=src[off+2];rgba[out+3]=src[off+3];
    }
  }
  return {width,height,rgba,...(slots?{indices:slots}:{})};
}

function frameBytes(sheet,frame){
  const {width,height,rgba}=cropFrame(sheet,frame);
  return png(width,height,rgba);
}

export async function framePNG(sheet,frame){
  return new Blob([await frameBytes(sheet,frame)],{type:'image/png'});
}

// Leave room for a collision suffix and extension even in UTF-8. Preserve
// the original name separately in the manifest for future reconstruction.
export function frameFilename(frame){
  const safe=frame.name.normalize('NFKC').replace(/\.png$/i,'').replace(/[^\p{L}\p{N}_-]+/gu,'-');
  const stem=[...safe].slice(0,60).join('').replace(/^-+|-+$/g,'')||'frame';
  return (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)?'_':'')+stem+'.png';
}

function planFrames(sheet,budget){
  const {settings,frames,scale}=recipeData(sheet,sheet);
  const manifest={format:'spritejank-sheet-frames',version:1,source:describe(sheet),settings,scale,frames:[]};
  const names=new Set();
  // Validate every output before allocating any pixel buffers. IDs refer
  // to positions in the full recipe, even when frames have been disabled.
  for(const [index,frame] of frames.entries()){
    if(!frame.enabled)continue;
    const {width,height}=outputSize(sheet,frame);
    budget.pixels+=width*height;
    budget.frames++;
    check(budget.pixels<=maxArchivePixels,'Reduce the scale or select fewer frames. ZIP exports allow 33,554,432 pixels total.');
    check(budget.frames<=2048,'Use up to 2,048 enabled frames per batch.');
    const filename=frameFilename(frame);
    let name=filename,n=2;
    while(names.has(name.toLowerCase()))name=filename.slice(0,-4)+'-'+(n++)+'.png';
    names.add(name.toLowerCase());
    const output={width,height,pivotX:Math.round(frame.pivotX*width/frame.width),
      pivotY:Math.round(frame.pivotY*height/frame.height)};
    const file='frames/'+name;
    const extra=sheet.origin?.palette?{indices:file.slice(0,-4)+'.idx'}:{};
    manifest.frames.push({id:index+1,...frame,file,...extra,output});
  }
  check(manifest.frames.length,'Enable at least one frame on '+sheet.name+' for ZIP export.');
  return manifest;
}

// One decoder call per sheet. Store only encoded bytes between iterations.
// Manifest paths stay relative to their containing folder in both layouts.
async function appendSheet(files,manifest,prefix,{rgba,owners,fingerprint,indices}){
  const {source,scale}=manifest;
  check(fingerprint===source.fingerprint,'The source changed. Open '+source.name+' again and review its frames.');
  const sheet={...source,scale,rgba,owners,indices};
  if(source.origin?.palette)check(indices,'Missing source palette indices.');
  files.push({name:prefix+'manifest.json',data:json(manifest)});
  for(const frame of manifest.frames){
    const crop=cropFrame(sheet,frame);
    files.push({name:prefix+frame.file,data:await png(crop.width,crop.height,crop.rgba)});
    if(frame.indices)files.push({name:prefix+frame.indices,data:crop.indices});
  }
}

async function zipFrames(sources,resolveSheet,batch){
  check(Array.isArray(sources)&&sources.length,'Choose at least one sheet for ZIP export.');
  const budget={pixels:0,frames:0};
  const manifests=Array.from(sources,sheet=>planFrames(sheet,budget));
  const files=[];
  for(const [i,manifest] of manifests.entries()){
    const prefix=batch?String(i+1).padStart(2,'0')+'-'+frameFilename(manifest.source).slice(0,-4)+'/':'';
    await appendSheet(files,manifest,prefix,await resolveSheet(sources[i],i));
  }
  return new Blob([await createZipBytes(files)],{type:'application/zip'});
}

export function exportFrames(sheet){
  return zipFrames([sheet],source=>source,false);
}

export function exportBatch(sources,resolveSheet){
  return zipFrames(sources,resolveSheet,true);
}
