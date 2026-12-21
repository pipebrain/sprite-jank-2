// CPU simulation of two-sided jump flooding. Run with Node, no GPU or timings.
import assert from 'node:assert/strict';
import {makeTruth} from '../../gate1/fixture.js';
import {renderView,views} from '../../gate1/model.js';
import {signedDistance} from '../fusion-fields.js';

// Propagate the nearest seed index over a 3 × 3 stencil. Each pass reads
// only the previous pass. Equal distances favour the earlier pixel.
function flood(mask,w,h,solid){
  let read=Int32Array.from(mask,(v,i)=>!!v===solid?i:-1),write=new Int32Array(mask.length);
  for(let step=2**(Math.ceil(Math.log2(Math.max(w,h)))-1);step>=1;step/=2){
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      let best=Infinity,chosen=-1;
      for(let v=y-step;v<=y+step;v+=step)for(let u=x-step;u<=x+step;u+=step){
        if(u<0||v<0||u>=w||v>=h)continue;
        const seed=read[v*w+u];
        if(seed<0)continue;
        const d=(seed%w-x)**2+(Math.floor(seed/w)-y)**2;
        if(d<best||(d===best&&seed<chosen)){best=d;chosen=seed;}
      }
      write[y*w+x]=chosen;
    }
    [read,write]=[write,read];
  }
  return read;
}

function compare(name,mask,w,h){
  const exact=signedDistance(mask,w,h);
  const foreground=flood(mask,w,h,true),background=flood(mask,w,h,false);
  let errors=0,signs=0,worst=0;
  for(let i=0;i<mask.length;i++){
    const x=i%w,y=Math.floor(i/w),seed=mask[i]?background[i]:foreground[i];
    assert(seed>=0,'Expected a propagated seed on both sides of the contour');
    // Match the exact transform's half-pixel contour and transparent exterior.
    let d=Math.hypot(seed%w-x,Math.floor(seed/w)-y);
    if(mask[i])d=Math.min(d,x+1,w-x,y+1,h-y);
    const approx=Math.fround((mask[i]?-1:1)*(d-.5));
    const error=Math.abs(approx-exact[i]);
    if(error>0)errors++;
    if((approx<=0)!==(exact[i]<=0))signs++;
    worst=Math.max(error,worst);
  }
  return {name,size:w+'×'+h,pixels:mask.length,errors,signs,worstVoxels:+worst.toFixed(6)};
}

const results=[];
for(const n of [64,128]){
  const thin=new Uint8Array(n*n),islands=new Uint8Array(n*n);
  for(let x=0;x<n;x++){
    thin[x+n*Math.floor(x*3/5)]=1;
    thin[x+n*(n-1-Math.floor(x*4/5))]=1;
  }
  let seed=12345;
  for(let i=0;i<n;i++){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    islands[Math.floor(seed/2**32*islands.length)]=1;
  }
  results.push(compare('thin',thin,n,n),compare('islands',islands,n,n),
    compare('holes',islands.map(v=>1-v),n,n));
}
const truth=makeTruth();
for(const view of views)results.push(compare('Kestrel '+view.view,renderView(truth,view),view.width,view.height));
// A mask supplies the sign directly. Sign agreement at its sample points
// does not guarantee agreement after weighting two fields and thresholding.
console.log('Jump flooding vs exact signed distances (CPU simulation)');
console.table(results);
