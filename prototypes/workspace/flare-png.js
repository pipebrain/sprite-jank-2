import {parsePNG,inflateRows} from './png-rows.js';

// FLARE's packed art uses straight RGBA8. A canvas round trip can discard
// RGB precision in the translucent pixels that surround a sprite.
const check=(ok,message)=>{if(!ok)throw Error('FLARE PNG: '+message);};

export async function flarePixels(file,{width,height},window={x:0,y:0,width,height}){
  const {x,y,width:w,height:h}=window;
  check(file.size>0&&file.size<=32*1024*1024,'use a file up to 32 MiB.');
  check([width,height].every(n=>Number.isInteger(n)&&n>0&&n<=8192)&&width*height<=6144**2,
    'invalid atlas size.');
  check([x,y,w,h].every(Number.isInteger)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=width&&y+h<=height&&w*h<=16_777_216,
    'invalid crop bounds.');
  const image=parsePNG(new Uint8Array(await file.arrayBuffer()));
  if(!image)return null;
  check(image.width===width&&image.height===height,'source dimensions changed.');
  const output=new Uint8ClampedArray(w*h*4);
  await inflateRows(image.packed,width*4,height,4,(line,row)=>{
    if(line>=y&&line<y+h)output.set(row.subarray(x*4,(x+w)*4),(line-y)*w*4);
  });
  return output;
}
