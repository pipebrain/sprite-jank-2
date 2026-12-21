import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync,crc32} from 'node:zlib';
import {readZipEntries} from '../../../web/src/engine/browser-wad.js';
import {cropFrame,encodeRecipe,exportBatch,exportFrames,fingerprint,frameFilename,framePNG,frameSize,
  maxRecipeBytes,parseRecipe} from '../sheet-io.js';

function fixture(){
  const rgba=Uint8ClampedArray.from([
    1,2,3,0,     7,9,11,1,     15,18,21,255,
    24,27,30,65, 33,36,39,128, 42,45,48,255
  ]);
  const frame={x:1,y:0,width:2,height:2,pivotX:1,pivotY:3,name:'Idle',angle:'Front',pose:'A',enabled:true};
  return {name:'Turnaround.png',width:3,height:2,rgba,fingerprint:fingerprint(rgba),scale:100,
    settings:{mode:'auto',background:'key',key:'#FEFCFF',alpha:128,tolerance:32,columns:1,rows:1,gap:0,margin:0},
    frames:[frame,{...frame,enabled:false,name:'Skip'}, {...frame,name:'idle',pivotX:-1,angle:'Side'}]};
}

// Check the PNG emitted by the shared RGBA writer without a browser canvas.
function readPixels(bytes,width,height){
  const file=Buffer.from(bytes);
  assert.equal(file.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.equal(file.readUInt32BE(16),width);
  assert.equal(file.readUInt32BE(20),height);
  const compressed=[];
  for(let at=8;at<file.length;){
    const n=file.readUInt32BE(at);
    assert.equal(crc32(file.subarray(at+4,at+8+n)),file.readUInt32BE(at+8+n));
    if(file.toString('ascii',at+4,at+8)==='IDAT')compressed.push(file.subarray(at+8,at+8+n));
    at+=n+12;
  }
  const raw=inflateSync(Buffer.concat(compressed)),stride=width*4+1,rgba=[];
  assert.equal(raw.length,height*stride);
  for(let y=0;y<height;y++){
    assert.equal(raw[y*stride],0);
    rgba.push(...raw.subarray(y*stride+1,(y+1)*stride));
  }
  return rgba;
}

test('PNG crops preserve partial alpha and exact colours, upscaling without interpolation',async()=>{
  const sheet=fixture(),frame=sheet.frames[0];
  const blob=await framePNG(sheet,frame);
  assert.equal(blob.type,'image/png');
  const a=[7,9,11,1],b=[15,18,21,255],c=[33,36,39,128],d=[42,45,48,255];
  assert.deepEqual(readPixels(await blob.arrayBuffer(),2,2),[...a,...b,...c,...d]);
  const {width,height,rgba}=cropFrame({...sheet,scale:200},frame);
  assert.deepEqual([width,height],[4,4]);
  assert.deepEqual([...rgba],[a,a,b,b,a,a,b,b,c,c,d,d,c,c,d,d].flat());
  assert.deepEqual([...cropFrame({...sheet,scale:50},frame).rgba],d);
  assert.deepEqual(frameSize({scale:1},frame),{width:1,height:1});
  assert.deepEqual(sheet.rgba,fixture().rgba);
});

test('overlapping boxes isolate owned pixels and preserve manually added margins',()=>{
  const sheet=fixture(),frame=sheet.frames[0];
  sheet.owners=Uint16Array.of(0,1,256,0,0,1);
  const merged=cropFrame(sheet,frame).rgba;
  assert.deepEqual([...cropFrame(sheet,{...frame,owner:1}).rgba],
    [7,9,11,1,0,0,0,0,33,36,39,128,42,45,48,255]);
  assert.deepEqual([...cropFrame(sheet,{...frame,owner:256}).rgba],
    [0,0,0,0,15,18,21,255,33,36,39,128,0,0,0,0]);
  assert.deepEqual(merged,cropFrame(fixture(),frame).rgba);
  assert.throws(()=>cropFrame({...sheet,owners:new Uint16Array(5)},frame),/masks/);
});

test('recipe stores editable metadata and checks original image pixels independently of filename',()=>{
  const sheet=fixture();
  sheet.frames[1].owner=17;
  sheet.frames[2].name='Arme · Côte';
  sheet.scale=75;
  const raw=encodeRecipe(sheet);
  assert.equal(raw.includes('"rgba"'),false);
  const parsed=parseRecipe(raw,{...sheet,name:'Copy.png'});
  assert.deepEqual(parsed,{settings:sheet.settings,frames:sheet.frames,scale:75});
  assert.equal(encodeRecipe({...sheet,...parsed}),raw);
  const edited=sheet.rgba.slice();
  edited[0]++;
  assert.throws(()=>parseRecipe(raw,{...sheet,fingerprint:fingerprint(edited)}),/different sheet/);
  assert.throws(()=>parseRecipe(raw,{...sheet,width:2,height:3}),/different sheet/);
  // Unknown fields do not reach the detector or become CSS or export paths.
  const unsafe=JSON.parse(raw);
  unsafe.settings.script='ignored';
  unsafe.frames[0].file='../unsafe.png';
  assert.deepEqual(parseRecipe(JSON.stringify(unsafe),sheet),parsed);
});

test('recipe import rejects malformed or oversized data before applying edits',()=>{
  const sheet=fixture(),raw=encodeRecipe(sheet);
  assert.throws(()=>parseRecipe('invalid',sheet),/JSON/);
  assert.throws(()=>parseRecipe('é'.repeat(maxRecipeBytes/2+1),sheet),/1 MiB/);
  for(const mutate of [
    r=>r.version++,r=>r.source=null,r=>r.settings.mode='layers',r=>r.settings.key='invalid',
    r=>r.settings.alpha=256,r=>r.settings.tolerance=-1,r=>r.settings.columns='2',r=>r.scale=0,
    r=>r.scale=401,r=>r.scale=33.3,r=>r.frames=Array(257).fill(r.frames[0]),
    r=>r.frames[0]=null,r=>r.frames[1].x=-1,r=>r.frames[2].height=3,r=>r.frames[1].owner=257,
    r=>r.frames[0].pivotX=8193,r=>r.frames[0].enabled=1,r=>r.frames[0].pose='x\n',
    r=>r.frames[0].angle='x'.repeat(129),
    r=>Object.assign(r.settings,{mode:'grid',columns:2,margin:1})
  ]){
    const value=JSON.parse(raw);
    mutate(value);
    assert.throws(()=>parseRecipe(JSON.stringify(value),sheet),String(mutate));
  }
  assert.equal(encodeRecipe(sheet),raw);
});

test('ZIP contains only enabled frames, stable original indices, pivots and distinct safe filenames',async()=>{
  const sheet=fixture();
  sheet.scale=200;
  sheet.frames.push({...sheet.frames[0],name:'../../escape'});
  const blob=await exportFrames(sheet);
  assert.equal(blob.type,'application/zip');
  const files=await readZipEntries(new Uint8Array(await blob.arrayBuffer()));
  const manifest=JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
  assert.deepEqual([...files.keys()],['manifest.json','frames/Idle.png','frames/idle-2.png','frames/escape.png']);
  assert.deepEqual(manifest.source,{name:'Turnaround.png',width:3,height:2,fingerprint:sheet.fingerprint});
  assert.deepEqual(manifest.settings,sheet.settings);
  assert.equal(manifest.version,1);
  assert.equal(manifest.scale,200);
  assert.deepEqual(manifest.frames.map(f=>f.id),[1,3,4]);
  assert.deepEqual(manifest.frames[1],{...sheet.frames[2],id:3,file:'frames/idle-2.png',
    output:{width:4,height:4,pivotX:-2,pivotY:6}});
  for(const frame of manifest.frames){
    const pixels=readPixels(files.get(frame.file),4,4);
    assert.deepEqual(pixels,[...cropFrame(sheet,frame).rgba]);
  }
  assert.equal(frameFilename({name:'CON.png'}),'_CON.png');
  assert.equal(frameFilename({name:'..'}),'frame.png');
});

test('bounded outputs reject invalid crops, blank selections and excessive totals before encoding',async()=>{
  const sheet=fixture(),frame=sheet.frames[0];
  assert.throws(()=>cropFrame(sheet,{...frame,width:3}),/within the sheet/);
  assert.throws(()=>cropFrame({...sheet,rgba:new Uint8ClampedArray(2)},frame),/pixels/);
  await assert.rejects(exportFrames({...sheet,frames:[sheet.frames[1]]}),/Enable/);
  const max={...frame,x:0,width:4096,height:2048};
  const large={...sheet,width:max.width,height:max.height,frames:[max]};
  // The tiny test buffer is intentional. Both checks run before cropFrame.
  await assert.rejects(exportFrames({...large,scale:101}),/8,388,608/);
  await assert.rejects(exportFrames({...large,frames:Array(5).fill(max)}),/33,554,432/);
});

test('batch ZIP decodes each source once, isolating duplicate sheet names, scales and overlapping frames',async()=>{
  const {rgba,...meta}=fixture();
  const other=rgba.slice();
  other[4]=231;
  const inputs=[
    {...meta,name:'../Turnaround.png'},
    {...meta,name:'../Turnaround.png',scale:50,fingerprint:fingerprint(other),
      frames:[{...meta.frames[0],owner:1},{...meta.frames[2],owner:2}]}
  ];
  const calls=[];
  const masks=Uint16Array.of(0,1,1,0,1,2);
  const blob=await exportBatch(inputs,async(source,i)=>{
    assert.equal(source,inputs[i]);
    calls.push(i);
    return {fingerprint:source.fingerprint,rgba:i?other:rgba,owners:i?masks:undefined};
  });
  assert.deepEqual(calls,[0,1]);
  const files=await readZipEntries(new Uint8Array(await blob.arrayBuffer()));
  assert.equal(files.size,6);
  for(const [i,sheet] of inputs.entries()){
    const folder='0'+(i+1)+'-Turnaround/';
    const manifest=JSON.parse(new TextDecoder().decode(files.get(folder+'manifest.json')));
    assert.equal(manifest.source.fingerprint,sheet.fingerprint);
    assert.equal(manifest.scale,sheet.scale);
    assert.deepEqual(manifest.frames.map(f=>f.id),i?[1,2]:[1,3]);
    for(const frame of manifest.frames){
      const {width,height}=frame.output;
      const pixels=readPixels(files.get(folder+frame.file),width,height);
      assert.deepEqual(pixels,[...cropFrame({...sheet,rgba:i?other:rgba,owners:i?masks:undefined},frame).rgba]);
    }
  }
});

test('batch rejects changed pixels and preflights every sheet and aggregate before decoding',async()=>{
  const {rgba,...meta}=fixture(),frame=meta.frames[0];
  const blocked=async()=>{assert.fail('Decoded before validating all sources');};
  await assert.rejects(exportBatch([],blocked),/at least one sheet/);
  await assert.rejects(exportBatch([meta,{...meta,frames:[meta.frames[1]]}],blocked),/Enable/);
  await assert.rejects(exportBatch([meta,{...meta,scale:-1}],blocked),/scale/);
  const many={...meta,frames:Array(256).fill(frame)};
  await assert.rejects(exportBatch([...Array(8).fill(many),meta],blocked),/2,048/);
  const big={...frame,x:0,width:4096,height:2048};
  const large={...meta,width:big.width,height:big.height,frames:[big]};
  await assert.rejects(exportBatch([...Array(4).fill(large),meta],blocked),/33,554,432/);
  const calls=[];
  await assert.rejects(exportBatch([meta,meta,meta],async(source,i)=>{
    calls.push(i);
    return {rgba,fingerprint:i?'fnv1a-00000000':source.fingerprint};
  }),/source changed/);
  assert.deepEqual(calls,[0,1]);
});
