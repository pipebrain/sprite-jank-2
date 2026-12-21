import {dot,raster,register,support} from './registration.js';

const floor=n=>Math.floor(n+1e-8);
const bitCount=new Uint8Array(256);
for(let i=1;i<256;i++)bitCount[i]=bitCount[i>>1]+(i&1);

// Level turntables share the vertical axis. Intersect up to 32 heights at
// once, projecting the surviving heights back into each image with OR.
function levelHits(cameras,[nx,ny,nz]){
  const stride=Math.ceil(nz/32);
  let size=0;
  for(const c of cameras){
    c.start=size;size+=stride*c.width;
  }
  const mask=new Uint32Array(size),seen=new Uint32Array(size);
  for(const c of cameras)for(let z=0;z<nz;z++){
    const v=floor(c.dy-z-.5);
    if(v<0||v>=c.height)continue;
    for(let u=0;u<c.width;u++){
      if(c.mask[u+c.width*v])mask[c.start+stride*u+(z>>5)]|=1<<(z&31);
    }
  }
  const columns=new Int32Array(cameras.length);
  for(let y=.5;y<ny;y++)column:for(let x=.5;x<nx;x++){
    for(let i=0;i<cameras.length;i++){
      const c=cameras[i],u=floor(c.u[0]*x+c.u[1]*y+c.dx);
      if(u<0||u>=c.width)continue column;
      columns[i]=c.start+stride*u;
    }
    for(let w=0;w<stride;w++){
      let bits=-1;
      for(let i=0;i<columns.length&&bits;i++)bits&=mask[columns[i]+w];
      if(bits)for(let i=0;i<columns.length;i++)seen[columns[i]+w]|=bits;
    }
  }
  let hits=0;
  for(const byte of new Uint8Array(seen.buffer))hits+=bitCount[byte];
  return hits;
}

// Top, bottom and raised cameras need the full row projection. The strict
// hull cannot generate extra pixels, so we only count distinct covered rays.
function obliqueHits(cameras,[nx,ny,nz]){
  for(const c of cameras)c.seen=new Uint8Array(c.mask.length);
  let hits=0;
  for(let y=.5;y<ny;y++)column:for(let x=.5;x<nx;x++){
    for(const c of cameras){
      c.col=floor(c.u[0]*x+c.u[1]*y+c.dx);
      if(c.col<0||c.col>=c.width)continue column;
      c.row=c.v[0]*x+c.v[1]*y;
    }
    cell:for(let z=.5;z<nz;z++){
      for(const c of cameras){
        c.pixel=c.col+c.width*floor(c.row+c.v[2]*z+c.dy);
        if(!c.mask[c.pixel])continue cell;
      }
      for(const c of cameras)if(!c.seen[c.pixel]){
        c.seen[c.pixel]=1;hits++;
      }
    }
  }
  return hits;
}

function scorer(sources,alpha,limit,level){
  const longest=Math.max(...sources.map(v=>Math.max(v.w,v.h)));
  let pitch,frames,total;
  return shifts=>{
    const shifted=sources.map((v,i)=>({...v,x:v.x+shifts[i][0],y:v.y+shifts[i][1]}));
    const box=support(shifted);
    if(box.error)return 0;
    const scale=Math.min(1,limit/Math.max(longest,...box.extent));
    if(scale!==pitch){
      // A shift can change the support extent and hence the common pitch.
      // Ignore trials that downsample a thin feature completely away.
      try{frames=sources.map(v=>raster(v,scale,alpha));}
      catch(e){if(/disappeared/.test(e.message))return 0;throw e;}
      total=0;
      for(const c of frames)for(const bit of c.mask)total+=bit;
      pitch=scale;
    }
    const origin=box.origin.map(n=>n*scale);
    const size=box.extent.map(n=>Math.max(1,Math.ceil(n*scale-1e-8)));
    for(const [i,c] of frames.entries()){
      c.dx=dot(origin,c.u)-shifted[i].x*scale;
      c.dy=dot(origin,c.v)-shifted[i].y*scale;
    }
    return (level?levelHits:obliqueHits)(frames,size)/total;
  };
}

