import assert from 'node:assert/strict';
import test from 'node:test';
import {createFusion,applySections} from '../fusion.js';
import {reconstruct,unpack} from '../reconstruct.js';
import {fusionOptions,encodeFusion,SOLID,EMPTY,LOCK_SOLID,LOCK_EMPTY,defaults,maxSetupBytes} from '../fusion-options.js';
import {defaultSetup,decodeSetup,encodeSetup} from '../pose-inputs.js';
import {makeTruth,palette} from '../../gate1/fixture.js';
import {renderView,rgba,views as planes} from '../../gate1/model.js';

function block(angle,width,height){
  return {key:angle,angle,width,height,pivotX:Math.floor(width/2),pivotY:height,
    rgba:new Uint8ClampedArray(4*width*height).fill(255)};
}
function world(candidate){
  const {cells,origin,scale}=candidate;
  return cells.map(c=>origin.map((n,i)=>Math.round((n*scale+c[i])*1e6)).join());
}
function match(options){
  const strict=reconstruct({...options,method:'hull'});
  const fuse=createFusion(options);
  const projected=unpack(fuse({}));
  assert.deepEqual(world(projected),world(strict));
  assert.deepEqual(projected.metrics,strict.metrics);
  assert(projected.cells.every(c=>c[3]&&c[3]<projected.palette.length));
  const altered=fuse({mix:.3,relief:1.5,softness:2});
  assert.equal(altered.surface>=altered.unseen,true);
  assert.deepEqual(unpack(fuse({})).cells,projected.cells);
  return projected;
}

test('Unmodified Fusion is the strict 1C geometry on the original Kestrel lattice',()=>{
  const truth=makeTruth();
  const views=planes.map(({width,height},i)=>({
    name:planes[i].view,width,height,angle:['S','W','Top'][i],pivotX:width/2,pivotY:i===2?height/2:height,
    rgba:rgba(renderView(truth,planes[i]),palette)
  }));
  const result=match({views});
  assert.equal(result.metrics.iou,1);
  assert.equal(result.count,8321);
  assert(result.unseen>0&&result.surface<result.count);
});

test('Strict mode keeps clipped, shifted, downsampled and elevated camera lattices',()=>{
  const views=['S','NW','E','N'].map(a=>block(a,79,113));
  views[1].shiftX=7;views[2].shiftY=13;
  for(const limit of [8,31,64]){
    const result=match({views,limit,depth:10,elevation:30});
    assert(Math.max(...result.size)<=limit);
  }
});

test('Single-view Fusion uses the whole silhouette at all depths',()=>{
  for(const angle of ['S','Top','NW'])for(const depth of [1,2,7,16]){
    const f=block(angle,12,11);
    f.rgba[4*(4+12*4)+3]=0;
    const options={views:[f],depth,elevation:30};
    const single=reconstruct({...options,method:'inflate'});
    const fused=createFusion(options)({mix:0});
    assert.equal(fused.count,single.count);
    assert.equal(fused.metrics.iou,1);
  }
});

test('Fractional downsampling keeps the final primary row without shifting the strict hull',()=>{
  const options={views:[block('S',19,28),block('W',20,31)],limit:8,depth:5};
  match(options);
  const result=createFusion(options)({mix:1});
  assert.equal(result.clipped,false);
  assert.equal(result.metrics.views[0].iou,1);
  assert.equal(result.count,reconstruct({...options,method:'inflate'}).count);
});

test('A detached accessory inflates at the depth of the registered subject',()=>{
  const front=block('S',9,9),side={...block('W',9,9),pivotX:-75};
  const fuse=createFusion({views:[front,side],limit:64,depth:9});
  const full=fuse({mix:1});
  assert.equal(full.clipped,false);
  assert.equal(full.metrics.views[1].excess,0);
  assert.equal(full.count,reconstruct({method:'inflate',views:[front],depth:9}).count);
  assert(fuse({mix:.5}).count>0);
});

