// Section masks are indexed by x + width*y, with +Y up in the editor.
// Explicit empty cells are different from untouched cells.
export const KEEP=0,SOLID=1,EMPTY=2,LOCK_SOLID=3,LOCK_EMPTY=4;
export const defaults=Object.freeze({mix:0,softness:0,relief:0,strength:1,blend:false,stack:null});
export const maxSetupBytes=3*1024*1024;

export function fusionOptions(value={},decode=false){
  const fail=()=>{throw Error('Invalid fusion controls or slice masks.');};
  if(!value||typeof value!=='object'||Array.isArray(value))fail();
  const {mix,softness,relief,strength,blend,stack}={...defaults,...value};
  for(const [v,max] of [[mix,1],[softness,4],[relief,3],[strength,1]]){
    if(!Number.isFinite(v)||v<0||v>max)fail();
  }
  if(typeof blend!=='boolean')fail();
  const options={mix,softness,relief,strength,blend,stack:null};
  if(stack===null)return options;
  const {size,layers}=stack;
  if(!Array.isArray(size)||size.length!==3||!size.every(n=>Number.isInteger(n)&&n>=1&&n<=128)||
    !Array.isArray(layers)||!layers.length||layers.length>size[2])fail();
  const used=new Set(),length=size[0]*size[1];
  options.stack={size,layers:layers.map(layer=>{
    let {z,mask}=layer||{};
    if(!Number.isInteger(z)||z<0||z>=size[2]||used.has(z))fail();
    used.add(z);
    if(decode){
      if(typeof mask!=='string'||mask.length!==length||/[^0-4]/.test(mask))fail();
      mask=Uint8Array.from(mask,Number);
    }
    if(!(mask instanceof Uint8Array)||mask.length!==length||mask.some(v=>v>4)||!mask.some(Boolean))fail();
    return {z,mask};
  })};
  return options;
}

export function encodeFusion(value){
  const options=fusionOptions(value);
  if(options.stack)options.stack.layers=options.stack.layers.map(({z,mask})=>({z,mask:mask.join('')}));
  return options;
}
