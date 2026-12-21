import {heading,headings} from './registration.js';
import {defaults,encodeFusion,fusionOptions,maxSetupBytes} from './fusion-options.js';

const valid=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const sourceKey=(row,index)=>row.id+'-'+index;
export function viewInput(row,index,first=false){
  const frame=row.plan.frames[index],angle=heading(frame.angle)||(first?'S':'');
  return {id:row.id,index,key:sourceKey(row,index),angle,shiftX:0,shiftY:0,
    enabled:first||!!(frame.pose&&frame.enabled&&angle&&!frame.source?.mirrored&&!frame.source?.reused)};
}
export function defaultSetup(row,selected){
  const {frames}=row.plan;
  const focus=frames[selected],native=!!row.origin;
  const group=frames.map((f,i)=>i).filter(i=>i===selected||
    (focus.pose?frames[i].pose===focus.pose:!native&&!frames[i].pose&&frames.length<=10));
  const indices=group.length<=10?group:[selected];
  const seen=new Set();
  const inputs=indices.map(i=>{
    const item=viewInput(row,i,i===selected);
    const source=frames[i].source;
    if(item.enabled&&(seen.has(item.angle)||source?.mirrored||source?.reused))item.enabled=false;
    if(item.enabled)seen.add(item.angle);
    return item;
  });
  // A lone mirrored or reused sprite is still valid single-image artwork.
  if(!inputs.some(v=>v.enabled))inputs.find(v=>v.index===selected).enabled=true;
  const primary=inputs.find(v=>v.index===selected&&v.enabled)||inputs.find(v=>v.enabled);
  return {inputs,primary:primary.key,limit:64,depth:16,alpha:128,elevation:row.origin?.kind==='flare'?30:0,fusion:defaults};
}
export function loadSources(rows,inputs){
  const sources=new Map();
  for(const {id,index,key} of inputs){
    const row=rows.find(r=>r.id===id);
    if(!row?.plan?.frames[index]||row.request||row.error)throw Error('Reopen the source sheet before reconstructing.');
    if(!sources.has(id))sources.set(id,{file:row.file,game:row.game,fingerprint:row.fingerprint,settings:row.plan.settings,cuts:[]});
    sources.get(id).cuts.push({key,frame:row.plan.frames[index]});
  }
  return [...sources.values()];
}

export function turntable(inputs,reverse){
  if(![5,8].includes(inputs.length))throw Error('Select five or eight views first.');
  return inputs.map((v,i)=>({...v,angle:headings[(reverse?8-i:i)%8],enabled:true}));
}

// Keep image data outside the setup. A setup can be reopened after import in
// another session, including when the sheets were loaded in a different order.
function identity(row,index){
  const f=row.plan.frames[index];
  const {background,alpha,tolerance,key,mode,columns}=row.plan.settings;
  return [row.fingerprint,index,row.width,row.height,f.x,f.y,f.width,f.height,f.pivotX,f.pivotY,f.owner??null,
    background,alpha,tolerance,background==='key'?key:null,mode,mode==='strip'?columns:null];
}
export function encodeSetup(rows,setup,method){
  const {inputs,primary,limit,depth,elevation,alpha}=setup;
  const views=inputs.map(({id,index,angle,shiftX,shiftY,enabled})=>{
    const row=rows.find(r=>r.id===id);
    return {sheet:row.name,frame:row.plan.frames[index].name,source:identity(row,index),angle,shiftX,shiftY,enabled};
  });
  return JSON.stringify({format:'spritejank-reconstruction',version:2,limit,depth,elevation,alpha,method,
    fusion:encodeFusion(setup.fusion),
    primary:inputs.findIndex(v=>v.key===primary),views},null,2)+'\n';
}
export function decodeSetup(rows,text){
  const invalid=()=>{throw Error('Choose a valid SpriteJank reconstruction setup.');};
  if(typeof text!=='string'||text.length>maxSetupBytes)invalid();
  let raw;
  try{raw=JSON.parse(text);}catch{invalid();}
  const {format,version,views,primary,limit,depth,elevation,alpha,method}=raw||{};
  if(format!=='spritejank-reconstruction'||![1,2].includes(version)||!Array.isArray(views)||!valid(views.length,1,10)||
    (method!==undefined&&!['hull','inflate','fusion'].includes(method))||
    !valid(limit,8,128)||!valid(depth,1,limit)||!valid(elevation,0,75)||!valid(alpha,1,255)||!valid(primary,0,views.length-1))invalid();
  const used=new Set();
  const inputs=views.map(item=>{
    const {source,angle,shiftX,shiftY,enabled}=item||{};
    if(!Array.isArray(source)||!valid(source[1],0,255)||!(angle===''||headings.includes(angle))||
      !valid(shiftX,-8192,8192)||!valid(shiftY,-8192,8192)||typeof enabled!=='boolean')invalid();
    const index=source[1];
    const matches=rows.filter(r=>r.plan?.frames[index]&&!r.request&&!r.error&&!used.has(sourceKey(r,index))&&
      JSON.stringify(identity(r,index))===JSON.stringify(source));
    const row=matches.find(r=>r.name===item.sheet)||matches[0];
    if(!row)throw Error('Reopen the matching sheets and restore their slice settings, cuts and pivots before loading this setup.');
    used.add(sourceKey(row,index));
    return {id:row.id,index,key:sourceKey(row,index),angle,shiftX,shiftY,enabled};
  });
  const fusion=version===1?defaults:fusionOptions(raw.fusion,true);
  if(fusion.stack?.size.some(n=>n>limit))invalid();
  return {inputs,primary:inputs[primary].key,limit,depth,elevation,alpha,method,fusion};
}
