import test from 'node:test';
import assert from 'node:assert/strict';
import {configureGrid,editPatch,inside,key,materialize,size} from '../../gate1/model.js';
import {voxelTools} from '../voxel-tools.js';

const {rotate}=voxelTools({inside,key,size});
const top={u:0,v:1,clockwise:-1};
const slice={axis:2,index:4};
const point=c=>c.slice(0,3);
const snapshot=cells=>new Map(cells.map(c=>[key(c),c[3]]));

function turn(state,plane,direction){
  const {doc,selectedPoints}=state;
  const occupied=snapshot(materialize(doc));
  const {changes,moved}=rotate(plane,direction,{...state,occupied});
  const next=editPatch(doc,changes);
  assert.equal(new Set(changes.map(key)).size,changes.length);
  assert.equal(materialize(next).length,occupied.size);
  assert.equal(moved.length,selectedPoints.length);
  return {...state,doc:next,selectedPoints:moved};
}

function scene(base,settings={}){
  return {doc:{base,edits:new Map()},selectedPoints:base.map(point),pivot:'selection',...settings};
}

test('every selection aspect ratio turns reversibly on each plane with either facing',()=>{
  configureGrid([24,24,24]);
  for(const [u,v] of [[0,1],[0,2],[1,2]])for(const clockwise of [-1,1]){
    const plane={u,v,clockwise};
    for(let w=1;w<=8;w++)for(let h=1;h<=8;h++){
      const a=[8,8,8,2],b=[8,8,8,5],c=[8,8,8,7];
      b[u]+=w-1;b[v]+=h-1;b[3-u-v]++;
      c[v]+=h-1;c[3-u-v]+=2;
      const original=scene([a,b,c]);
      const cw=turn(original,plane,'cw');
      const twice=turn(cw,plane,'cw');
      const half=turn(original,plane,'180');
      assert.deepEqual(twice,half);
      assert.deepEqual(turn(cw,plane,'ccw'),original);
      assert.deepEqual(turn(turn(twice,plane,'cw'),plane,'cw'),original);
    }
  }
});

test('cursor rotation keeps holes, colours, depth, unselected neighbours and prior edits',()=>{
  configureGrid([12,12,12]);
  const a=[6,5,4,2],b=[7,5,6,7],c=[5,4,6,8],d=[6,6,4,3];
  const original=scene([a,b,c],{cursor:[5,5,1],pivot:'cursor',selectedPoints:[a,b,d].map(point)});
  original.doc=editPatch(original.doc,[d,[6,5,4,10]]);
  const rotated=turn(original,top,'cw');
  assert.deepEqual(materialize(rotated.doc),[[5,3,6,7],[5,4,4,10],c,[6,4,4,3]]);
  assert.deepEqual(turn(rotated,top,'ccw'),original);
});

test('mixed odd/even slice has a stable quarter-turn pivot and an exact half-turn',()=>{
  configureGrid([8,9,6]);
  const outside=[2,3,3,1];
  const original=scene([[2,3,4,6],[4,4,4,9],outside],{slice,pivot:'slice',selectedPoints:[]});
  const cw=turn(original,top,'cw');
  assert.deepEqual(turn(cw,top,'ccw'),original);
  assert.deepEqual(turn(turn(turn(cw,top,'cw'),top,'cw'),top,'cw'),original);
  assert.deepEqual(materialize(turn(original,top,'180').doc),[outside,[3,4,4,9],[5,5,4,6]]);
});

test('empty and symmetric turns produce no edits, including points already on the pivot',()=>{
  configureGrid([9,9,9]);
  for(const base of [[],[[4,4,4,9]],[[3,4,4,2],[5,4,4,2],[4,3,4,2],[4,5,4,2]]]){
    const state=scene(base,{slice,pivot:'slice',selectedPoints:[]});
    assert.equal(turn(state,top,'cw').doc,state.doc);
  }
});

test('a partial collision or clipped turn fails before writing any colours',()=>{
  configureGrid([9,9,9]);
  const base=[[4,4,4,3],[5,4,4,7],[4,3,4,2]];
  const state=scene(base,{pivot:'cursor',cursor:[4,4,4],selectedPoints:base.slice(0,2).map(point)});
  const occupied=snapshot(base);
  assert.throws(()=>rotate(top,'cw',{...state,occupied}),/unselected voxel/);
  assert.throws(()=>rotate(top,'cw',{...state,occupied,cursor:[0,0,4]}),/outside the grid/);
  assert.deepEqual(occupied,snapshot(base));
  assert.deepEqual(state.selectedPoints,[[4,4,4],[5,4,4]]);
});
