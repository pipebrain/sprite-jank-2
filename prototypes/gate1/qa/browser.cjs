// Exercise the production UI in fresh Chromium contexts. The test does not import the editor.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

const root = path.resolve(__dirname, '..'), dist = path.join(root, 'dist');
const evidence = path.join(root, 'evidence');
const site = 'https://gate1.invalid/SpriteJank/reconstruction/';
const desktop = {width:1440, height:900}, mobile = {width:390, height:844};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const fixture = name => path.join(dist, 'fixtures', name);
const key = ([x,y,z]) => (z*20+y)*32+x;
const views = [
  {name:'front', width:32, height:48, pixel:([x,y,z])=>(47-z)*32+x, depth:([x,y])=>y},
  {name:'left', width:20, height:48, pixel:([x,y,z])=>(47-z)*20+y, depth:([x])=>-x},
  {name:'top', width:32, height:20, pixel:([x,y])=>(19-y)*32+x, depth:([x,y,z])=>-z},
];

function score(target, seen, clipped=0) {
  let hit = 0;
  for (const point of seen) if (target.has(point)) hit++;
  const missing = target.size + clipped - hit, excess = seen.size - hit;
  return {hit, missing, excess, iou:hit/(hit+missing+excess || 1)};
}

// Reproject the exported voxel coordinates independently and check the full intersection.
// The truth fixture only supplies the 3D score and clean reference colour oracle.
function inspect(doc, truth) {
  assert.equal(doc.version, 1);
  assert.deepEqual(doc.size, [32,20,48]);
  assert.equal(doc.refs.length, 3);
  assert.equal(doc.edits.length, 0);
  const occupied = new Set(doc.cells.map(key));
  assert.equal(occupied.size, doc.cells.length);
  for (const c of doc.cells) {
    assert(c.length===4 && c.every(Number.isInteger) && c[3]>0 && doc.palette[c[3]]);
    assert(doc.size.every((n,i)=>c[i]>=0 && c[i]<n));
  }
  const targets = [];
  const masks = views.map(({name,width,height,pixel}, i)=>{
    const ref = doc.refs[i];
    assert.deepEqual([ref.view,ref.width,ref.height,ref.slots.length],[name,width,height,width*height]);
    const target = new Set();
    let clipped = 0;
    ref.slots.forEach((slot,p)=>{
      if (!slot) return;
      const x = p%width+ref.x, y = Math.floor(p/width)+ref.y;
      if (x>=0 && y>=0 && x<width && y<height) target.add(y*width+x);
      else clipped++;
    });
    if (ref.enabled) {
      // Measure the distance to the frontmost hull voxel independently for each ray.
      const depth=views[i].depth;
      const near=Array(width*height).fill(Infinity);
      for (const c of doc.cells) near[pixel(c)]=Math.min(near[pixel(c)],depth(c));
      targets.push({target,pixel,depth,near,slot:c=>ref.slots[pixel(c)-ref.x-ref.y*width]});
    }
    return {view:name, enabled:ref.enabled, clipped, ...score(target, new Set(doc.cells.map(pixel)), clipped)};
  });
  assert(targets.length>=2);
  for (let x=0;x<32;x++) for (let y=0;y<20;y++) for (let z=0;z<48;z++) {
    const c = [x,y,z];
    assert.equal(occupied.has(key(c)),targets.every(({target,pixel})=>target.has(pixel(c))), 'Hull at '+c);
  }
  for (const c of doc.cells) {
    const distance=targets.map(t=>t.depth(c)-t.near[t.pixel(c)]);
    const best=distance.indexOf(Math.min(...distance));
    assert.equal(c[3],targets[best].slot(c),'Colour mismatch at '+c);
  }
  const volume = doc.refs.some(r=>r.custom) ? null : score(new Set(truth.map(key)),occupied);
  assert.deepEqual(doc.metrics, {masks,volume});
  const active = masks.filter(m=>m.enabled);
  const total = prop => active.reduce((sum,m)=>sum+m[prop],0);
  const hit=total('hit'), missing=total('missing'), excess=total('excess');
  return {voxels:occupied.size, verifiedSlotCount:doc.cells.length, cellsSha256:digest(doc.cells), masks, missing, excess,
          maskIoU:hit/(hit+missing+excess), volume};
}

