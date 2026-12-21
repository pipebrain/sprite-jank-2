import {interiorDistances,inflationSpans} from './inflate.js';

const dimension=n=>Number.isInteger(n)&&n>0&&n<=128;
const pixel=n=>Math.floor(n+1e-8);

function inside(mask,width,height){
  if(!dimension(width)||!dimension(height)||mask?.length!==width*height||
    !(mask instanceof Uint8Array||mask instanceof Uint8ClampedArray))
    throw Error('Use one mask byte per pixel and dimensions from 1 to 128.');
  return interiorDistances(mask,width,height);
}

// Exact Euclidean distance to the nearest opposite pixel centre, minus half
// a pixel to put the contour between samples. Query a translated window so
// even projections outside the crop see the true distance to a thin feature.
// Work depends on the two image sizes, never the gap between them.
function distanceWindow(mask,width,height,interior,left,top,w,h){
  const result=new Float32Array(w*h);
  if(!interior.peak)return result.fill(Math.hypot(width,height));
  const costs=new Float64Array(w*height);
  const sites=new Uint16Array(Math.max(width,height));
  const rows=[],starts=new Float64Array(height);
  // On each nonempty row, the nearest foreground column changes at midpoints.
  for(let y=0;y<height;y++){
    let count=0;
    for(let x=0;x<width;x++)if(mask[y*width+x])sites[count++]=x;
    if(!count)continue;
    rows.push(y);
    for(let i=0,x=0;x<w;x++){
      const px=x+left;
      while(i+1<count&&2*px>sites[i]+sites[i+1])i++;
      costs[y*w+x]=(px-sites[i])**2;
    }
  }
  // Each row contributes a parabola (py-y)² + horizontal cost. Keep the
  // lower envelope and the first coordinate at which each row wins.
  for(let x=0;x<w;x++){
    let last=-1;
    for(const y of rows){
      let start=-Infinity;
      while(last>=0){
        const prev=sites[last];
        start=(costs[y*w+x]+y*y-costs[prev*w+x]-prev*prev)/(2*(y-prev));
        if(start>starts[last])break;
        last--;
      }
      sites[++last]=y;
      starts[last]=start;
    }
    for(let i=0,y=0;y<h;y++){
      const py=y+top;
      while(i<last&&starts[i+1]<py)i++;
      const row=sites[i],squared=costs[row*w+x]+(py-row)**2;
      result[y*w+x]=squared?Math.sqrt(squared)-.5:.5-Math.sqrt(interior.squared[py*width+x+left]);
    }
  }
  return result;
}

export function signedDistance(mask,width,height){
  return distanceWindow(mask,width,height,inside(mask,width,height),0,0,width,height);
}

function range(axis,size){
  if(axis?.length!==4||!axis.every(Number.isFinite)||axis.slice(0,3).some(v=>Math.abs(v)>1+1e-8))
    throw Error('Invalid projection axis.');
  let low=0,high=0;
  for(let i=0;i<3;i++){
    const a=axis[i]*.5,b=axis[i]*(size[i]-.5);
    low+=Math.min(a,b);
    high+=Math.max(a,b);
  }
  const start=pixel(low+axis[3]);
  return [start,pixel(high+axis[3])-start+1];
}

// Build once for a set of registered cameras, then release each distance
// window. Only three floats and a luminance byte per voxel survive scrubbing.
export function createFields({cameras,size,primary=0,depth=16}){
  if(size?.length!==3||!size.every(dimension)||!dimension(depth))
    throw Error('Use dimensions and depth from 1 to 128.');
  if(!Array.isArray(cameras)||!cameras.length||cameras.length>10||
    !Number.isInteger(primary)||!cameras[primary])throw Error('Choose a primary view.');
  const [nx,ny,nz]=size,n=nx*ny*nz;
  const hull=new Float32Array(n).fill(-Infinity),second=new Float32Array(n).fill(-Infinity);
  const inflate=new Float32Array(n),light=new Uint8Array(n);
  for(const [view,c] of cameras.entries()){
    const {mask,width,height,u,v,d,rgba}=c;
    const [left,w]=range(u,size),[top,h]=range(v,size);
    const interior=inside(mask,width,height);
    const distances=distanceWindow(mask,width,height,interior,left,top,w,h);
    const spans=view===primary?inflationSpans(interior,depth):null;
    if(spans){
      range(d,size);
      if(rgba?.length!==4*mask.length)throw Error('Missing primary view colours.');
    }
    for(let z=.5,i=0;z<nz;z++)for(let y=.5;y<ny;y++)for(let x=.5;x<nx;x++,i++){
      const a=pixel(u[0]*x+u[1]*y+u[2]*z+u[3]);
      const b=pixel(v[0]*x+v[1]*y+v[2]*z+v[3]);
      const distance=distances[(b-top)*w+a-left];
      if(distance>hull[i]){
        second[i]=hull[i];
        hull[i]=distance;
      }else if(distance>second[i])second[i]=distance;
      if(!spans)continue;
      const p=b*width+a;
      // On a lattice of opposite parity both end planes can pass exactly
      // through voxel centres. Give the tie to the camera-facing end only.
      const along=Math.abs(d[0]*x+d[1]*y+d[2]*z+d[3]-1e-8);
      inflate[i]=Math.max(distance,along-(distance<0?spans[p]*.5:0));
      if(distance<0)light[i]=Math.round(.2126*rgba[p*4]+.7152*rgba[p*4+1]+.0722*rgba[p*4+2]);
    }
  }

  // Round the two strongest constraints at each corner. This is the
  // polynomial smooth maximum for a pair. For three or more coincident
  // edges, it avoids order-dependent erosion from repeated smoothing.
  return ({mix=0,softness=0,relief=0}={})=>{
    if(![mix,softness,relief].every(Number.isFinite)||mix<0||mix>1||
      softness<0||softness>4||relief<0||relief>3)throw Error('Invalid fusion controls.');
    // The caller can safely write section overrides into this result.
    if(!softness&&!relief&&!mix)return hull.slice();
    if(!relief&&mix===1)return inflate.slice();
    const result=new Float32Array(n);
    const gain=relief/255,k=softness?1/(4*softness):0;
    for(let i=0;i<n;i++){
      const corner=Math.max(0,softness-(hull[i]-second[i]));
      const value=(hull[i]+corner*corner*k)*(1-mix)+inflate[i]*mix;
      // Fade outside the three-voxel relief band. Empty primary pixels
      // always have zero weight, including holes and out-of-crop rays.
      const band=Math.max(0,Math.min(1,2-Math.abs(value)/3));
      result[i]=value-gain*light[i]*band;
    }
    return result;
  };
}
