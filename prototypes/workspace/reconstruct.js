// CPU references for the Sprite Processor. The generalised hull uses the
// Froxel experiment's intersection and nearest-surface rule. Separate camera
// bases allow diagonals and elevation without changing Gate 1's WASM ABI.
import {quantize} from '../gate1/model.js';
import {extractPalette} from './project-palette.js';
import {register,raster,support,dot} from './registration.js';
import {inflateMask} from './inflate.js';

export function colourTable(views,palette){
  if(palette){
    if(!Array.isArray(palette)||palette.length!==256||!palette.every(hex=>/^#[0-9a-f]{6}$/i.test(hex)))
      throw Error('Invalid source palette.');
    return {palette:['#00000000',...palette],names:['Empty',...palette.map((_,i)=>'Index '+i)],count:256};
  }
  return extractPalette(views.map(v=>v.rgba),{spread:true});
}
export function slotsFor(view,palette,indexed){
  if(!indexed||!view.indices)return quantize(view.rgba,palette);
  return Uint16Array.from(view.indices,(n,i)=>view.mask[i]?n+1:0);
}

const identity=[[1,0,0],[0,1,0],[0,0,1]];
const opposite=a=>a.map(n=>-n);
const floor=v=>Math.floor(v+1e-8);
export function camera(view,origin,basis){
  const transform=(axis,offset)=>[...basis.map(b=>dot(axis,b)),dot(origin,axis)-offset];
  const {width,height}=view;
  return {...view,u:transform(view.u,view.x),v:transform(view.v,view.y),d:transform(view.d,0),
    nearest:new Float64Array(width*height).fill(-Infinity),outside:new Set()};
}
const at=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z+a[3];
function score(cam){
  const {name,angle,mask,nearest,outside,width,height}=cam;
  const diff=new Uint8Array(mask.length);
  let hit=0,missing=0,excess=outside.size;
  for(let i=0;i<mask.length;i++){
    diff[i]=mask[i]+(nearest[i]>-Infinity?2:0);
    if(diff[i]===3)hit++;
    if(diff[i]===1)missing++;
    if(diff[i]===2)excess++;
  }
  return {name,angle,width,height,diff,hit,missing,excess,outside:outside.size,iou:hit/(hit+missing+excess||1)};
}
export function compare(cameras){
  const views=cameras.map(score);
  const sum=key=>views.reduce((n,view)=>n+view[key],0);
  const hit=sum('hit'),missing=sum('missing'),excess=sum('excess');
  return {hit,missing,excess,iou:hit/(hit+missing+excess||1),views};
}

// Project voxel centres for silhouette comparison and colour visibility.
export function traceRays(grid,[nx,ny,nz],cameras,hull=false){
  for(const c of cameras){
    c.nearest.fill(-Infinity);
    c.outside.clear();
  }
  let count=0;
  // The first pass carves occupancy and records the first surface seen on
  // every ray. Out-of-crop rays matter when scoring the single-view estimate.
  for(let iz=0,i=0;iz<nz;iz++)for(let iy=0;iy<ny;iy++)for(let ix=0;ix<nx;ix++,i++){
    const x=ix+.5,y=iy+.5,z=iz+.5;
    if(hull){
      let inside=true;
      for(const c of cameras){
        const u=floor(at(c.u,x,y,z)),v=floor(at(c.v,x,y,z));
        if(u<0||u>=c.width||v<0||v>=c.height||!c.mask[u+c.width*v]){inside=false;break;}
      }
      if(!inside)continue;
      grid[i]=1;
    }else if(!grid[i])continue;
    count++;
    for(const c of cameras){
      const u=floor(at(c.u,x,y,z)),v=floor(at(c.v,x,y,z));
      if(u<0||u>=c.width||v<0||v>=c.height){
        c.outside.add(v*1_000_000+u);
        continue;
      }
      const index=u+c.width*v;
      const d=at(c.d,x,y,z);
      if(d>c.nearest[index])c.nearest[index]=d;
    }
  }
  return count;
}

function solve(frames,box,scale,method,depth,palette,packed){
  const hull=method==='hull',main=frames[0];
  if(hull&&box.error)throw Error(box.error);
  const size=hull?box.extent.map(n=>Math.max(1,Math.ceil(n*scale-1e-8))):[main.width,depth,main.height];
  const [nx,ny,nz]=size;
  const basis=hull?identity:[main.u,opposite(main.d),opposite(main.v)];
  // A single frame defines its own front. Reproject this camera-local model
  // into the other input views at the same scale, with its midplane at depth 0.
  const origin=hull?box.origin.map(n=>n*scale):main.u.map((u,i)=>
    u*main.x+main.v[i]*(main.y+main.height)+main.d[i]*ny/2);
  const cameras=frames.map(f=>camera(f,origin,basis));
  const grid=hull?new Uint8Array(nx*ny*nz):inflateMask({...main,depth});
  const count=traceRays(grid,size,cameras,hull);
  if(!count)throw Error('No voxels survived the intersection. Adjust the shifts or remove a conflicting view.');
  const colours=colourTable(hull?frames:[main],palette);
  const paint=hull?cameras:[cameras[0]];
  for(const c of paint)c.slots=slotsFor(c,colours.palette,!!palette);
  // Stable x,y,z ordering and a deterministic tie in favour of the first
  // input camera. Keep all interior cells for subsequent sculpting.
  const cells=packed?new Uint8Array(4*count):[];
  let out=0;
  for(let x=0;x<nx;x++)for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
    if(!grid[x+nx*(y+ny*z)])continue;
    let best=Infinity,slot=0;
    for(const c of paint){
      const u=floor(at(c.u,x+.5,y+.5,z+.5)),v=floor(at(c.v,x+.5,y+.5,z+.5));
      const i=u+v*c.width;
      const distance=c.nearest[i]-at(c.d,x+.5,y+.5,z+.5);
      if(distance<best-1e-8){
        best=distance;
        slot=c.slots[i];
        if(best<1e-8)break;
      }
    }
    if(!slot)throw Error('An occupied cell could not be coloured.');
    if(packed){
      cells[out++]=x;cells[out++]=y;cells[out++]=z;cells[out++]=slot-1;
    }else cells.push([x,y,z,slot]);
  }
  return {method,size,cells,count,scale,basis,origin:origin.map(n=>n/scale),
    palette:colours.palette,names:colours.names,sourceColours:colours.count,metrics:compare(cameras)};
}

export function prepareViews({views,limit=64,depth=16,alpha=128,elevation=0,palette,primary}){
  if(!Number.isInteger(limit)||limit<8||limit>128)throw Error('Set a grid limit from 8 to 128.');
  if(!Number.isInteger(depth)||depth<1||depth>128)throw Error('Set a depth from 1 to 128.');
  const sources=register(views,alpha,elevation);
  const distinct=new Set(sources.map(v=>v.angle));
  const box=distinct.size===sources.length?support(sources):{error:'A view direction is repeated. Assign different directions or exclude one frame.'};
  const longest=Math.max(...(box.extent||[]),...sources.map(f=>Math.max(f.w,f.h)));
  const scale=Math.min(1,limit/longest);
  const rasters=sources.map(s=>raster(s,scale,alpha));
  // The Inflate radio must not change hull colour ties or camera order.
  const index=views.findIndex(v=>v.key===primary);
  return {rasters,box,scale,palette,index:Math.max(0,index),depth:Math.min(limit,depth),limit};
}
function prepare(options){
  const {rasters,box,scale,palette,index,depth}=prepareViews(options);
  const single=index>0?[rasters[index],...rasters.filter((_,i)=>i!==index)]:rasters;
  return (method,packed=false)=>{
    if(method!=='inflate'&&method!=='hull')throw Error('Choose Visual hull or Inflate.');
    return solve(method==='hull'?rasters:single,box,scale,method,depth,palette,packed);
  };
}

export function reconstruct(options){
  return prepare(options)(options.method);
}

// In the worker, reserve four bytes per occupied cell, storing the opaque
// palette index minus one. Transparent cells are absent, so slot 256 fits.
export function candidates(options){
  const run=prepare(options);
  const result={};
  for(const method of ['inflate','hull']){
    try{result[method]=run(method,true);}
    catch(e){result[method]={error:e.message};}
  }
  return result;
}
export function unpack(data){
  const cells=new Array(data.cells.length/4);
  for(let i=0;i<cells.length;i++){
    const j=i*4;
    cells[i]=[data.cells[j],data.cells[j+1],data.cells[j+2],data.cells[j+3]+1];
  }
  return {...data,cells};
}
