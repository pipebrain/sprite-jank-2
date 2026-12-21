import test from 'node:test';
import assert from 'node:assert/strict';
import {palette,names,makeTruth} from '../../gate1/fixture.js';
import {renderView,views} from '../../gate1/model.js';
import {encodeProject,decodeProject,encodeRGBA,parseProject,projectFilename,validateSize,maxProjectBytes} from '../project-file.js';
import {createProjectStore,openProjectFile,saveProjectFile} from '../project-storage.js';

const empty=(name='Grid')=>({name,size:[9,7,5],palette,names,refs:[],base:[],edits:new Map(),
  blocked:false,label:'New project',example:null});
const wire=()=>JSON.parse(encodeProject(empty()));
const decode=value=>decodeProject(JSON.stringify(value));
function references(){
  return ['front','left','top'].map((_,i)=>({
    width:2,height:1,x:0-i,y:i,slots:Uint8Array.of(0,i?0:12),enabled:!i,
    ...(i?{}:{custom:true,filename:'mask.png',modified:true})
  }));
}
function customColours(count){
  return {palette:[palette[0],...Array.from({length:count},(_,i)=>'#'+i.toString(16).padStart(6,'0'))],
    names:[names[0],...Array.from({length:count},(_,i)=>'Colour '+(i+1))]};
}

test('portable project runs independently of the active editor grid',()=>{
  assert.deepEqual(decodeProject(encodeProject(empty())),empty());
  const large={...empty(),size:[128,128,16],edits:new Map([[262143,[127,127,15,12]]])};
  assert.deepEqual(decodeProject(encodeProject(large)),large);
  const doc={...empty('Skiff'),base:[[0,0,0,1],[4,1,0,2]],refs:references(),
    edits:new Map([[0,[0,0,0,0]],[13,[4,1,0,9]],[314,[8,6,4,12]]])};
  const text=encodeProject(doc);
  const data=JSON.parse(text);
  assert.equal(data.format,'spritejank-project');
  assert.equal(data.version,2);
  assert.equal(data.type,'voxel');
  assert.deepEqual(data.refs.map(r=>r.view),['front','left','top']);
  const {doc:restored,imported}=parseProject(text);
  assert.equal(imported,false);
  assert.deepEqual(restored,doc);
  assert.equal(encodeProject(restored),text);
  restored.refs[0].slots[1]=1;
  assert.equal(doc.refs[0].slots[1],12);
  assert.equal(projectFilename('Study: 1/2'),'Study- 1-2.spritejank.json');
});

test('wide grids retain high coordinates, 512² guides and edits through disk and recovery',async t=>{
  const refs=references();
  refs[0]={...refs[0],width:512,height:512,x:-512,y:512,slots:new Uint8Array(512*512)};
  refs[0].slots[511]=1;
  refs[0].slots[512*512-1]=12;
  const doc={...empty('Wide'),size:[512,8,512],refs,base:[[511,7,511,5],[0,0,0,12]],
    edits:new Map([[0,[0,0,0,0]],[2_097_151,[511,7,511,12]]])};
  const file={name:'wide.spritejank.json',text:async()=>encodeProject(doc)};
  assert.deepEqual((await openProjectFile(file)).doc,doc);
  replace(t,'indexedDB',undefined);
  replace(t,'localStorage',undefined);
  const store=createProjectStore();
  await store.autosave(doc);
  assert.deepEqual(await store.read(store.recoveryId),doc);
  await store.clearRecovery();
  // Include three original RGBA images and up to six bytes per escaped
  // UTF-16 code unit for all names, with 64 KiB for the remaining metadata.
  const guides=3*(512*512*'256,'.length+4*Math.ceil(512*512*4/3));
  const text=6*(257*128+3*512+128+256)+64*1024;
  assert.ok(maxProjectBytes>2*2_097_152*'[511,511,511,256],'.length+guides+text);
});

