import test from 'node:test';
import assert from 'node:assert/strict';
import {png} from '../../gate0/adapters/png.js';
import {findImage,gameCatalog,gameSheet,atlasParts} from '../game-sources.js';
import {encodeRecipe,parseRecipe,fingerprint} from '../sheet-io.js';

function file(path,data){
  return Object.assign(new File([data],path.split('/').at(-1)),{webkitRelativePath:path.includes('/')?path:''});
}
const text='image=images/enemies/wisp.png\n[hover]\nframes=1\nduration=300ms\ntype=looped\n'+
  'frame=0,0,1,0,1,2,-1,3\nframe=0,1,0,0,1,2,2,1\n';
const src=Uint8Array.of(26,84,23,1, 51,50,237,64, 50,24,207,0, 120,50,150,255);

test('FLARE folder resolves exact paths in mod priority order and keeps native pixels',async()=>{
  const packed=await png(2,2,src);
  const original=file('mods/fantasycore/images/enemies/wisp.png',packed);
  const selected=file('mods/empyrean_campaign/images/enemies/wisp.png',packed);
  const catalog=await gameCatalog([selected,original,file('mods/fantasycore/animations/enemies/wisp.txt',text),
    file('mods/empyrean_campaign/animations/._wisp.txt','bad'),file('mods/fantasycore/engine/settings.txt','bad')]);
  assert.deepEqual(catalog.warnings,[]);
  assert.equal(catalog.entries.length,1);
  const item=catalog.entries[0];
  assert.equal(item.file,selected);
  const sheet=await gameSheet(item.file,item.game);
  assert.deepEqual([...sheet.rgba],[...src]);
  assert.deepEqual(sheet.frames.map(f=>[f.nativeIndex,f.pose,f.angle]),[[0,'hover-01','W'],[1,'hover-01','NW']]);
});

test('flat file selection rejects missing, duplicate and unrelated names',async()=>{
  const cfg=file('wisp.txt',text),art=file('wisp.png',await png(2,2,src));
  assert.equal((await gameCatalog([cfg,art])).entries.length,1);
  await assert.rejects(gameCatalog([cfg,art,art]),/Multiple files/);
  await assert.rejects(gameCatalog([cfg,file('other.png',art)]),/Missing images/);
  await assert.rejects(gameCatalog([file('big.wad','xxx'),art]),/one WAD/);
  assert.throws(()=>findImage([{path:'images/loot/wisp.png'}],'images/enemies/wisp.png'),/Missing/);
});

test('6144-square sources retain native pose numbers over three bounded windows',()=>{
  const frames=Array.from({length:64},(_,i)=>({
    x:(i>>3)*768,y:(i%8)*768,width:768,height:768,source:{frame:i>>3}
  }));
  const parts=atlasParts(frames,6144,6144);
  assert.deepEqual(parts.map(p=>[p.x,p.width,p.first,p.end]),[[0,2304,0,24],[2304,2304,24,48],[4608,1536,48,64]]);
  assert(parts.every(p=>p.height===6144&&p.width*p.height<=16777216));
  assert.throws(()=>atlasParts(frames.map(f=>({...f,source:{frame:0}})),6144,6144),/single pose/);
});

test('native recipes reattach original provenance across edits and reject source substitution',async()=>{
  const {entries:[item]}=await gameCatalog([file('wisp.txt',text),file('wisp.png',await png(2,2,src))]);
  const result=await gameSheet(item.file,item.game);
  const sheet={...result,name:item.name,scale:100,nativeFrames:result.frames,
    fingerprint:fingerprint(result.rgba,[result.origin,result.frames]),
    settings:{mode:'native',background:'none',alpha:128,tolerance:32,columns:1,rows:1,gap:0,margin:0}};
  const edited=JSON.parse(encodeRecipe(sheet));
  edited.frames.reverse();
  edited.frames[0].source.frame=123;
  edited.frames[0].pivotX=9;
  const plan=parseRecipe(JSON.stringify(edited),sheet);
  assert.deepEqual(plan.frames[0].source,sheet.nativeFrames[1].source);
  assert.equal(plan.frames[0].pivotX,9);
  edited.frames[0].nativeIndex=2;
  assert.throws(()=>parseRecipe(JSON.stringify(edited),sheet),/Unrecognized game frame/);
  edited.source.origin.clip='wrong';
  assert.throws(()=>parseRecipe(JSON.stringify(edited),sheet),/different sheet/);
  const indices=new Uint8Array(4);
  const first=fingerprint(result.rgba,[result.origin],indices);
  indices[1]=18;
  assert.notEqual(first,fingerprint(result.rgba,[result.origin],indices));
});
