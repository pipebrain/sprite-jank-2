import {createWorker,palette,references} from './generated.js';
import {views,quantize} from './model.js';

export function startEngine() {
  const worker=createWorker();
  const jobs=new Map();
  let next=0, failure;
  function stop(message) {
    failure=Error(message);
    worker.terminate();
    for (const {reject,timer} of jobs.values()) { clearTimeout(timer); reject(failure); }
    jobs.clear();
  }
  function wait(id) {
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>stop('The reconstruction worker timed out. Reload this file to retry.'),15000);
      jobs.set(id,{timer,resolve,reject});
    });
  }
  const ready=wait(0);
  worker.onmessage=({data})=>{
    if (data.failure) return stop(data.failure);
    const job=jobs.get(data.id);
    if (!job) return stop('Unexpected response from the reconstruction worker.');
    clearTimeout(job.timer);
    jobs.delete(data.id);
    job.resolve(data);
  };
  worker.onerror=ev=>stop(ev.message||'Unable to load the reconstruction worker.');
  worker.onmessageerror=()=>stop('Invalid worker response.');
  async function solve(request) {
    await ready;
    if (failure) throw failure;
    const bytes=new TextEncoder().encode(JSON.stringify(request));
    const id=++next, pending=wait(id);
    worker.postMessage({id,bytes},[bytes.buffer]);
    const {result}=await pending;
    return JSON.parse(new TextDecoder().decode(result));
  }
  return {ready,solve};
}

export async function readPNG(blob,index,maxAxis) {
  // A 512 × 512 reference may already exceed 1 MiB before PNG metadata.
  if (blob.size>4*1024*1024) throw Error('Choose a PNG up to 4 MiB.');
  const header=new Uint8Array(await blob.slice(0,24).arrayBuffer());
  if (header.length<24 || header.slice(0,8).join()!=='137,80,78,71,13,10,26,10' ||
      String.fromCharCode(...header.slice(12,16))!=='IHDR') throw Error('Choose a valid PNG image.');
  const view=views[index], size=new DataView(header.buffer);
  const width=size.getUint32(16), height=size.getUint32(20);
  // Bound decoded pixels before allocating the bitmap. Workspace guides can
  // propose a larger grid, while the standalone solver has a fixed plane.
  const w=maxAxis??view.width,h=maxAxis??view.height;
  if (!width || !height || width>w || height>h)
    throw Error((maxAxis?'Reference images':view.label)+' must fit within '+w+' × '+h+' pixels.');
  const image=await createImageBitmap(blob);
  try {
    if (image.width!==width || image.height!==height) throw Error('Image orientation changes its dimensions.');
    const surface=document.createElement('canvas');
    surface.width=width; surface.height=height;
    const ctx=surface.getContext('2d');
    ctx.drawImage(image,0,0);
    return {width,height,rgba:ctx.getImageData(0,0,width,height).data};
  } finally { image.close(); }
}

export async function decodePNG(blob,index,maxAxis) {
  const {width,height,rgba}=await readPNG(blob,index,maxAxis);
  const slots=quantize(rgba,palette);
  if (!slots.some(Boolean)) throw Error('The PNG has no visible pixels.');
  // Only the workspace keeps independent source pixels. The standalone
  // reconstruction and its embedded fixtures use indexed masks as before.
  return {width,height,slots,x:0,y:0,enabled:true,...(maxAxis?{rgba}:{})};
}

export async function decodeExamples() {
  return Promise.all(references.map((uri,i)=>{
    const bytes=Uint8Array.from(atob(uri.split(',')[1]),v=>v.charCodeAt(0));
    return decodePNG(new Blob([bytes],{type:'image/png'}),i);
  }));
}