test('1 to 256 colours plus empty survive projects, guide masks and v1 snapshots',()=>{
  for(const n of [1,12,255,256]){
    const Slots=n===256?Uint16Array:Uint8Array;
    const refs=references().map(ref=>({...ref,slots:Slots.of(0,n)}));
    refs[0].rgba=Uint8ClampedArray.of(42,17,255,0,210,0,12,183);
    const doc={...empty(),...customColours(n),refs,base:[[1,0,0,n],[2,0,0,n]],
      edits:new Map([[1,[1,0,0,0]],[3,[3,0,0,n]]])};
    const encoded=encodeProject(doc);
    assert.deepEqual(decodeProject(encoded),doc);
    const data=JSON.parse(encoded);
    assert.equal(data.refs[0].rgba,Buffer.from(refs[0].rgba).toString('base64'));
    assert.equal(data.refs[0].rgba,encodeRGBA(refs[0].rgba));
    const snapshot={...data,format:undefined,version:1,cells:[[2,0,0,n],[3,0,0,n]]};
    assert.deepEqual(decode(snapshot),{...doc,base:[[2,0,0,n]],label:'Import snapshot'});
    assert.throws(()=>decode({...data,base:[[0,0,0,n],[0,0,0,n]]}),/Duplicate/);
    assert.throws(()=>decode({...snapshot,edits:[[3,0,0,0]]}),/disagree/);
    assert.throws(()=>decode({...data,edits:[[0,0,0,n+1]]}),/colour slot/);
    data.refs[0].slots[0]=n+1;
    assert.throws(()=>decode(data),/reference pixels/);
  }
});

test('large original guide and slot 256 survive recovery without narrowing',async t=>{
  replace(t,'indexedDB',undefined);
  replace(t,'localStorage',undefined);
  const refs=references().map(ref=>({...ref,slots:Uint16Array.from(ref.slots)}));
  const rgba=Uint8ClampedArray.from({length:512*512*4},(_,i)=>i%256);
  refs[0]={...refs[0],width:512,height:512,slots:new Uint16Array(512*512).fill(256),rgba};
  const doc={...empty('Wide palette'),...customColours(256),size:[512,8,512],refs,
    base:[[511,7,511,256]],edits:new Map([[0,[0,0,0,256]]])};
  const store=createProjectStore();
  await store.autosave(doc);
  const restored=await store.read(store.recoveryId);
  assert.deepEqual(restored,doc);
  assert.notEqual(restored.refs[0].rgba,rgba);
  await store.clearRecovery();
});

test('malformed palettes and original pixel data cannot enter a project',()=>{
  const project={...empty(),refs:references()};
  const data=JSON.parse(encodeProject(project));
  for(const patch of [
    customColours(0),customColours(257),{palette:[...palette,'#abcdef']},
    {names:[...names.slice(0,-1),' ']},{names:[...names.slice(0,-1),'x'.repeat(129)]},
    {palette:['#ffffff01',...palette.slice(1)]},{palette:[palette[0],'#ffffff00',...palette.slice(2)]}
  ])assert.throws(()=>decode({...data,...patch}),/palette|colour/);
  for(const rgba of [null,[],123,'','invalid','!'.repeat(12),'AAAAAAAAAAAA','AAAAAAAAAAB=','AAAAAAAAAA==']){
    data.refs[0].rgba=rgba;
    assert.throws(()=>decode(data),/RGBA/);
  }
  for(const rgba of [null,[],new Uint8Array(8),new Uint8ClampedArray(7)]){
    project.refs[0].rgba=rgba;
    assert.throws(()=>encodeProject(project),/RGBA/);
  }
});

