import test from 'node:test';
import assert from 'node:assert/strict';
import {createFields,signedDistance} from '../fusion-fields.js';
import {inflateMask} from '../inflate.js';
import {axes} from '../registration.js';

const close=(a,b)=>assert(Math.abs(a-b)<1e-5,`${a} vs ${b}`);
const occupied=f=>Uint8Array.from(f,n=>n<=0);
function camera(angle,width,height,depth,mask=new Uint8Array(width*height).fill(1),elevation=0){
  const {u,v,d}=axes(angle,elevation);
  const centre=(a,offset)=>[...a,offset-a[0]*width/2-a[1]*depth/2-a[2]*height/2];
  return {mask,width,height,rgba:new Uint8ClampedArray(4*width*height).fill(255),
    u:centre(u,width/2),v:centre(v,height/2),d:centre(d,0)};
}

// Direct nearest-pixel search, including the transparent exterior.
function reference(mask,w,h,x,y){
  const solid=x>=0&&y>=0&&x<w&&y<h&&!!mask[y*w+x];
  let best=Infinity;
  for(let v=-1;v<=h;v++)for(let u=-1;u<=w;u++){
    const hit=u>=0&&v>=0&&u<w&&v<h&&!!mask[v*w+u];
    if(solid!==hit)best=Math.min(best,Math.hypot(x-u,y-v));
  }
  return (solid?-1:1)*(best-.5);
}

test('Signed distances agree with exhaustive search on holes, islands and thin diagonals',()=>{
  for(const [w,h] of [[1,1],[1,13],[13,1],[9,17],[12,8]]){
    const mask=Uint8Array.from({length:w*h},(_,i)=>i%w===Math.floor(i/w)||i%7===0?255:0);
    const distances=signedDistance(mask,w,h);
    assert(distances instanceof Float32Array);
    distances.forEach((d,i)=>close(d,reference(mask,w,h,i%w,Math.floor(i/w))));
    mask.fill(255);mask[0]=0;
    if(mask.length>1)signedDistance(mask,w,h).forEach((d,i)=>close(d,reference(mask,w,h,i%w,Math.floor(i/w))));
  }
});

test('Completely empty and completely filled authored sections stay finite on a 128² lattice',()=>{
  const mask=new Uint8Array(128*128);
  assert(signedDistance(mask,128,128).every(d=>Number.isFinite(d)&&d>0));
  mask.fill(1);
  const full=signedDistance(mask,128,128);
  assert(full.every(d=>Number.isFinite(d)&&d<0));
  assert.equal(full[0],-.5);
  assert.equal(full[63+64*128],-63.5);
  assert.throws(()=>signedDistance(mask,0,128),/mask/);
  assert.throws(()=>signedDistance(mask,128,127),/mask/);
});

test('Unblended fields match projected masks at oblique angles, elevation and far outside the crop',()=>{
  const mask=Uint8Array.from({length:30},(_,i)=>i%3===1?1:0);
  const size=[11,8,9];
  const cameras=['S','SE','Top'].map(angle=>camera(angle,6,5,8,mask,24));
  const project=(c,x,y,z)=>{
    const coordinate=a=>Math.floor(a[0]*(x+.5)+a[1]*(y+.5)+a[2]*(z+.5)+a[3]+1e-8);
    return reference(mask,6,5,coordinate(c.u),coordinate(c.v));
  };
  const hull=createFields({cameras,size})();
  hull.forEach((value,i)=>{
    const x=i%11,y=Math.floor(i/11)%8,z=Math.floor(i/88);
    close(value,Math.max(...cameras.map(c=>project(c,x,y,z))));
  });
  const c=cameras[0];
  c.u[3]-=8192;
  const shifted=createFields({cameras:[c],size})();
  assert.equal(shifted[0],Math.fround(project(c,0,0,0)));
});

test('Inflation at full mix exactly preserves the 1C baseline for odd and even thicknesses',()=>{
  const width=19,height=13;
  const mask=Uint8Array.from({length:width*height},(_,i)=>i%width<15&&i!==121||i===18);
  for(const depth of [1,2,3,4,5,7,16,127,128]){
    const cameras=[camera('N',width,height,depth),camera('S',width,height,depth,mask)];
    const fields=createFields({cameras,primary:1,size:[width,depth,height],depth});
    const expected=inflateMask({width,height,mask,depth});
    assert.deepEqual(occupied(fields({mix:1,softness:4})),expected);
  }
});

test('Opposite parity retains the exact depth and chooses the near endpoint',()=>{
  const cameras=[camera('S',1,4,6)];
  const fields=createFields({cameras,size:[1,6,4],depth:3});
  assert.deepEqual([...occupied(fields({mix:1})).slice(0,6)],[0,1,1,1,0,0]);
});

test('Softness rounds the strongest pair, independently of camera order, before interpolation',()=>{
  const size=[7,7,7],cameras=['S','W','Top'].map(angle=>camera(angle,7,7,7));
  const fields=createFields({cameras,size,depth:3});
  const hull=fields(),soft=fields({softness:4}),inflate=fields({mix:1}),partial=fields({mix:.3,softness:4});
  assert.equal(hull[0],-.5);
  assert.equal(soft[0],.5);
  assert.equal(soft[3+7*(3+7*3)],-2.5);
  const reversed=createFields({cameras:cameras.reverse(),size,depth:3});
  assert.deepEqual(reversed({softness:4}),soft);
  partial.forEach((v,i)=>close(v,soft[i]*.7+inflate[i]*.3));
  hull.fill(30);inflate.fill(30);
  assert.equal(fields()[0],-.5);
  assert.deepEqual(fields({mix:.3,softness:4}),partial);
});

test('Masked relief expands bright rays within the band, preserving black and transparent neighbours',()=>{
  const c=camera('S',4,1,10,Uint8Array.of(1,1,0,1));
  c.rgba.fill(0,4,7);
  const fields=createFields({cameras:[c],size:[4,10,1],depth:2});
  const base=fields({mix:1}),raised=fields({mix:1,relief:2});
  assert.equal(occupied(base).reduce((a,b)=>a+b),6);
  assert.equal(occupied(raised).reduce((a,b)=>a+b),14);
  assert(raised.every((d,i)=>i%4===0||i%4===3||d===base[i]));
  for(const bad of [{relief:4},{mix:2},{mix:NaN},{softness:-1}])assert.throws(()=>fields(bad),/controls/);
});