// Find the point along the primary centre ray closest in least squares to
// all other silhouette centres. This can rescue completely disjoint inputs.
function centred(sources,anchor,movable){
  const a=sources[anchor],centre=a.u.map((x,i)=>x*(a.x+a.w/2)+a.v[i]*(a.y+a.h/2));
  let sum=0,weight=0;
  for(const c of sources)for(const [axis,target] of [[c.u,c.x+c.w/2],[c.v,c.y+c.h/2]]){
    const k=dot(a.d,axis);
    sum+=k*(target-dot(centre,axis));weight+=k*k;
  }
  const point=centre.map((n,i)=>n+a.d[i]*sum/weight);
  return sources.map((c,i)=>movable.includes(i)?
    [Math.round(dot(point,c.u)-c.x-c.w/2),Math.round(dot(point,c.v)-c.y-c.h/2)]:[0,0]);
}

// All deltas are integer source pixels. Keep the primary and any explicitly
// included mirrored/reused views fixed. Return offsets for the panel to apply.
export function autoAlign({views,alpha=128,elevation=0,limit=64,primary}){
  if(!Number.isInteger(limit)||limit<8||limit>128)throw Error('Set a grid limit from 8 to 128.');
  const sources=register(views,alpha,elevation);
  if(new Set(sources.map(v=>v.angle)).size!==views.length)throw Error('Assign a different direction to each view.');
  const anchor=Math.max(0,views.findIndex(v=>v.key===primary)),a=sources[anchor];
  if(!sources.some(c=>Math.abs(dot(a.d,c.d))<1-1e-8))throw Error('Auto align needs two nonparallel views.');
  const movable=views.map((_,i)=>i).filter(i=>{
    const v=views[i];
    return i!==anchor&&!v.mirrored&&!v.reused&&!v.source?.mirrored&&!v.source?.reused;
  }).sort((i,j)=>dot(a.d,sources[i].d)-dot(a.d,sources[j].d)||sources[i].angle.localeCompare(sources[j].angle));
  if(!movable.length)throw Error('Include another independent view to align.');

  const level=sources.every(c=>c.v[2]===-1);
  const score=scorer(sources,alpha,limit,level);
  const original=views.map(()=>[0,0]);
  const before=score(original);
  let best=original,after=before;
  const base=views.map(v=>[v.shiftX??0,v.shiftY??0]);
  const valid=(i,axis,n)=>Math.abs(base[i][axis]+n)<=8192;
  function consider(shifts){
    const value=score(shifts);
    if(value>after){after=value;best=shifts.map(pair=>pair.slice());}
  }
  if(before<1){
    const seed=centred(sources,anchor,movable);
    if(seed.every((pair,i)=>pair.every((n,axis)=>valid(i,axis,n))))consider(seed);
  }
  // Bound the cost of the oblique search, then verify each pass against
  // the requested grid. Only strictly better full-resolution offsets survive.
  const workLimit=level?limit:Math.min(limit,40);
  const trial=workLimit===limit?score:scorer(sources,alpha,workLimit,level);
  const pitch=Math.max(1,...sources.map(v=>Math.max(v.w,v.h)/workLimit));
  const shifts=best.map(pair=>pair.slice());
  let fit=trial===score?after:trial(shifts);
  for(const [radius,step] of [[6,pitch],[2,Math.max(1,pitch/3)],[1,1]]){
    if(after===1)break;
    for(const i of movable)for(let axis=0;axis<2;axis++){
      const start=shifts[i][axis];
      let winner=start;
      for(let j=1;j<=radius;j++)for(const sign of [-1,1]){
        const n=start+sign*Math.round(j*step);
        if(!valid(i,axis,n))continue;
        shifts[i][axis]=n;
        const value=trial(shifts);
        if(value>fit){winner=n;fit=value;}
      }
      shifts[i][axis]=winner;
    }
    consider(shifts);
  }
  if(!after)throw Error('No overlapping silhouettes found. Check the viewing directions and pivots.');
  return {before,after,shifts:views.map(({key},i)=>({key,
    shiftX:base[i][0]+best[i][0],shiftY:base[i][1]+best[i][1]}))};
}
