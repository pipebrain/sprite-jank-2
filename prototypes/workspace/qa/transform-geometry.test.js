import test from 'node:test';
import assert from 'node:assert/strict';
import {configureGrid,inside,key,size,editPatch,materialize,history} from '../../gate1/model.js';
import {transformGeometry} from '../transform-geometry.js';

const {boundsOf,boxPoints,combineSelection,adjustBounds,planTransform}=transformGeometry({inside,key,size});
configureGrid([12,10,8]);
const point=c=>c.slice(0,3);
const occupied=cells=>new Map(cells.map(c=>[key(c),c[3]]));
const state=(cells,selected=cells,extra={})=>({occupied:occupied(cells),selectedPoints:selected.map(point),...extra});
const sorted=points=>points.map(p=>p.join(',')).sort();
const a=[2,3,4,7],b=[3,3,4,1],c=[5,3,4,3],d=[5,4,4,9],e=[3,3,5,2];
const cells=[a,b,c,d,e];
const slice={axis:2,index:4};

function apply(base,{changes}){
  assert.equal(new Set(changes.map(key)).size,changes.length,'each position written once');
  const doc={base,edits:new Map()};
  return materialize(editPatch(doc,changes));
}

test('selection modes operate as sets and box bounds retain empty edges',()=>{
  const [p,q,r]=[a,b,c].map(point);
  assert.deepEqual(combineSelection([p,q],[q,r,r]),[q,r]);
  assert.deepEqual(combineSelection([p,q],[q,r,r],'add'),[p,q,r]);
  assert.deepEqual(combineSelection([p,q],[q,r],'subtract'),[p]);
  assert.deepEqual(combineSelection([p,q],[r,q,q],'intersect'),[q]);
  assert.deepEqual(boundsOf([r,q,p]),{lo:p,hi:r});
  assert.equal(boundsOf([]),null);
  const box={lo:[1,2,3],hi:[4,5,6]};
  assert.deepEqual(boxPoints(box,occupied(cells),slice),[p,q]);
  const selection=planTransform({kind:'bounds',...box},state(cells,[]));
  assert.deepEqual(selection,{changes:[],moved:[p,q,point(e)],bounds:box});
  const next=planTransform({kind:'move',delta:[0,-2,-3],target:'selection'},
    state(cells,selection.moved,{bounds:box}));
  assert.deepEqual(next,{changes:[],moved:[],bounds:{lo:[1,0,0],hi:[4,3,3]}});
});

test('selection dimensions, anchors, signed faces and successive centre resizes are exact',()=>{
  const initial={lo:[4,3,2],hi:[5,5,3]};
  const resize={kind:'resize',dims:[4,4,4]};
  assert.deepEqual(adjustBounds(initial,resize),{lo:[4,3,2],hi:[7,6,5]});
  assert.deepEqual(adjustBounds(initial,{...resize,anchor:'max'}),{lo:[2,2,0],hi:[5,5,3]});
  const centre=dims=>({kind:'resize',anchor:'centre',dims});
  let current=initial;
  for(let i=1;i<=4;i++)current=adjustBounds(current,centre([2+i,3+i,2+i]));
  assert.deepEqual(current,{lo:[2,1,0],hi:[7,7,5]});
  assert.deepEqual(adjustBounds(current,centre([2,3,2])),initial);
  assert.deepEqual(adjustBounds(initial,{kind:'face',axis:1,sign:-1,amount:2}),{lo:[4,1,2],hi:[5,5,3]});
  assert.deepEqual(adjustBounds(initial,{kind:'face',axis:1,sign:1,amount:-2}),{lo:[4,3,2],hi:[5,3,3]});
  const select={kind:'extrude',axis:0,sign:1,amount:2,target:'selection'};
  assert.deepEqual(planTransform(select,state(cells,[a,b])).moved,[a,b,c].map(point));
});

test('overlapping moves preserve colours, sparse holes and unselected neighbours in one undo step',()=>{
  const base=[a,b,c,e],source=state(base,[a,b,c]);
  const result=planTransform({kind:'move',delta:[1,0,0]},source);
  assert.deepEqual(result.moved,[[3,3,4],[4,3,4],[6,3,4]]);
  const expected=[[3,3,4,7],[4,3,4,1],[6,3,4,3],e];
  assert.deepEqual(sorted(apply(base,result)),sorted(expected));
  assert.deepEqual(source,state(base,[a,b,c]));
  const doc={base,edits:new Map()};
  const moved=history({past:[],present:doc,future:[]},editPatch(doc,result.changes));
  const undone=history(moved,'undo');
  assert.equal(undone.present,doc);
  assert.deepEqual(sorted(materialize(history(undone,'redo').present)),sorted(expected));
});

