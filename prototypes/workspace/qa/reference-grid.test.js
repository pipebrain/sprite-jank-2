import test from 'node:test';
import assert from 'node:assert/strict';
import {palette,names} from '../../gate1/fixture.js';
import {configureGrid,history,key,materialize,registered,size,views} from '../../gate1/model.js';
import {encodeProject,decodeProject} from '../project-file.js';
import {growForReference,newReferenceSize,referenceSize} from '../reference-grid.js';

const project=size=>({size,name:'Study',palette,names,refs:[],base:[],edits:new Map(),
  example:null,blocked:false,label:'New project'});
function guide(width,height){
  const slots=new Uint8Array(width*height);
  slots[0]=1;
  slots[slots.length-1]=12;
  return {width,height,slots,x:0,y:0,enabled:true,custom:true,filename:'guide.png'};
}
const roundTrip=doc=>assert.deepEqual(decodeProject(encodeProject(doc)),doc);

test('a native-size PNG expands only the two axes of the chosen plane',()=>{
  const doc=project([24,24,24]),ref=guide(36,87);
  const before=structuredClone({doc,ref});
  const expected=[[36,24,87],[24,36,87],[36,87,24]];
  for(const [i,dims] of expected.entries()){
    assert.deepEqual(referenceSize(doc.size,i,ref),dims);
    const grown=growForReference(doc,i,ref);
    assert.deepEqual(grown.size,dims);
    assert.equal(grown.refs.length,3);
    assert.deepEqual(grown.refs[i],{...ref,modified:false,shifted:false});
    configureGrid(dims);
    for(const [j,r] of grown.refs.entries())if(i!==j){
      assert.equal(r.enabled,false);
      assert.equal(r.width,views[j].width);
      assert.equal(r.height,views[j].height);
      assert.ok(!r.slots.some(Boolean));
    }
    roundTrip(grown);
  }
  assert.deepEqual(referenceSize([51,24,87],0,ref),[51,24,87]);
  assert.deepEqual({doc,ref},before);
});

test('fresh projects use the exact pixel dimensions and at most 16 layers within the cell budget',()=>{
  const small=guide(7,87),large=guide(512,512);
  assert.deepEqual(newReferenceSize(0,small),[7,16,87]);
  assert.deepEqual(newReferenceSize(1,small),[16,7,87]);
  assert.deepEqual(newReferenceSize(2,small),[7,87,16]);
  assert.deepEqual(newReferenceSize(1,{width:512,height:400}),[10,512,400]);
  for(const [i,dims] of [[512,8,512],[8,512,512],[512,512,8]].entries()){
    assert.deepEqual(newReferenceSize(i,large),dims);
    roundTrip(growForReference(project(dims),i,large));
  }
  assert.throws(()=>newReferenceSize(0,{width:513,height:1}),/512/);
});

test('growth retains colour edits, additions and deletion overrides at their original XYZ',()=>{
  const doc=project([7,6,5]);
  configureGrid(doc.size);
  doc.base=[[5,5,3,2],[2,4,2,6],[0,1,0,3]];
  for(const c of [[5,5,3,0],[2,4,2,11],[6,5,4,5]])doc.edits.set(key(c),c);
  const original=encodeProject(doc),cells=materialize(doc);
  const grown=growForReference(doc,2,guide(51,87));
  assert.deepEqual(size,doc.size);
  assert.equal(encodeProject(doc),original);
  assert.equal(grown.base,doc.base);
  const stack=history({past:[],present:doc,future:[]},grown);
  assert.equal(history(stack,'undo').present,doc);
  configureGrid(grown.size);
  for(const c of doc.edits.values())assert.deepEqual(grown.edits.get(key(c)),c);
  assert.deepEqual(materialize(grown),cells);
  roundTrip(grown);
});

// Compare occupied points from the lower-left grid origin, not raster offsets.
function locations(doc){
  configureGrid(doc.size);
  return doc.refs.map((ref,i)=>{
    const view=views[i],{slots,clipped}=registered(ref,view),points=[];
    assert.equal(clipped,0);
    slots.forEach((slot,p)=>{
      if(slot)points.push([p%view.width,view.height-1-Math.floor(p/view.width),slot]);
    });
    return points;
  });
}

test('other guides keep world coordinates through odd and even growth, including Top and disabled guides',()=>{
  const doc=project([9,7,8]);
  doc.refs=[guide(2,3),guide(3,2),guide(2,2)].map((r,i)=>({...r,x:1,y:-1,enabled:i!==2}));
  const before=locations(doc);
  for(const i of [0,1,2])for(const pixels of [12,13,14]){
    const grown=growForReference(doc,i,guide(pixels,pixels+1));
    const after=locations(grown);
    for(const j of [0,1,2])if(j!==i){
      assert.deepEqual(after[j],before[j]);
      assert.equal(grown.refs[j].enabled,doc.refs[j].enabled);
      assert.equal(grown.refs[j].slots,doc.refs[j].slots);
      assert.notEqual(grown.refs[j],doc.refs[j]);
    }
    roundTrip(grown);
  }
  assert.deepEqual(locations(doc),before);
});

test('growth rejects fixed examples, invalid pixels and sizes beyond either grid limit',()=>{
  const doc=project([24,24,24]);
  for(const example of ['kestrel','shifted'])
    assert.throws(()=>growForReference({...doc,example},0,guide(36,87)),/fixed/);
  assert.throws(()=>growForReference(doc,3,guide(36,87)),/Front/);
  assert.throws(()=>growForReference(doc,1,guide(513,1)),/512/);
  assert.throws(()=>growForReference(doc,2,guide(512,512)),/2,097,152/);
  assert.throws(()=>growForReference(doc,0,{...guide(2,2),height:25}),/pixels/);
  assert.throws(()=>growForReference(doc,0,{...guide(1,1),slots:Uint8Array.of(13)}),/pixels/);
});

test('growth keeps 256-colour masks editable alongside their original RGBA pixels',()=>{
  const doc={...project([1,1,1]),palette:[palette[0],...Array(256).fill('#123456')],
    names:[names[0],...Array(256).fill('Blue')]};
  const original={...guide(2,1),slots:Uint16Array.of(255,256),
    rgba:Uint8ClampedArray.of(1,2,3,255,0,0,0,172)};
  const grown=growForReference(doc,0,original);
  assert.ok(grown.refs.every(ref=>ref.slots instanceof Uint16Array));
  const more=growForReference(grown,1,{...guide(5,4),slots:new Uint16Array(20).fill(256)});
  assert.equal(more.refs[0].rgba,original.rgba);
  assert.equal(more.refs[0].slots[1],256);
  roundTrip(more);
  assert.throws(()=>growForReference(doc,0,{...original,slots:Uint16Array.of(256,257)}),/pixels/);
  assert.throws(()=>growForReference(doc,0,{...original,rgba:new Uint8ClampedArray(4)}),/RGBA/);
});