test('v1 snapshot imports visible cells, reference masks and editable overrides',()=>{
  const truth=makeTruth();
  const refs=views.map(v=>({view:v.view,width:v.width,height:v.height,slots:[...renderView(truth,v)],
    x:0,y:0,enabled:true}));
  const edits=[truth[0].slice(0,3).concat(0),truth[1].slice(0,3).concat(8)];
  const cells=[edits[1],...truth.slice(2)];
  const old={version:1,name:'Kestrel',size:[32,20,48],palette,names,refs,cells,edits,metrics:{}};
  const {doc,imported}=parseProject(JSON.stringify(old));
  assert.equal(imported,true);
  assert.equal(doc.example,'kestrel');
  assert.deepEqual([...doc.edits.values()],edits);
  assert.deepEqual([...doc.edits.values()].filter(c=>c[3]).concat(doc.base),cells);
  assert.ok(doc.refs.every(r=>r.slots instanceof Uint8Array));
  assert.deepEqual(decodeProject(encodeProject(doc)),doc);
  Object.assign(refs[0],{custom:true,filename:'front.png'});
  assert.equal(decode(old).example,'kestrel');
  assert.equal(decode(old).refs[0].filename,'front.png');
  refs[1].shifted=true;
  assert.equal(decode(old).example,'shifted');
  assert.equal(decode({...old,name:'Custom'}).example,null);
  // A cleared Kestrel can have the same name and grid as a reconstruction.
  assert.equal(decode({...old,example:null}).example,null);
  assert.equal(decode({...old,name:'My tutorial',example:'shifted'}).example,'shifted');
  assert.throws(()=>decode({...old,edits:[[...truth[1].slice(0,3),9]]}),/disagree/);
});

test('blocked projects require a valid reconstruction, while freeform masks are optional guides',()=>{
  const guides={...empty(),refs:references()};
  const raw=JSON.parse(encodeProject(guides));
  assert.throws(()=>decode({...raw,blocked:true}),/blocked/);
  raw.example='kestrel';
  raw.refs[1].enabled=true;
  assert.throws(()=>decode(raw),/32 × 20 × 48/);
  raw.size=[32,20,48];
  raw.blocked=true;
  assert.throws(()=>decode({...raw,...customColours(256)}),/twelve/);
  const restored=decode(raw);
  assert.equal(restored.blocked,true);
  assert.deepEqual(decodeProject(encodeProject(restored)),restored);
  raw.refs[0].enabled=false;
  assert.throws(()=>decode(raw),/two enabled references/);
  assert.throws(()=>decode({...raw,example:'shifted',blocked:false}),/two enabled references/);
  assert.throws(()=>decode({...raw,refs:[]}),/three references/);
});

test('dimensions, voxel addresses, edit keys, palette and masks are validated before use',()=>{
  for(const size of [[128,128,16],[128,128,128],[512,512,8],[8,512,512],[512,8,512]])
    assert.deepEqual(validateSize(size),size);
  for(const size of [[1,1,0],[1,2],[128,128,129],[512,512,9],[513,1,1],[1,513,1],[1,1,513],[1,1,3.5],['1',2,3],null])
    assert.throws(()=>validateSize(size));
  for(const patch of [
    {type:'sprite'},{version:7},{name:' '},{palette:palette.slice(1)},{names:[]},
    {palette:[palette[0],'not a colour',...palette.slice(2)]},
    {base:[[0,0,0,0]]},{base:[[0,0,0,13]]},{base:[[0,7,0,1]]},{base:[[9,0,0,1]]},
    {base:[[0,0,0,1],[0,0,0,2]]},{edits:[[1,0,0,0],[1,0,0,2]]},{edits:[[1.5,1,2,1]]},
    {edits:[[0,1,5,7]]},{edits:[[0,1,1,-1]]},{refs:[{}]},{blocked:'yes'},{example:'kestrel'}
  ])assert.throws(()=>decode({...wire(),...patch}));
  for(const bad of [{width:10},{x:-10},{slots:[0,256]},{slots:[1]},{view:'top'},{enabled:1}]){
    const file=JSON.parse(encodeProject({...empty(),refs:references()}));
    Object.assign(file.refs[0],bad);
    assert.throws(()=>decode(file));
  }
  assert.throws(()=>encodeProject({...empty(),edits:new Map([[7,[1,2,3,4]]])}),/key/);
  assert.throws(()=>decodeProject('PK\x03\x04'),/ZIP/);
  assert.throws(()=>decodeProject('{'),/JSON/);
  assert.throws(()=>decode({format:'spritejank-project',version:1,slug:'sprite'}),/voxel project/);
});

