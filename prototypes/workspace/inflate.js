// Distance to the nearest background pixel centre, including a one-pixel
// transparent border outside the image. Store exact squared distances.
export function interiorDistances(mask,width,height){
  const horizontal=new Uint8Array(mask.length);
  for(let start=0;start<mask.length;start+=width){
    let run=0;
    for(let i=start;i<start+width;i++)horizontal[i]=run=mask[i]?run+1:0;
    run=0;
    for(let i=start+width-1;i>=start;i--){
      run=mask[i]?run+1:0;
      horizontal[i]=Math.min(horizontal[i],run);
    }
  }
  const squared=new Uint16Array(mask.length);
  let peak=0;
  for(let i=0;i<mask.length;i++){
    if(!mask[i])continue;
    const row=Math.floor(i/width);
    let best=Math.min(horizontal[i],row+1,height-row)**2;
    // Skip rows too far away to improve the distance. The border bound
    // also ensures both rows exist at every step.
    for(let dy=1;dy*dy<best;dy++){
      const dx=Math.min(horizontal[i-dy*width],horizontal[i+dy*width]);
      best=Math.min(best,dx*dx+dy*dy);
    }
    squared[i]=best;
    peak=Math.max(peak,best);
  }
  return {squared,peak};
}

// Share exact ray lengths between the stand-alone baseline and the field
// sampled in a registered camera. Zero length means the pixel is empty.
export function inflationSpans({squared,peak},depth){
  const spans=new Uint8Array(squared.length);
  if(!peak)return spans;
  const centre=(depth-1)/2,innerRadius=Math.sqrt(peak)-0.5;
  for(let i=0;i<squared.length;i++){
    if(!squared[i])continue;
    // Put the contour halfway between adjacent pixel centres. An ellipse
    // rounds the span from this contour to full depth at the thickest point.
    const t=(Math.sqrt(squared[i])-0.5)/innerRadius;
    const radius=centre*Math.sqrt(t*(2-t));
    // Keep the middle pair even when a thin feature falls between Y cells.
    const first=Math.min(Math.floor(centre),Math.ceil(centre-radius));
    spans[i]=depth-2*first;
  }
  return spans;
}

// A single front mask constrains X and Z. Infer a symmetric span along Y.
export function inflateMask({width,height,mask,depth}){
  if(![width,height,depth].every(n=>Number.isInteger(n)&&n>=1&&n<=128))
    throw Error('Use whole dimensions from 1 to 128 for inflation.');
  if(!(mask instanceof Uint8Array||mask instanceof Uint8ClampedArray)||mask.length!==width*height)
    throw Error('Inflation needs one mask byte per pixel.');
  const cells=new Uint8Array(width*height*depth);
  const spans=inflationSpans(interiorDistances(mask,width,height),depth);
  for(let i=0;i<spans.length;i++){
    if(!spans[i])continue;
    const first=(depth-spans[i])/2;
    const x=i%width,z=height-1-Math.floor(i/width);
    for(let y=first;y<depth-first;y++)cells[x+width*(y+depth*z)]=1;
  }
  return cells;
}
