// Browser integration uses synthetic artwork only. No local game installation needed.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';

async function check(browser,offline){
  const {encodeDoomPatch,buildPwad,readZipEntries}=await import('../../../web/src/engine/browser-wad.js');
  const {png}=await import('../../gate0/adapters/png.js');
  const page=await browser.newPage({offline,hasTouch:true,viewport:{width:1440,height:900},acceptDownloads:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  const b=name=>page.getByRole('button',{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  async function download(name){
    const [f]=await Promise.all([page.waitForEvent('download'),b(name).click()]);
    return fs.readFile(await f.path());
  }
  const zip=async name=>readZipEntries(new Uint8Array(await download(name)));
  const json=(files,name='manifest.json')=>JSON.parse(new TextDecoder().decode(files.get(name)));
  const file=(name,data,mimeType='application/octet-stream')=>({name,mimeType,buffer:Buffer.from(data)});
  const modal=page.getByRole('dialog');
  const sample=()=>page.locator('.game-samples').waitFor();
  await page.goto(offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site);
  await enableButtons(page);
  const initial=await download('Export JSON');
  await b('File').click();
  await page.getByRole('menuitem',{name:/^Import game sprites/}).click();
  const pick=field('Open sprite WAD');
  await pick.setInputFiles(file('invalid.wad','broken'));
  await modal.getByRole('alert').waitFor();

  const palette=Buffer.alloc(768);
  palette.set([255,100,20,20,30,40,20,30,40]);
  const patch=encodeDoomPatch([0,1,2,1,2,0],[1,1,1,1,1,0],3,2,1,4);
  const wad=buildPwad([['PLAYPAL',palette],['TESTA2A8',patch],['TESTB0',patch],['DEMOB0',patch]]);
  await pick.setInputFiles(file('sample.wad',wad));
  await field('Find game sprites').fill('test');
  await b('TEST').click();
  await sample();
  await b('Import sheet').click();
  await b('Inspect TESTA8').click();
  assert.equal(await field('Pivot X').inputValue(),'2');
  assert.equal(await field('Pivot Y').inputValue(),'4');
  await b('Next pose').click();
  assert.equal(await field('Frame name').inputValue(),'TESTB0');
  await b('Previous pose').click();
  await field('Filter frames').selectOption('pose');
  assert.equal(await page.locator('.sp-reel button').count(),2);
  await field('Filter frames').selectOption('');
  assert.deepEqual(await download('Save PLAYPAL'),palette);
  await b('Edit sheet').click();
  await field('Processed sprite sheet').waitFor();
  await b('Select frame 2').click();
  await field('Frame name').fill('Changed');await field('Frame name').blur();
  const recipe=await download('Save recipe');
  await b('Restore native frames').click();
  await field('Load recipe').setInputFiles(file('saved.json',recipe,'application/json'));
  await page.waitForFunction(()=>[...document.querySelectorAll('input')].some(i=>i.value==='Changed')||
    document.querySelector('.sp-reel')?.textContent.includes('Changed'));
  const doom=await zip('Export ZIP'),m=json(doom);
  assert.equal(m.source.origin.kind,'doom');
  assert.equal(m.source.origin.palette[2],'#141E28');
  const flipped=m.frames[1];
  assert.equal(flipped.name,'Changed');
  assert.equal(flipped.source.mirrored,true);
  assert.equal(flipped.source.lump,'TESTA2A8');
  assert.deepEqual([...doom.get(flipped.indices)],[2,1,0,0,2,1]);
  assert.deepEqual(await download('Export JSON'),initial);

  // Mixed transparent colours would be rounded by a Canvas round trip.
  const pixels=Uint8Array.of(125,71,253,1, 22,54,103,124, 7,33,105,0, 29,39,49,255);
  const image=file('wisp.png',await png(2,2,pixels),'image/png');
  const descriptor=file('wisp.txt','image=images/enemies/wisp.png\n'+
    '[idle]\nframes=1\nduration=530ms\ntype=looped\nframe=0,0,0,0,2,1,-2,4\nframe=0,1,0,1,2,1,8,3\n'+
    '[hit]\nframes=1\nduration=250ms\ntype=play_once\nframe=0,0,0,0,2,2,0,0\n','text/plain');
  await b('Game sprites').click();
  await field('Open FLARE files').setInputFiles([descriptor,image]);
  await b('wisp · idle').click();await sample();
  await b('Select matches').click();
  await b('Import 2 sheets').click();
  await b('Inspect wisp-idle-01-W').waitFor();
  assert.equal(await field('Pivot X').inputValue(),'-2');
  await field('Load recipe').setInputFiles(file('wrong.json',recipe,'application/json'));
  await page.getByText(/This recipe belongs to a different sheet/).waitFor();
  const flare=await zip('Export ZIP'),clip=json(flare);
  assert.equal(clip.source.origin.clip,'idle');
  assert.equal(clip.source.origin.durationMs,530);
  assert.deepEqual(clip.frames.map(f=>f.source.mapDirection),['SW','W']);
  assert.deepEqual(clip.frames.map(f=>f.angle),['W','NW']);
  for(const [i,f] of clip.frames.entries())assert.deepEqual(
    flare.get(f.file),await png(2,1,pixels.subarray(i*8,(i+1)*8)));
  const mixed=await zip('Export all sheets');
  const manifests=[...mixed.keys()].filter(n=>n.endsWith('/manifest.json')).map(n=>json(mixed,n));
  assert.deepEqual(manifests.map(m=>m.source.origin.kind),['doom','flare','flare']);
  assert.equal(manifests[0].frames[1].name,'Changed');
  assert.deepEqual(await download('Export JSON'),initial);
  // An embedded indexed PNG and Build's column-major ART both retain their
  // original slots even when two swatches are visually indistinguishable.
  const {colors,indexed,grp,art}=await import('./game-fixtures.js');
  await b('Game sprites').click();
  await field('Open sprite WAD').setInputFiles(file('embedded.wad',
    buildPwad([['PLAYPAL',colors],['EMBDA0',indexed()]])));
  await b('EMBD').click();await sample();await b('Import sheet').click();
  await b('Inspect EMBDA0').waitFor();
  assert.equal(await field('Pivot X').inputValue(),'-1');
  const chex=await zip('Export ZIP'),embedded=json(chex).frames[0];
  assert.equal(embedded.source.format,'png');
  assert.deepEqual([...chex.get(embedded.indices)],[1,2,3,3,2,0]);

  const bank=Buffer.alloc(768);bank.set([12,20,40,12,20,40,51,42,3],3);
  const tiles=Array.from({length:5},()=>({width:3,height:2,x:-1,indices:[1,2,3,0,255,1]}));
  const build=grp([['DEFS.CON',Buffer.from('define LIZTROOP 1680')],['PALETTE.DAT',bank],
    ['TILES006.ART',art(1680,tiles)]]);
  await b('Game sprites').click();
  await field('Open Duke3D GRP').setInputFiles(file('DUKE3D.GRP',build));
  await field('Find game sprites').fill('liztroop');
  await b('Assault Trooper · LIZTROOP').click();await sample();
  assert.equal(await page.locator('.game-samples canvas').count(),8);
  await b('Import sheet').click();await b('Inspect LIZTROOP Walk 1 SE').click();
  assert.equal(await field('Pivot X').inputValue(),'2');
  assert.deepEqual(await download('Save RGB palette'),bank.map(c=>c*4));
  const duke=await zip('Export ZIP'),actor=json(duke);
  assert.equal(actor.source.origin.kind,'duke');
  assert.equal(actor.source.origin.transparentIndex,255);
  assert.deepEqual(actor.frames.map(f=>f.source.tile),[1680,1681,1682,1683,1684,1683,1682,1681]);
  assert.deepEqual([...duke.get(actor.frames[7].indices)],[255,3,1,1,0,2]);
  assert.deepEqual(await download('Export JSON'),initial);
  await page.setViewportSize({width:390,height:812});
  await b('Sheets').tap();await b('Game sprites').tap();
  await b('Tile 1680').tap();await sample();await b('Import sheet').tap();
  await b('Inspect Tile 1680').waitFor();
  await b('Sheets').tap();await b('Game sprites').tap();
  await field('Open FLARE files').setInputFiles([descriptor,image]);
  await b('wisp · hit').tap();await sample();
  await b('Import sheet').tap();await b('Inspect wisp-hit-01-W').waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const offline of [true,false])await check(browser,offline);
    console.log('Game import, pose views, editable recipe, palette, PNG and mixed archive passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