function checkCleanReferences(doc, truth) {
  for (const [i,{width,height,pixel,depth}] of views.entries()) {
    const source = Array(width*height).fill(0);
    for (const c of [...truth].sort((a,b)=>depth(b)-depth(a))) source[pixel(c)] = c[3];
    assert.deepEqual(doc.refs[i].slots,source);
    assert.deepEqual([doc.refs[i].x,doc.refs[i].y,doc.refs[i].enabled],[0,0,true]);
  }
}

async function exercise(browser, portable, truth) {
  const context = await browser.newContext({offline:portable,serviceWorkers:'block',viewport:desktop});
  const page = await context.newPage(), requests=[], issues=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>issues.push(e.message));
  let offline = portable;
  await context.route(/^https?:/,route=>{
    const url=route.request().url(), file=url.slice(site.length)||'index.html';
    if (offline || !url.startsWith(site) || !/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)) {
      issues.push('Unexpected request '+url);
      return route.abort();
    }
    requests.push(file);
    return route.fulfill({path:path.join(dist,file)});
  });
  const role = (kind,name) => page.getByRole(kind,{name,exact:true});
  const button = name => role('button',name);
  const ready = () => page.locator('main[aria-busy="false"]').waitFor();
  const click = async name => { await button(name).click(); await ready(); };
  const offset = async (axis,value) => {
    const field=role('textbox','Offset '+axis);
    await field.fill(String(value));
    await field.press('Enter');
    await ready();
  };
  // Chromium can drop a burst of >10 downloads in a second. Pace this test's
  // repeated exports without relying on a sleep for reconstruction readiness.
  const recent=[];
  const download = async action => {
    if (recent.length>=8) {
      const pause=recent.shift()+1150-Date.now();
      if (pause>0) await new Promise(resolve=>setTimeout(resolve,pause));
    }
    const [file] = await Promise.all([page.waitForEvent('download'),action.click()]);
    recent.push(Date.now());
    return fs.readFile(await file.path());
  };
  const exportButton = page.getByRole('button',{name:/^Export/});
  const snapshot = async () => {
    await ready();
    const bytes = await download(exportButton);
    const doc = JSON.parse(bytes), result=inspect(doc,truth);
    assert.equal(await page.getByTestId('count').textContent(),result.voxels.toLocaleString('en-US')+' voxels');
    const rows=await role('table','Silhouette scores').locator('tbody tr').evaluateAll(rows=>
      rows.map(row=>[...row.cells].slice(2).map(c=>Number(c.textContent))));
    assert.deepEqual(rows,result.masks.map(m=>[m.missing,m.excess]));
    return {doc,result,hash:sha(bytes)};
  };
  const capture = async name => {
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflows');
    if (!portable) await page.screenshot({path:path.join(evidence,name+'.png'),fullPage:true,animations:'disabled'});
  };
  try {
    await page.goto(portable ? pathToFileURL(path.join(dist,'Kestrel.html')).href : site);
    await ready();
    offline = true;
    await context.setOffline(true);
    assert.equal(await page.evaluate(()=>navigator.onLine),false);
    assert.equal(page.workers().length,1);
    assert.equal(requests.length,portable?0:5);
    if (!portable) {
      for (const part of ['index.html','assets/index-','assets/worker-','assets/carve_bg-'])
        assert(requests.some(name=>name.startsWith(part)));
    }
    const clean = await snapshot();
    checkCleanReferences(clean.doc,truth);
    assert.equal(clean.result.maskIoU,1);
    assert.equal(clean.result.volume.missing,0);
    assert(clean.result.volume.excess>0);
    assert(await button('Undo').isDisabled());
    await capture('desktop');
    await page.setViewportSize(mobile);
    await capture('mobile');
    await page.setViewportSize(desktop);

    await click('Try shifted side');
    await page.getByText(/Align the shifted side/).waitFor();
    const shifted = await snapshot();
    assert(shifted.result.missing>0 && shifted.result.volume.missing>0);
    assert.equal(shifted.doc.refs[1].shifted,true);
    await capture('shifted');
    await click('Exclude Side');
    const excluded = await snapshot();
    assert.equal(excluded.doc.refs[1].enabled,false);
    assert.equal(excluded.result.maskIoU,1);
    assert(await button('Exclude Top').isDisabled());
    assert(await button('Exclude Front').isDisabled());
    await click('Undo');
    assert.equal((await snapshot()).hash,shifted.hash);
    await offset('Y',3);
    const aligned = await snapshot();
    assert.equal(aligned.doc.refs[1].y,3);
    assert.deepEqual(aligned.result,clean.result);
    await click('Undo');
    assert.equal((await snapshot()).hash,shifted.hash);
    await click('Redo');
    assert.equal((await snapshot()).hash,aligned.hash);
    await click('Restore clean example');
    assert.equal((await snapshot()).hash,clean.hash);

    await offset('X',32);
    await page.getByRole('alert').filter({hasText:'No shared voxels'}).waitFor();
    assert(await exportButton.isDisabled());
    for (const tool of ['Paint','Add','Erase']) assert(await button(tool).isDisabled());
    assert.equal(await page.getByTestId('count').textContent(),clean.result.voxels.toLocaleString('en-US')+' voxels');
    await click('Undo');
    assert.equal((await snapshot()).hash,clean.hash);

    const front = await download(button('Download Front example PNG'));
    assert(front.equals(await fs.readFile(fixture('front.png'))));
    for (const [i,name] of ['front.png','left.png'].entries()) {
      await click('Import PNG');
      const dialog = role('dialog','Import reference');
      await dialog.getByRole('combobox').selectOption(String(i));
      const file = dialog.locator('input[type=file]');
      if (i===1) {
        await file.setInputFiles(fixture('front.png'));
        await dialog.getByRole('alert').filter({hasText:/20 × 48/}).waitFor();
      }
      await file.setInputFiles(fixture(name));
      await dialog.waitFor({state:'hidden'});
      const imported = await snapshot();
      assert.equal(imported.doc.refs[i].filename,name);
      assert.equal(imported.result.volume,null);
      assert.equal(imported.result.cellsSha256,clean.result.cellsSha256);
      assert.deepEqual(imported.doc.refs[i].slots,clean.doc.refs[i].slots);
    }
    await click('Reset example');
    assert.equal((await snapshot()).hash,clean.hash);

    await click('Edit mask');
    const canvas = page.getByLabel('Mask pixels');
    const {slots,width,height} = clean.doc.refs[0];
    const p = slots.findIndex((slot,k)=>slot && k>=width*height/2);
    assert(p>=0);
    const x=p%width, y=Math.floor(p/width);
    const alpha = () => canvas.evaluate((el,[x,y])=>el.getContext('2d').getImageData(x,y,1,1).data[3],[x,y]);
    await click('Clear pixel');
    assert.equal(await alpha(),255);
    const box=await canvas.boundingBox();
    await canvas.click({position:{x:(x+.5)*box.width/width,y:(y+.5)*box.height/height}});
    assert.equal(await alpha(),0);
    await click('Undo stroke');
    assert.equal(await alpha(),255);
    await click('Redo stroke');
    assert.equal(await alpha(),0);
    await click('Apply mask');
    const edited=await snapshot();
    const expected=slots.slice(); expected[p]=0;
    assert.deepEqual(edited.doc.refs[0].slots,expected);
    assert(edited.result.voxels<clean.result.voxels);
    await click('Undo');
    assert.equal((await snapshot()).hash,clean.hash);
    await click('Redo');
    assert.equal((await snapshot()).hash,edited.hash);
    const notices=await download(button('Notices'));
    assert(notices.equals(await fs.readFile(path.join(dist,'NOTICES.txt'))));
    assert.deepEqual(issues,[]);
    return {requests,checks:{clean:clean.result,cleanDownloadSha256:clean.hash,
      shifted:shifted.result,excluded:excluded.result,alignedCellsSha256:aligned.result.cellsSha256,
      guard:{offsetX:32,previousCountPreserved:true,editingAndExportBlocked:true},
      imports:['front.png','left.png'],oversizeRejected:true,importedVolumeHidden:true,
      clearedFrontPixel:[x,y],edited:edited.result,strokeHistory:true,documentHistory:true,notices:true}};
  } catch (error) {
    console.error({portable,requests,issues,ui:await page.locator('body').innerText()});
    throw error;
  } finally { await context.close(); }
}

(async()=>{
  const truth=JSON.parse(await fs.readFile(fixture('truth.json')));
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const hosted=await exercise(browser,false,truth);
    const portable=await exercise(browser,true,truth);
    assert.deepEqual(portable.checks,hosted.checks);
    const html=await fs.readFile(path.join(dist,'Kestrel.html'));
    const report={timestamp:new Date().toISOString(),chromium:browser.version(),desktop,mobile,
      nestedPath:new URL(site).pathname,requests:hosted.requests,networkAfterLoad:0,
      portable:{offlineFromStart:true,requests:portable.requests,bytes:html.length,sha256:sha(html)},
      identicalResults:true,truthVoxels:truth.length,...hosted.checks};
    await fs.writeFile(path.join(evidence,'browser.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
