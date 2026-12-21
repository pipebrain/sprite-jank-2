import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTruth,palette} from '../../gate1/fixture.js';
import {renderView,rgba,views as planes} from '../../gate1/model.js';
import {heading} from '../registration.js';
import {candidates,unpack,reconstruct} from '../reconstruct.js';
import {defaultSetup,encodeSetup,decodeSetup,turntable,viewInput,loadSources} from '../pose-inputs.js';

function image(angle,w,h,options={}){
  const width=w+4,height=h+2,rgba=new Uint8ClampedArray(4*width*height);
  for(let y=1;y<=h;y++)for(let x=2;x<w+2;x++)rgba.set([50,x,80,255],4*(x+y*width));
  return {width,height,rgba,pivotX:2,pivotY:h+1,angle,key:angle,...options};
}

test('The registered hull reproduces the Gate 1 Kestrel mask and count',()=>{
  const views=planes.map(({width,height},i)=>({
    width,height,angle:['Front','+X','Top'][i],pivotX:width/2,pivotY:i===2?height/2:height,
    rgba:rgba(renderView(makeTruth(),planes[i]),palette)
  }));
  const result=reconstruct({views,method:'hull'});
  assert.equal(result.count,8321);
  assert.equal(result.metrics.hit,1615);
  assert.equal(result.metrics.iou,1);
});

test('Pivots, trimmed margins, shifts and outside-crop predictions use one scale',()=>{
  const views=[image('S',12,16,{pivotX:5}),image('W',8,16,{pivotY:24,shiftY:7})];
  const {hull,inflate}=candidates({views});
  assert.deepEqual(hull.origin,[-3,0,0]);
  assert.deepEqual(hull.size,[12,8,16]);
  assert.equal(hull.count,1536);
  assert.equal(hull.metrics.iou,1);
  assert.equal(inflate.metrics.views[0].iou,1);
  assert(inflate.metrics.views[1].outside>0);
  assert(inflate.metrics.excess>0);
  assert.deepEqual(unpack(hull),reconstruct({views,method:'hull'}));
  views[1].shiftY++;
  const moved=candidates({views}).hull;
  assert.equal(moved.count,12*8*15);
  assert.equal(moved.metrics.missing,20);
  assert.equal(moved.metrics.excess,0);
  views[1].shiftY=200;
  const conflict=candidates({views});
  assert.match(conflict.hull.error,/overlap/);
  assert(conflict.inflate.cells.length);
});

test('Rotation-zero, duplicate, parallel, oblique and elevated views',()=>{
  assert.equal(heading('side'),'W');
  assert.equal(heading('Left'),'E');
  const front=image('S',10,15,{pivotX:7});
  assert.equal(candidates({views:[image('All',6,9)]}).inflate.metrics.iou,1);
  assert.match(candidates({views:[front,front]}).hull.error,/repeated/);
  const views=[front,{...front,angle:'N'}];
  assert.match(candidates({views}).hull.error,/nonparallel/);
  const tilted=candidates({views,elevation:30,limit:8});
  assert(tilted.hull.count>0&&Math.max(...tilted.hull.size)<=8);
  assert.equal(tilted.hull.scale,tilted.inflate.scale);
  assert.equal(tilted.inflate.metrics.views[0].iou,1);
  const oblique=candidates({views:[front,{...front,angle:'NW'}]});
  assert(oblique.hull.count>0);
  assert.equal(oblique.hull.metrics.excess,0);
});

test('Palette indices zero and 255 survive packing and choosing Inflate leaves hull colour ties alone',()=>{
  const colours=Array(256).fill('#AABBCC');
  const views=['S','W'].map((angle,i)=>{
    const f=image(angle,3,4);
    f.indices=new Uint8Array(f.width*f.height).fill(i?255:0);
    return f;
  });
  const options={views,palette:colours};
  const {hull,inflate}=candidates(options),other=candidates({...options,primary:'W'});
  assert(unpack(inflate).cells.every(c=>c[3]===1));
  assert(unpack(other.inflate).cells.every(c=>c[3]===256));
  assert.deepEqual(hull,other.hull);
  assert.deepEqual(new Set(unpack(hull).cells.map(c=>c[3])),new Set([1,256]));
});

