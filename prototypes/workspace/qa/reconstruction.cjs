// Exercise the actual worker and project handoff using only two generated sheets.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';

async function check(browser,offline){
  const page=await browser.newPage({offline,viewport:{width:1440,height:900},hasTouch:true,acceptDownloads:true});
  const errors=[];
  await page.addInitScript(()=>{window.showOpenFilePicker=undefined;});
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const dialog=page.getByRole('dialog',{name:'Reconstruct voxels'});
  const field=name=>dialog.getByLabel(name,{exact:true});
  const result=dialog.locator('.rc-stat');
  const hull=dialog.getByRole('button',{name:/^Visual hull/});
  const inflate=dialog.getByRole('button',{name:/^Inflate /});
  const close=()=>dialog.getByRole('button',{name:'Close',exact:true}).click();
  const ready=()=>result.waitFor();
  const cmd=async text=>{
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(text);
    await input.press('Enter');
  };
  const download=async action=>{
    const [d]=await Promise.all([page.waitForEvent('download'),button(action).click()]);
    return {name:d.suggestedFilename(),mimeType:'application/json',buffer:await fs.readFile(await d.path())};
  };
  const snapshot=async()=>JSON.parse((await download('Export JSON')).buffer);
  async function upload(name,rects){
    const data=await page.evaluate(list=>{
      const canvas=document.createElement('canvas');
      canvas.width=64;canvas.height=24;
      const ctx=canvas.getContext('2d');
      for(const [x,w,h,rgb] of list){
        ctx.fillStyle=rgb;ctx.fillRect(x,4,w,h);
      }
      return canvas.toDataURL().split(',')[1];
    },rects);
    await page.getByLabel('Open sprite sheets',{exact:true}).setInputFiles({name,mimeType:'image/png',buffer:Buffer.from(data,'base64')});
  }

  await page.goto(offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site);
  await enableButtons(page);
  const initial=await snapshot();
  await button('File').click();
  await page.getByRole('menuitem',{name:/^Sprite Processor/}).click();
  await upload('pair.png',[[4,12,16,'#cd4700'],[36,8,16,'#3399ff']]);
  await button('Select frame 2').waitFor();
  await button('Reconstruct voxels').click();
  await ready();
  assert.equal(await inflate.getAttribute('aria-pressed'),'true');
  assert(await hull.isDisabled());
  await field('View 2 direction').selectOption('W');
  await ready();
  assert.match(await hull.innerText(),/1,536 voxels · 100.0%/);
  assert.equal(await hull.getAttribute('aria-pressed'),'true');
  assert.equal(await dialog.locator('.rc-masks canvas').count(),2);
  const limit=field('Grid limit');
  await limit.fill('');await limit.pressSequentially('128');await limit.blur();await ready();
  assert.equal(await field('Inflate depth').inputValue(),'16');
  await button('Preview front').click();
  await button('Preview zoom in').click();
  assert.equal(await button('Fit preview').innerText(),'125%');
  const canvas=field('Voxel candidate');
  const box=await canvas.boundingBox();
  await page.mouse.move(box.x+20,box.y+20);await page.mouse.down();
  await page.mouse.move(box.x+60,box.y+60,{steps:4});await page.mouse.up();
  assert.equal(await button('Preview orbit').getAttribute('aria-pressed'),'true');
  assert(await canvas.evaluate(c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(Boolean)));
  await inflate.click();
  await field('Inflate from view 2').check();await ready();
  assert.match(await result.innerText(),/8 × 16 × 16/);
  const recipe=await download('Save setup');
  assert.equal(JSON.parse(recipe.buffer).method,'inflate');
  await hull.click();
  await field('View 2 Y shift').fill('128');
  await dialog.getByText(/do not overlap/).waitFor();
  assert(await button('Create project').isDisabled());
  await field('Open reconstruction setup').setInputFiles(recipe);
  await ready();
  assert.equal(await field('View 2 Y shift').inputValue(),'0');
  assert.equal(await inflate.getAttribute('aria-pressed'),'true');
  assert(await field('Inflate from view 2').isChecked());
  await hull.click();
  const project=await download('Download project');
  const doc=JSON.parse(project.buffer);
  assert.equal(doc.base.length,1536);
  assert.deepEqual(doc.size,[20,16,24]);
  assert.equal(doc.palette.length,3);
  assert.equal(doc.example,null);
  await close();
  assert.deepEqual(await snapshot(),initial);

  await cmd('sheet reconstruct inflate');
  await ready();
  assert.equal(await inflate.getAttribute('aria-pressed'),'true');
  await close();
  await upload('side.png',[[4,8,16,'#3399ff']]);
  await page.locator('.sp-reel button').first().waitFor();
  await button('File').click();
  await page.getByRole('menuitem',{name:/^Reconstruct voxels/}).click();
  await ready();
  await field('Source sheet').selectOption({label:'pair.png'});
  await field('Additional frame').selectOption('0');
  await button('Add view').click();
  await field('View 1 direction').selectOption('W');
  await field('View 2 direction').selectOption('S');
  await ready();
  assert.match(await hull.innerText(),/1,536 voxels/);
  await button('Remove view 2').click();await ready();
  assert(await hull.isDisabled());
  await field('Open reconstruction setup').setInputFiles(recipe);
  await field('View 2 direction').waitFor();
  await ready();await hull.click();
  await page.setViewportSize({width:390,height:812});
  await page.locator('.workbench.compact').waitFor();
  await button('Preview right').tap();
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.equal(await field('Grid limit').inputValue(),'128');
  await page.setViewportSize({width:1440,height:900});
  await page.locator('.workbench:not(.compact)').waitFor();
  await button('Create project').click();
  const count=n=>page.getByTestId('count').filter({hasText:n.toLocaleString('en-US')+' voxels'}).waitFor();
  await count(1536);
  await page.locator('canvas.space').waitFor();
  assert.equal(await page.locator('.project b').count(),1);
  const opened=await snapshot();
  assert.deepEqual(opened.cells,doc.base);
  await cmd('voxel add 0 0 0');await count(1537);
  await button('Undo').click();await count(1536);
  assert.deepEqual(await snapshot(),opened);
  await tab('Sprite Processor').click();
  await button('Reconstruct voxels').click();await ready();
  await button('Create project').click();
  await page.getByRole('dialog',{name:'Save changes?'}).waitFor();
  await button('Cancel').click();
  await ready();await close();
  assert.deepEqual(await snapshot(),opened);
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),(async()=>{
    await button('File').click();
    await page.getByRole('menuitem',{name:/^Open…/}).click();
  })()]);
  await chooser.setFiles(project);
  await button('Discard').click();await count(1536);
  assert.equal(await page.locator('.project b').count(),0);
  assert.deepEqual((await snapshot()).cells,opened.cells);
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const offline of [true,false])await check(browser,offline);
    console.log('Voxel candidates, camera, setup, multi-sheet registration and project edits passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