function replace(t,name,value){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{configurable:true,value});
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];});
}

test('native save and open retain a writable handle, cancellation never downloads or writes',async t=>{
  let data='',closed=false,cancel=false;
  const file={name:'Scene.spritejank.json',text:async()=>data};
  const handle={name:file.name,getFile:async()=>file,createWritable:async()=>({
    write:text=>{data=text;},close:()=>{closed=true;}
  })};
  const pick=()=>{if(cancel)throw new DOMException('Cancelled','AbortError');return handle;};
  replace(t,'showSaveFilePicker',pick);
  replace(t,'showOpenFilePicker',()=>[pick()]);
  assert.deepEqual(await saveProjectFile(empty()),{handle,filename:file.name,downloaded:false});
  assert.ok(closed);
  assert.deepEqual(await openProjectFile(),{handle,filename:file.name,imported:false,doc:empty()});
  cancel=true;
  assert.equal(await saveProjectFile(empty('Cancelled')),null);
  assert.equal(await openProjectFile(),null);
  assert.equal(data,encodeProject(empty()));
  await saveProjectFile(empty('Updated'),handle);
  assert.equal(data,encodeProject(empty('Updated')));
  await assert.rejects(openProjectFile({name:'Huge.json',size:maxProjectBytes+1}),/80 MiB/);
  cancel=false;
  data=JSON.stringify({version:1,name:'Custom',size:[8,8,8],refs:[],names,palette,cells:[],edits:[]});
  const imported=await openProjectFile();
  assert.equal(imported.handle,null);
  assert.equal(imported.imported,true);
  assert.equal(imported.doc.example,null);
});

test('an interrupted write is aborted and does not report success',async()=>{
  let aborted=false;
  const handle={createWritable:async()=>({
    write:()=>{throw Error('Disk full');},abort:()=>{aborted=true;}
  })};
  await assert.rejects(saveProjectFile(empty(),handle),/Disk full/);
  assert.equal(aborted,true);
});

test('recent projects are bounded, recovery isolated per editor, and fallback remains readable',async t=>{
  const entries=new Map();
  let full=false;
  replace(t,'indexedDB',undefined);
  replace(t,'localStorage',{
    get length(){return entries.size;},key:i=>[...entries.keys()][i],
    getItem:key=>entries.get(key),removeItem:key=>entries.delete(key),
    setItem(key,value){if(full)throw new DOMException('Full','QuotaExceededError');entries.set(key,value);}
  });
  const a=createProjectStore(),b=createProjectStore();
  assert.equal(await a.autosave(empty('A')),'localStorage');
  await b.autosave(empty('B'));
  const first=a.autosave(empty('Intermediate'));
  const second=a.autosave(empty('A2'));
  await Promise.all([first,second]);
  assert.equal((await b.read(a.recoveryId)).name,'A2');
  assert.equal((await a.read(b.recoveryId)).name,'B');
  for(let i=0;i<10;i++)await a.remember(empty('Item '+i));
  const list=await b.list();
  assert.equal(list.filter(row=>row.recovery).length,2);
  assert.equal(list.filter(row=>!row.recovery).length,8);
  assert.equal(list[0].name,'Item 9');
  assert.deepEqual(await b.read(list[0].id),empty('Item 9'));
  await a.clearRecent();
  assert.equal((await b.list()).length,2);
  await a.clearRecovery();
  assert.equal(await b.read(a.recoveryId),null);
  assert.deepEqual((await a.recover()).doc,empty('B'));
  full=true;
  assert.equal(await b.autosave(empty('Quota fallback')),'memory');
  assert.deepEqual(await b.read(b.recoveryId),empty('Quota fallback'));
  await b.remove(b.recoveryId);
  assert.deepEqual(await b.list(),[]);
});