test('collision errors identify blocked destinations and leave the source unchanged',()=>{
  const source=state(cells,[a,b]);
  for(const spec of [
    {kind:'move',delta:[2,0,0]},
    {kind:'scale',factors:[2,1,1]},
    {kind:'scale',dims:[4,1,1]},
    {kind:'extrude',axis:0,sign:1,amount:2}
  ]){
    assert.throws(()=>planTransform(spec,source),err=>{
      assert.match(err.message,/unselected voxel/);
      assert.deepEqual(err.points,[point(c)]);
      assert.deepEqual(err.bounds.hi,point(c));
      return true;
    });
    assert.deepEqual(source,state(cells,[a,b]));
  }
  assert.throws(()=>planTransform({kind:'move',delta:[-3,0,0]},source),
    err=>/outside the grid/.test(err.message)&&err.bounds.lo[0]===-1);
});

test('integer enlargement copies each colour into its block, including gaps between selected cells',()=>{
  const left=[3,2,3,7],right=[5,2,3,2],gap=[5,3,3,6];
  const base=[left,right,gap];
  const plan=planTransform({kind:'scale',factors:[2,2,1]},state(base,[left,right]));
  assert.deepEqual(plan.bounds,{lo:[3,2,3],hi:[8,3,3]});
  assert.equal(plan.moved.length,8);
  assert.deepEqual(planTransform({kind:'scale',dims:[6,2,1]},state(base,[left,right])),plan);
  const blocks=[gap];
  for(const y of [2,3])for(const x of [3,4,7,8])blocks.push([x,y,3,x<7?7:2]);
  assert.deepEqual(sorted(apply(base,plan)),sorted(blocks));
  const uniform=planTransform({kind:'scale',factors:[2,2,2],anchor:'max'},state([a]));
  assert.deepEqual(uniform.bounds,{lo:[1,2,3],hi:point(a)});
  assert.equal(uniform.moved.length,8);
});

test('one-voxel changes resample colours and gaps without moving unselected material',()=>{
  const gap=[4,3,4,2],base=[a,b,gap,c];
  const grow=planTransform({kind:'scale',dims:[5,1,1]},state(base,[a,b,c],{slice}));
  assert.deepEqual(grow.moved,[point(a),point(b),[6,3,4]]);
  assert.deepEqual(sorted(apply(base,grow)),sorted([a,b,gap,[6,3,4,3]]));
  const shrink=planTransform({kind:'scale',dims:[3,1,1],anchor:'max'},state(base));
  assert.deepEqual(shrink.bounds,{lo:point(b),hi:point(c)});
  assert.deepEqual(sorted(apply(base,shrink)),sorted([[3,3,4,7],gap,c]));
  const doc={base,edits:new Map()};
  const result=history({past:[],present:doc,future:[]},editPatch(doc,shrink.changes));
  assert.equal(history(result,'undo').present,doc);
});

test('mixed-axis scale samples the nearest voxel centre and preserves the centre anchor',()=>{
  const base=[];
  for(let z=0;z<2;z++)for(let y=0;y<2;y++)for(let x=0;x<3;x++)
    base.push([4+x,3+y,3+z,1+x+3*y+6*z]);
  const result=planTransform({kind:'scale',dims:[2,3,1],anchor:'centre'},state(base));
  assert.deepEqual(result.bounds,{lo:[5,2,3],hi:[6,4,3]});
  assert.equal(result.moved.length,6);
  assert.deepEqual(sorted(apply(base,result)),sorted([
    [5,2,3,7],[6,2,3,9],[5,3,3,10],[6,3,3,12],[5,4,3,10],[6,4,3,12]
  ]));
});

test('scale cannot empty a sparse selection or resize a selection boundary',()=>{
  const source=state([a,c]);
  assert.throws(()=>planTransform({kind:'scale',dims:[1,1,1]},source),/remove all selected voxels/);
  const bounds=boundsOf(source.selectedPoints);
  for(const fields of [{dims:[5,1,1]},{factors:[2,1,1]}]){
    const spec={kind:'scale',target:'selection',...fields};
    assert.throws(()=>adjustBounds(bounds,spec),/Cube Select/);
    assert.throws(()=>planTransform(spec,source),/Cube Select/);
  }
  assert.deepEqual(planTransform({kind:'resize',dims:[5,1,1]},source).bounds.hi,[6,3,4]);
  assert.deepEqual(source,state([a,c]));
});

test('positive pull duplicates the exposed colour per column, push removes only selected layers',()=>{
  const base=[a,b,d,e];
  const pull={kind:'extrude',axis:0,sign:1,amount:2};
  const result=planTransform(pull,state(base,[a,b,d]));
  const expanded=apply(base,result);
  assert.deepEqual(sorted(expanded),sorted([...base,[4,3,4,1],[5,3,4,1],[6,4,4,9],[7,4,4,9]]));
  const push=planTransform({...pull,amount:-2},state(expanded,result.moved));
  assert.deepEqual(sorted(apply(expanded,push)),sorted(base));
  const reverse=planTransform({...pull,sign:-1},state(base,[a,b,d]));
  assert.deepEqual(sorted(reverse.changes),sorted([[1,3,4,7],[0,3,4,7],[4,4,4,9],[3,4,4,9]]));
  const removed=planTransform({...pull,amount:-2},state(base,[a,b,d]));
  assert.deepEqual(removed.moved,[]);
  assert.equal(removed.bounds,null);
  assert.deepEqual(apply(base,removed),[e]);
});

