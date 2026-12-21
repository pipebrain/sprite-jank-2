// Use real file uploads/downloads for both distributions. Native picker
// cancellation and writable streams are tested separately with test handles.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';
const standalone=pathToFileURL(path.join(dist,'Workspace.html')).href;
const viewport={width:1440,height:900};

async function exercise(browser,offline){
  const context=await browser.newContext({offline,viewport,acceptDownloads:true});
  const errors=[];
  await context.addInitScript(()=>{
    window.showSaveFilePicker=undefined;
    window.showOpenFilePicker=undefined;
  });
  await context.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  let page;
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=()=>page.getByRole('dialog');
  const menu=async(bar,...items)=>{
    await button(bar).click();
    for(const name of items)await page.getByRole('menuitem',{name}).click();
  };
  const file=(...items)=>menu('File',...items);
  const count=async n=>{
    await page.locator('.workbench[aria-busy=false]').waitFor();
    await page.getByTestId('count').filter({hasText:new RegExp('^'+n.toLocaleString('en-US')+' voxel')}).waitFor();
  };
  const dirty=async value=>assert.equal(await page.locator('.project b').count(),value?1:0);
  const open=async payload=>{
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),file(/^Open…/)]);
    await chooser.setFiles(payload);
    await page.locator('.workbench[aria-busy=false]').waitFor();
  };
  const download=async action=>{
    const [receipt]=await Promise.all([page.waitForEvent('download'),action()]);
    return {name:receipt.suggestedFilename(),mimeType:'application/json',buffer:await fs.readFile(await receipt.path())};
  };
  async function start(){
    page=await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await page.goto(offline?standalone:site);
    await count(4096);
    assert.equal(await page.locator('.project span').innerText(),'SJ2 Cube');
  }
  async function clickCanvas(){
    await page.locator('canvas.space').click();
  }
  try{
    await start();
    await file(/^New…/);
    assert.equal(await button('Empty').getAttribute('aria-pressed'),'true');
    assert.match(await button('Empty').innerText(),/128 × 128 × 128/);
    await button('Custom').click();
    for(const axis of 'XYZ')assert.equal(await dialog().getByLabel('Size '+axis).inputValue(),'128');
    assert(await button('Create').isEnabled());
    await dialog().getByLabel('Size X').fill('129');
    assert(await button('Create').isDisabled());
    await button('Empty').click();
    await button('Create').click();
    await count(0);
    assert.equal(await page.locator('[data-view=viewport]').getAttribute('data-cursor'),'64,64,64');
    await dirty(false);
    await clickCanvas();
    await count(1);
    await dirty(true);
    await menu('Edit',/^Undo/);
    await count(0);await dirty(false);
    await menu('Edit',/^Redo/);
    await count(1);
    // Reproduce the original failure by erasing the very last cell by hand.
    await button('Erase').click();await clickCanvas();await count(0);
    await button('Add').click();await clickCanvas();await count(1);
    await file('Examples','Kestrel');
    await button('Cancel').click();
    await count(1);await dirty(true);

    await file(/^Save Ctrl/);
    await dialog().getByLabel('Project name').fill('My cube');
    const project=await download(()=>button('Save').click());
    assert.equal(project.name,'My cube.spritejank.json');
    const raw=JSON.parse(project.buffer);
    assert.equal(raw.version,2);
    assert.deepEqual(raw.size,[128,128,128]);
    assert.equal(raw.edits.length,1);
    assert.equal(raw.edits[0][2],64);
    assert.equal(raw.edits[0][3],8);
    await dirty(false);
    await page.close();
    await start();
    await open(project);
    await count(1);
    await dirty(false);
    await clickCanvas();
    await count(2);
    await open({...project,buffer:Buffer.from('not json')});
    await page.getByText(/not valid JSON/).waitFor();
    await button('OK').click();
    await count(2);await dirty(true);

    await menu('Edit','Clear Scene');
    await button('Cancel').click();await count(2);
    await menu('Edit','Clear Scene');
    await button('Clear').click();await count(0);
    await menu('Edit',/^Undo/);await count(2);
    await menu('Edit',/^Redo/);await count(0);
    await clickCanvas();await count(1);

    // A sprite-sized guide fits at native resolution without a growth prompt.
    // A single opaque pixel in one view must not trigger reconstruction.
    const png=await page.evaluate(()=>{
      const c=document.createElement('canvas');c.width=36;c.height=87;
      c.getContext('2d').fillRect(0,0,1,1);
      return c.toDataURL().split(',')[1];
    });
    await file('Import Reference Image');
    await dialog().locator('input[type=file]').setInputFiles({name:'pixel.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await dialog().waitFor({state:'hidden'});
    await count(1);
    await file(/^Save As/);
    await dialog().getByLabel('Project name').fill('With guide');
    const guided=await download(()=>button('Save').click());
    const guide=JSON.parse(guided.buffer).refs[0];
    assert.deepEqual([guide.filename,guide.width,guide.height],['pixel.png',36,87]);
    await dirty(false);
    await file('Examples','Kestrel');
    await count(8321);
    await menu('Edit','Clear Scene');
    await button('Clear').click();await count(0);
    await clickCanvas();await count(1);
    await menu('Edit',/^Undo/);await count(0);
    await menu('Edit',/^Undo/);await count(8321);await dirty(false);
    await menu('Help','Tutorials','Reference Alignment');
    await page.getByRole('tab',{name:'Reconstruction',exact:true,selected:true}).waitFor();
    await page.getByText(/Align the shifted side/).waitFor();
    await page.getByLabel('Offset Y').fill('3');
    await page.getByLabel('Offset Y').press('Enter');
    await count(8321);await dirty(true);
    await file('Open Recent');
    await dialog().getByRole('button',{name:/^With guide/}).click();
    await button('Discard').click();await count(1);await dirty(false);
    await page.getByText('pixel.png',{exact:true}).waitFor();
    const snapshot=await download(()=>file('Export JSON'));
    assert.equal(snapshot.name,'With guide.json');
    const exported=JSON.parse(snapshot.buffer);
    assert.deepEqual(exported.size,raw.size);
    assert.equal(exported.cells.length,1);
    assert.deepEqual(exported.refs,JSON.parse(guided.buffer).refs);
    await open(snapshot);
    await count(1);await dirty(true);
    await clickCanvas();await count(2);

    // Simulate an unexpected close after the recovery transaction commits.
    // Poll the resolved IndexedDB result. A Promise alone is truthy to waitForFunction.
    const recoverySaved=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('spritejank.voxel.projects');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result;
        // This session has used the same name more than once. Wait for
        // the two-voxel revision itself, not an older entry being retired.
        const tx=db.transaction(['entries','documents']);
        let saved=false;
        const all=tx.objectStore('entries').getAll();
        all.onsuccess=()=>{
          const entry=all.result.find(e=>e.recovery&&e.name==='With guide');
          if(!entry)return;
          const read=tx.objectStore('documents').get(entry.id);
          read.onsuccess=()=>{saved=JSON.parse(read.result).edits.length===2;};
        };
        tx.oncomplete=()=>{db.close();resolve(saved);};
        tx.onabort=()=>{db.close();reject(tx.error);};
      };
    }));
    const deadline=Date.now()+6000;
    while(!await recoverySaved()){
      assert(Date.now()<deadline,'Expected a two-voxel recovery before closing the page');
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    await page.close();
    await start();
    await button('Recover With guide').click();
    await count(2);await dirty(true);
    await file('Examples','SJ2 Cube');
    await button('Save').click();
    await dialog().getByLabel('Project name').fill('Recovered');
    const recovered=await download(()=>button('Save').click());
    assert.equal(JSON.parse(recovered.buffer).edits.length,2);
    await count(4096);await dirty(false);
    await file('Open Recent');
    await dialog().getByRole('button',{name:/^Recovered/}).click();
    await count(2);await dirty(false);
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}