test('Mixing, adding relief and surface blending preserve the authoring grid',()=>{
  const options={views:[block('S',12,10),block('W',8,10)],depth:6};
  const fuse=createFusion(options);
  const initial=fuse({}),inflated=fuse({mix:1}),soft=fuse({softness:4}),lit=fuse({relief:2});
  assert.equal(inflated.count,reconstruct({...options,method:'inflate'}).count);
  assert(soft.count<initial.count);
  assert(lit.count>initial.count);
  for(const item of [inflated,soft,lit]){
    assert.deepEqual(item.origin,initial.origin);
    assert.deepEqual(item.size,initial.size);
  }
  assert.deepEqual(fuse({blend:true}).metrics,initial.metrics);
});

test('Only marked cells change. Pinned fills and cuts override even zero strength',()=>{
  const size=[3,2,2],source=Float32Array.from([-4,4,-2,2,4,-4,-2,2,-2,2,-2,2]);
  const mask=Uint8Array.of(EMPTY,SOLID,LOCK_EMPTY,LOCK_SOLID,0,0);
  const stack={size,layers:[{z:0,mask}]};
  const encode=f=>Array.from(f,n=>Number(n<=0));
  assert.deepEqual(encode(applySections(source,size,stack,1)),[0,1,0,1,0,1,1,0,1,0,1,0]);
  assert.deepEqual(encode(applySections(source,size,stack,0)),[1,0,0,1,0,1,1,0,1,0,1,0]);
  const half=applySections(source,size,stack,.5);
  assert(half[0]>source[0]&&half[0]<0&&half[1]<source[1]&&half[1]>0);
  assert.deepEqual(half.slice(4),source.slice(4));
  assert.throws(()=>applySections(source,[4,2,2],stack,1),/slices/);
});

test('An explicit hollow section is exact after every slider change. Clearing it recovers the base',()=>{
  const fuse=createFusion({views:[block('S',10,10),block('W',10,10)]});
  const base=fuse({}),[w,h,d]=base.size,z=Math.floor(d/2);
  const mask=new Uint8Array(w*h).fill(EMPTY);
  for(let x=0;x<w;x++)mask[x]=SOLID;
  const stack={size:base.size,layers:[{z,mask}]};
  for(const mix of [0,.35,1]){
    const result=unpack(fuse({mix,relief:2,softness:3,stack,strength:1}));
    const row=result.cells.filter(c=>c[2]===z);
    assert.equal(row.length,w);
    assert(row.every(c=>c[1]===0&&c[3]>=1));
  }
  assert.deepEqual(fuse({stack,strength:0}).cells,base.cells);
  assert.deepEqual(fuse({}).cells,base.cells);
});

test('Version 2 settings validate masks, load version 1 and bound the maximum stack',()=>{
  const row={id:11,name:'image',fingerprint:'123',width:128,height:128,plan:{settings:{mode:'auto'},frames:[
    {name:'front',x:0,y:0,width:128,height:128,pivotX:64,pivotY:128}]}};
  const setup=defaultSetup(row,0);setup.limit=128;
  const stack={size:[128,128,128],layers:Array.from({length:128},(_,z)=>({z,mask:new Uint8Array(128*128).fill(z%2?1:4)}))};
  setup.fusion={mix:.2,softness:2.1,relief:1.1,strength:.45,blend:true,stack};
  const raw=encodeSetup([row],setup,'fusion');
  assert(Buffer.byteLength(raw)<maxSetupBytes);
  const restored=decodeSetup([row],raw);
  assert.deepEqual(restored.fusion,setup.fusion);
  assert.equal(restored.method,'fusion');
  const v1={...JSON.parse(raw),version:1,method:'hull'};delete v1.fusion;
  assert.deepEqual(decodeSetup([row],JSON.stringify(v1)).fusion,defaults);
  for(const bad of [{mix:1.1},{relief:-1},{softness:8},{strength:Infinity},{blend:'true'},{stack:{size:[],layers:[]}}]){
    assert.throws(()=>fusionOptions(bad),/Invalid/);
  }
  const short=encodeFusion({stack:{size:[2,2,2],layers:[{z:0,mask:Uint8Array.of(1,2,3,4)}]}});
  for(const mask of ['11111','0000','1a34','1235',null]){
    short.stack.layers[0].mask=mask;
    assert.throws(()=>fusionOptions(short,true),/Invalid/);
  }
});
