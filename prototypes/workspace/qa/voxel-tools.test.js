import test from 'node:test';
import assert from 'node:assert/strict';
import {inside,key,size,editCells,history,materialize} from '../../gate1/model.js';
import {voxelTools,line} from '../voxel-tools.js';

const {box,target}=voxelTools({inside,key,size});
const settings={width:1,shape:'cube',occupied:new Map(),mirror:[false,false,false]};
const p=[3,4,5];
const ids=points=>points.map(p=>p.join(',')).sort();

test('brush footprint clips to the lattice, respects slice and deduplicates symmetry',()=>{
  const options={...settings,width:3};
  assert.equal(target(p,'add',options).length,27);
  assert.equal(target(p,'add',{...options,shape:'sphere'}).length,7);
  assert.equal(target([0,0,0],'add',options).length,8);
  const mirrored={...options,mirror:[true,true,true]};
  const points=target([15,9,23],'add',mirrored);
  assert.equal(points.length,64);
  assert.equal(new Set(points.map(key)).size,64);
  const slice=target(p,'add',{...mirrored,slice:{axis:2,index:5}});
  assert.equal(slice.length,36);
  assert(slice.every(c=>c[2]===5));
});

test('line and rectangle use empty cells and the picked face plane',()=>{
  const options={...settings,occupied:new Map([[key(p),1]])};
  assert.deepEqual(line([1,1,1],[4,3,2]),[[1,1,1],[2,2,1],[3,2,2],[4,3,2]]);
  assert.deepEqual(target([5,4,5],'line',options,p),[[4,4,5],[5,4,5]]);
  const rect=target([5,7,8],'rectangle',options,p,1);
  assert.equal(rect.length,11);
  assert(rect.every(c=>c[1]===4&&!options.occupied.has(key(c))));
});

test('fill follows face-connected material, box respects bounds and slice',()=>{
  const cells=[p,[4,4,5],[4,4,6],[3,4,7],[5,4,5]];
  const occupied=new Map(cells.map((c,i)=>[key(c),i===4?2:1]));
  const slice={axis:2,index:5};
  assert.deepEqual(ids(target(p,'fill',{...settings,occupied})),ids(cells.slice(0,3)));
  assert.deepEqual(ids(target(p,'fill',{...settings,occupied,slice})),ids(cells.slice(0,2)));
  assert.deepEqual(ids(box([5,4,7],p,occupied,slice)),ids([p,[4,4,5],[5,4,5]]));
});

test('a whole stroke creates one undo entry and no-op strokes create none',()=>{
  const doc={base:[[...p,7]],edits:new Map()};
  const initial={past:[],present:doc,future:[]};
  const points=line(p,[12,4,5]);
  const paint=d=>editCells(d,points,3);
  const done=history(initial,paint);
  assert.equal(done.past.length,1);
  assert.equal(materialize(done.present).length,points.length);
  assert.equal(history(done,paint),done);
  assert.equal(history(done,'undo').present,doc);
  assert.deepEqual(materialize(doc),doc.base);
});