async function picker(browser){
  const page=await browser.newPage({offline:true,viewport});
  page.setDefaultTimeout(5000);
  await page.addInitScript(()=>{
    window.attempts=0;window.writes=[];
    window.showSaveFilePicker=async()=>{
      if(!window.attempts++)throw new DOMException('Cancelled','AbortError');
      return {name:'native.spritejank.json',async createWritable(){
        return {async write(text){window.writes.push(JSON.parse(text));},async close(){}};
      }};
    };
  });
  await page.goto(standalone);
  await page.locator('canvas.space').click();
  await page.keyboard.press('Control+s');
  const save=page.getByRole('dialog').getByRole('button',{name:'Save',exact:true});
  await save.click();
  await save.waitFor();
  assert.equal(await page.locator('.project b').count(),1);
  await save.click();
  await page.locator('.project b').waitFor({state:'hidden'});
  await page.locator('canvas.space').click();
  await page.keyboard.press('Control+s');
  await page.locator('.project b').waitFor({state:'hidden'});
  assert.deepEqual(await page.evaluate(()=>[attempts,...writes.map(w=>w.edits.length)]),[2,1,2]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    await exercise(browser,true);
    await exercise(browser,false);
    await picker(browser);
    console.log('Blank editing, file round trips, tutorials, recent projects and recovery passed in Chromium '+browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
