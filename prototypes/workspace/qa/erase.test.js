import test from 'node:test';
import assert from 'node:assert/strict';
import {configureGrid,inside,key,size,editCells,history,materialize} from '../../gate1/model.js';
import {voxelTools} from '../voxel-tools.js';

const {target}=voxelTools({inside,key,size});
configureGrid([9,7,5]);
const occupied=cells=>new Map(cells.map(c=>[key(c),c[3]]));
const selectionKeys=points=>new Set(points.map(key));
const options={width:1,shape:'cube',mirror:[false,false,false],operation:'erase',slot:7};
const xy={axis:2,index:1};
const sorted=points=>points.map(p=>p.join(',')).sort();
const expectPoints=(actual,expected)=>assert.deepEqual(sorted(actual),sorted(expected));

test('line operations share a path and include only cells that would change',()=>{
  const a=[1,1,1],b=[2,1,1],c=[3,1,1],d=[4,1,1],e=[5,1,1];
  const settings={...options,occupied:occupied([[...a,7],[...b,4],[...d,3],[...e,7]])};
  const run=extra=>target(e,'line',{...settings,...extra},a);
  expectPoints(run({operation:'add'}),[c]);
  expectPoints(run({operation:'paint'}),[b,d]);
  expectPoints(run({operation:'erase'}),[a,b,d,e]);
  const mask={selectionKeys:selectionKeys([a,b])};
  expectPoints(run(mask),[a,b]);
  expectPoints(run({...mask,operation:'paint'}),[b]);
  expectPoints(run({...mask,operation:'add'}),[c]);
});

test('rectangles use the first face or the active slice and deduplicate mirrored hits',()=>{
  const a=[3,1,1],b=[4,1,1],c=[5,2,1],above=[3,1,2],below=[3,1,0];
  const settings={...options,mirror:[true,false,false],
    occupied:occupied([[...a,7],[...b,3],[...c,9],[...above,3],[...below,5]])};
  expectPoints(target([4,2,2],'rectangle',settings,a,2),[a,b,c]);
  expectPoints(target([4,2,2],'rectangle',settings,a,1),[a,b,above]);
  expectPoints(target([4,2,2],'rectangle',{...settings,slice:xy},a,1),[a,b,c]);
  expectPoints(target([4,2,2],'rectangle',{...settings,operation:'paint'},a,2),[b,c]);
  expectPoints(target([4,2,2],'rectangle',{...settings,selectionKeys:selectionKeys([b,above])},a,2),[b]);
});

test('brush erase and paint respect the selection and slice while skipping empty or unchanged cells',()=>{
  const a=[3,1,1],b=[4,1,1],c=[5,1,1],d=[3,1,2];
  const settings={...options,width:3,shape:'sphere',slice:xy,selectionKeys:selectionKeys([a,b,d]),
    occupied:occupied([[...a,1],[...b,7],[...c,1],[...d,1]])};
  expectPoints(target(b,'erase',settings),[a,b]);
  expectPoints(target(b,'paint',{...settings,operation:'paint'}),[a]);
  expectPoints(target(b,'paint',{...settings,operation:'paint',width:1}),[]);
});

test('connected erase cannot cross a diagonal, another colour, an unselected bridge or a slice boundary',()=>{
  const a=[1,1,1],b=[2,1,1],c=[3,1,1],d=[3,1,2],diagonal=[4,2,1],other=[3,2,1];
  const settings={...options,occupied:occupied([[...a,1],[...b,1],[...c,1],[...d,1],[...diagonal,1],[...other,7]])};
  expectPoints(target(a,'fill',settings),[a,b,c,d]);
  expectPoints(target(a,'fill',{...settings,slice:xy}),[a,b,c]);
  const selected={...settings,selectionKeys:selectionKeys([a,c,d])};
  expectPoints(target(a,'fill',selected),[a]);
  expectPoints(target(b,'fill',selected),[]);
  expectPoints(target(c,'fill',{...selected,operation:'paint'}),[c,d]);
});

test('mirroring an erase flood uses only the sampled colour while paint samples each mirrored seed',()=>{
  const a=[1,1,1],x=[7,1,1],y=[1,5,1],both=[7,5,1],adjacent=[6,5,1];
  const settings={...options,mirror:[true,true,false],
    occupied:occupied([[...a,4],[...x,7],[...both,4],[...adjacent,4]])};
  expectPoints(target(a,'fill',settings),[a,both,adjacent]);
  expectPoints(target(y,'fill',settings),[]);
  expectPoints(target(a,'fill',{...settings,operation:'paint',slot:4}),[x]);
  expectPoints(target(a,'fill',{...settings,operation:'paint',slot:1}),[a,x,both,adjacent]);
  expectPoints(target(a,'fill',{...settings,operation:'paint',slot:4,mirror:[false,false,false]}),[]);
});

test('matching erase finds disconnected colour across a non-cubic grid within the chosen scope',()=>{
  const a=[0,0,1],b=[8,6,1],c=[8,6,4],d=[3,5,1],other=[8,0,1];
  const base=[[...a,7],[...b,7],[...c,7],[...d,7],[...other,3]];
  const settings={...options,slot:3,mirror:[true,true,true],occupied:occupied(base)};
  const selected={...settings,selectionKeys:selectionKeys([a,b,c,other])};
  expectPoints(target(a,'matching',settings),[a,b,c,d]);
  expectPoints(target(a,'matching',{...selected,slice:xy}),[a,b]);
  expectPoints(target(c,'matching',{...settings,slice:{axis:0,index:8}}),[b,c]);
  expectPoints(target(a,'matching',{...settings,slice:{axis:1,index:0}}),[a]);
  expectPoints(target([0,6,1],'matching',settings),[]);
  expectPoints(target(d,'matching',selected),[]);
  const state={past:[],present:{base,edits:new Map()},future:[]};
  const points=target(a,'matching',selected);
  const result=history(state,doc=>editCells(doc,points,0));
  assert.equal(result.past.length,1);
  assert.deepEqual(materialize(result.present),[[...d,7],[...other,3]]);
  assert.deepEqual(history(result,'undo').present,state.present);
});
