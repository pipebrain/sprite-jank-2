import test from 'node:test';
import assert from 'node:assert/strict';
import {makeTruth,palette} from '../../gate1/fixture.js';
import {renderView,rgba,views as planes} from '../../gate1/model.js';
import {autoAlign} from '../auto-align.js';
import {reconstruct} from '../reconstruct.js';

function solid(angle,width,height,shifts={}){
  return {key:angle,angle,width,height,rgba:new Uint8Array(4*width*height).fill(255),
    pivotX:Math.floor(width/2),pivotY:height,...shifts};
}

// Compare the optimizer's fast projected-pixel counts against the full
// reconstruction path, including the common scale and snapped world origin.
function check(views,options={}){
  const original=structuredClone(views);
  const result=autoAlign({views,...options});
  assert.deepEqual(views,original);
  const {shifts,before,after}=result;
  const score=views=>reconstruct({views,...options,method:'hull'}).metrics.iou;
  assert.equal(score(views),before);
  assert.deepEqual(shifts.map(s=>s.key),views.map(v=>v.key));
  assert.equal(score(views.map((v,i)=>({...v,...shifts[i]}))),after);
  assert(after>=before);
  const index=Math.max(0,views.findIndex(v=>v.key===options.primary));
  const {key,shiftX=0,shiftY=0}=views[index];
  assert.deepEqual(shifts[index],{key,shiftX,shiftY});
  return result;
}

test('Auto align recovers the Kestrel side shift with a locked front and an overhead camera',()=>{
  const views=planes.map(({width,height},i)=>({
    width,height,key:i,angle:['S','W','Top'][i],pivotX:width/2,pivotY:i===2?height/2:height,
    rgba:rgba(renderView(makeTruth(),planes[i]),palette),shiftY:i===1?-3:0
  }));
  for(const group of [views,[views[1],views[2],views[0]]]){
    const {before,after,shifts}=check(group,{primary:0});
    assert(before<1);
    assert.equal(after,1);
    assert(shifts.every(s=>s.shiftX===0&&s.shiftY===0));
  }
});

test('Level turntable scores cover the full grid and preserve fixed and mirrored shifts',()=>{
  for(const limit of [64,128]){
    const views=[solid('W',20,193,{shiftY:-9}),solid('N',20,193,{mirrored:true}),
      solid('E',20,193,{reused:true}),solid('S',20,193),solid('SW',28,193,{shiftX:3})];
    const {shifts,before,after}=check(views,{primary:'S',limit});
    assert(after>before);
    for(const i of [1,2])assert.deepEqual(shifts[i],{key:views[i].key,shiftX:0,shiftY:0});
  }
});

test('Elevated and diagonal cameras are accepted only on the requested grid',()=>{
  const views=[solid('NW',16,48,{shiftX:4,shiftY:-3}),solid('S',16,48),solid('N',16,48)];
  const {before,after}=check(views,{primary:'N',elevation:30,limit:64});
  assert(after>before);
});

test('Non-overlapping single pixels can be centred without changing the unobservable axis',()=>{
  const views=[solid('W',1,1,{shiftX:7,shiftY:153}),solid('S',1,1,{shiftX:4,shiftY:4})];
  const result=autoAlign({views,primary:'S'});
  assert.equal(result.before,0);
  assert.equal(result.after,1);
  assert.deepEqual(result.shifts,[{key:'W',shiftX:7,shiftY:4},{key:'S',shiftX:4,shiftY:4}]);
});

test('A perfect offset is left intact and unsuitable inputs give actionable errors',()=>{
  const a=solid('S',10,10,{shiftX:-5,shiftY:3}),b=solid('W',6,10,{shiftX:10,shiftY:3});
  const result=check([a,b]);
  assert.equal(result.before,1);
  assert.deepEqual(result.shifts[1],{key:'W',shiftX:10,shiftY:3});
  assert.throws(()=>autoAlign({views:[a]}),/nonparallel/);
  assert.throws(()=>autoAlign({views:[a,a]}),/different direction/);
  assert.throws(()=>autoAlign({views:[a,solid('N',10,10)]}),/nonparallel/);
  assert.throws(()=>autoAlign({views:[a,{...b,source:{mirrored:true}}]}),/independent/);
  assert.throws(()=>autoAlign({views:[a,b],limit:129}),/grid limit/);
  b.rgba.fill(0);
  assert.throws(()=>autoAlign({views:[a,b]}),/empty/);
});