test('Reject empty or unknown views, invalid limits, bad source data and invalid methods',()=>{
  const view=image('S',3,3);
  const run=options=>reconstruct({method:'inflate',views:[view],...options});
  for(const limit of [7,129,32.5])assert.throws(()=>run({limit}),/limit/);
  assert.throws(()=>run({views:[]}),/Include/);
  assert.throws(()=>run({views:Array(11).fill(view)}),/Include/);
  assert.throws(()=>run({views:[{...view,angle:'walk'}]}),/direction/);
  assert.throws(()=>run({views:[{...view,width:5}]}),/pixels/);
  assert.throws(()=>run({method:'invalid'}),/Choose/);
  view.rgba.fill(0);
  assert.throws(()=>run({}),/empty/);
  view.rgba[3]=100;
  assert.throws(()=>run({}),/empty/);
  assert(run({alpha:100}).count>0);
});

test('Rare highlights survive reducing more than 256 distinct RGB colours',()=>{
  const f=image('S',32,17);
  for(let i=0;i<544;i++){
    const j=4*(2+i%32+(1+Math.floor(i/32))*f.width);
    f.rgba.set([i%16,(i>>4)%16,0,255],j);
  }
  f.rgba.set([255,255,255,255],4*(2+f.width));
  const result=reconstruct({method:'inflate',views:[f],depth:1});
  assert.equal(result.sourceColours,257);
  assert.equal(result.palette.length,257);
  assert.equal(result.palette[result.cells.find(([x,,z])=>x===0&&z===16)[3]],'#FFFFFF');
});

function row(id,angles){
  const frames=angles.map((angle,i)=>({x:i*4,y:0,width:4,height:6,pivotX:2,pivotY:6,
    enabled:true,pose:angle?'idle':'',name:'frame '+i,angle}));
  return {id,name:'sheet '+id,width:4*angles.length,height:6,fingerprint:'same-pixels',
    plan:{frames,settings:{mode:'auto',background:'auto',alpha:128,tolerance:32}}};
}

test('Only named independent views from one pose are included by default',()=>{
  const r=row(2,['W','NW','N','NE','E','SE','S','SW']);
  r.origin={kind:'flare'};
  const f=r.plan.frames;
  f[2].source={mirrored:true};f[3].source={reused:true};f[4].enabled=false;f[7].pose='walk';
  const setup=defaultSetup(r,0);
  assert.equal(setup.elevation,30);
  assert.equal(setup.inputs.length,7);
  assert.deepEqual(setup.inputs.filter(v=>v.enabled).map(v=>v.angle),['W','NW','SE','S']);
  const blank=defaultSetup(row(1,Array(5).fill('')),2);
  assert.deepEqual(blank.inputs.filter(v=>v.enabled).map(v=>v.index),[2]);
  assert.deepEqual(turntable(blank.inputs,true).map(v=>v.angle),['S','SE','E','NE','N']);
  assert.deepEqual(turntable(blank.inputs,false).map(v=>v.angle),['S','SW','W','NW','N']);
  assert.deepEqual(turntable(defaultSetup(row(1,Array(8).fill('')),0).inputs,true).map(v=>v.angle),
    ['S','SE','E','NE','N','NW','W','SW']);
  assert.equal(defaultSetup(row(5,Array(11).fill('')),5).inputs.length,1);
});

test('A setup round trips identical sheets with changed IDs and rejects altered crops or masking',()=>{
  const a=row(1,['S']),b=row(2,['W']);
  const setup=defaultSetup(a,0);
  setup.inputs.push({...viewInput(b,0),shiftX:-13});
  assert.equal(loadSources([a,b],setup.inputs).length,2);
  const text=encodeSetup([a,b],setup,'inflate');
  const rows=[{...b,id:33},{...a,id:44}];
  const restored=decodeSetup(rows,text);
  assert.deepEqual(restored.inputs.map(v=>v.key),['44-0','33-0']);
  assert.equal(restored.primary,'44-0');
  assert.equal(restored.inputs[1].shiftX,-13);
  assert.equal(restored.method,'inflate');
  assert.throws(()=>decodeSetup(rows,text.replace('"inflate"','"none"')),/valid/);
  assert.throws(()=>decodeSetup(rows,text.replace('-13','-8193')),/valid/);
  a.plan.frames[0].pivotX++;
  assert.throws(()=>decodeSetup(rows,text),/restore/);
  a.plan.frames[0].pivotX--;
  a.plan.settings.background='none';
  assert.throws(()=>decodeSetup(rows,text),/restore/);
});