test('world-axis turns are right-handed about the cursor and reversible for all three axes',()=>{
  const cursor=[4,4,4];
  for(let axis=0;axis<3;axis++){
    const from=cursor.slice(),to=cursor.slice();
    from[(axis+1)%3]++;
    to[(axis+2)%3]++;
    const base=[[...from,7]],pivot={pivot:'cursor',cursor};
    const spec={kind:'rotate',axis,angle:90};
    const turned=planTransform(spec,state(base,base,pivot));
    assert.deepEqual(turned.moved,[to]);
    const next=apply(base,turned);
    assert.deepEqual(next,[[...to,7]]);
    assert.deepEqual(planTransform({...spec,angle:-90},state(next,next,pivot)).moved,[from]);
    assert.throws(()=>planTransform(spec,state([...base,[...to,9]],base,pivot)),
      err=>/unselected voxel/.test(err.message)&&sorted(err.points)[0]===to.join(','));
  }
});

test('selection-only quarter turns rotate mixed parity bounds without modifying colours',()=>{
  const bounds={lo:[2,3,4],hi:[4,4,4]};
  let current=bounds;
  for(let i=0;i<4;i++){
    const result=planTransform({kind:'rotate',angle:90,axis:2,target:'selection'},
      state(cells,[],{bounds:current,slice}));
    assert.deepEqual(result.changes,[]);
    assert.deepEqual(result.moved,boxPoints(result.bounds,occupied(cells),slice));
    current=result.bounds;
  }
  assert.deepEqual(current,bounds);
});

test('whole-slice turns retain layer bounds and never promote a slice to a selection',()=>{
  const turn={kind:'rotate',axis:2,angle:180};
  const result=planTransform(turn,state(cells,[],{slice}));
  assert.deepEqual(result.bounds,{lo:[0,0,4],hi:[11,9,4]});
  assert.deepEqual(result.moved,[]);
  const expected=cells.map(([x,y,z,n])=>z===4?[11-x,9-y,z,n]:[x,y,z,n]);
  assert.deepEqual(sorted(apply(cells,result)),sorted(expected));
  const cursorTurn=planTransform(turn,state([a,e],[],{slice,pivot:'cursor',cursor:[3,4,1]}));
  assert.deepEqual(sorted(apply([a,e],cursorTurn)),sorted([[4,5,4,7],e]));
});

test('planes forbid accidental depth changes, including explicit bounds and whole-slice rotation',()=>{
  const source=state(cells,[a,b],{slice});
  for(const spec of [
    {kind:'move',delta:[0,0,1]}, {kind:'move',target:'selection',delta:[0,0,1]},
    {kind:'scale',factors:[1,1,2]}, {kind:'scale',dims:[2,1,2]}, {kind:'extrude',axis:2,sign:-1,amount:1},
    {kind:'bounds',lo:[2,2,2],hi:[3,4,4]}, {kind:'rotate',axis:1,angle:90}
  ])assert.throws(()=>planTransform(spec,source),/slice/);
  assert.throws(()=>planTransform({kind:'rotate',axis:0,angle:90},state(cells,[],{slice})),/slice/);
});

test('invalid and oversized requests are rejected before allocating scaled output',()=>{
  for(const spec of [
    {kind:'move',delta:[0,1.5,0]}, {kind:'move',delta:[1,0]},
    {kind:'resize',dims:[0,4,4]}, {kind:'resize',dims:[4,4,4],anchor:'unknown'},
    {kind:'scale',factors:[1,1.1,1]}, {kind:'scale',factors:[1,10000000,1]},
    {kind:'scale',dims:[0,1,1]}, {kind:'scale',dims:[1.5,2,1]}, {kind:'scale',dims:[10000000,1,1]},
    {kind:'scale',dims:[3,1,1],factors:[2,1,1]}, {kind:'scale'},
    {kind:'extrude',axis:0,sign:1,amount:12}, {kind:'extrude',axis:-1,sign:1,amount:1},
    {kind:'face',axis:2,sign:-1,amount:-1}, {kind:'face',axis:2,sign:0,amount:1},
    {kind:'rotate',axis:3,angle:90}, {kind:'rotate',axis:0,angle:45}
  ])assert.throws(()=>planTransform(spec,state([a,b])));
});

test('identity previews do not create document edits',()=>{
  for(const spec of [
    {kind:'move',delta:[0,0,0]}, {kind:'scale',factors:[1,1,1]},
    {kind:'scale',dims:[4,2,2]},
    {kind:'extrude',axis:0,sign:1,amount:0}, {kind:'rotate',axis:1,angle:0}
  ]){
    const result=planTransform(spec,state(cells));
    assert.deepEqual(result.changes,[]);
    assert.deepEqual(result.moved,cells.map(point));
  }
});
