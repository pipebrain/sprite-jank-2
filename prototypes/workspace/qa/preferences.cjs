// Check editor-wide preferences separately from per-workspace Command Line placement.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;
const standard=['voxels','tool','ghost','storage'];
const optional=['Engine status','Model dimensions','Edited voxel count','Active colour','3D cursor coordinates','FPS'];

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}}),errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',e=>errors.push(e.message));
  const desk=page.locator('.workbench'),dialog=page.getByRole('dialog',{name:'Settings'});
  const ready=()=>page.locator('.workbench[aria-busy=false]').waitFor();
  const click=(name,scope=dialog)=>scope.getByRole('button',{name,exact:true}).click();
  const box=name=>dialog.getByRole('checkbox',{name,exact:true});
  const field=name=>dialog.getByLabel(name,{exact:true});
  const mode=()=>desk.getAttribute('data-line-mode');
  const tab=name=>page.getByRole('tab',{name,exact:true}).click();
  const status=()=>page.locator('.status [data-field]').evaluateAll(nodes=>nodes.map(n=>n.dataset.field));
  async function open(menu='Edit'){
    await click(menu,page);
    await page.getByRole('menuitem',{name:/^Settings/}).click();
    await field('Interface density').waitFor();
  }
  async function sizes(){
    return page.evaluate(()=>['.appbar','.dv-tabs-and-actions-container','.status','.view-tools .icon svg']
      .map(selector=>document.querySelector(selector).getBoundingClientRect().height));
  }
  async function change(){
    await field('Interface density').selectOption('compact');
    await click('Status Bar');
    assert.equal(await dialog.getByRole('checkbox').count(),10);
    for(const name of optional)await box(name).check();
    await click('Viewport');
    await field('Gizmo size').selectOption('L');
    await field('Gizmo style').selectOption('cube');
    await field('Gizmo corner').selectOption('bottom-left');
    await field('Gizmo opacity').press('Home');
    await click('Commands');
    await field('Anchored').check();
  }
  await page.goto((url)+'#kestrel');
  await ready();
  const comfortable=await sizes();
  assert.deepEqual(await status(),standard);
  assert.equal(await mode(),'quick');
  await open();
  assert.equal(await field('Interface density').inputValue(),'comfortable');
  await change();
  await click('Cancel');
  assert.deepEqual(await sizes(),comfortable);
  assert.deepEqual(await status(),standard);
  assert.equal(await mode(),'quick');
  await open();
  await change();
  await click('Apply');
  assert.deepEqual(await sizes(),[32,24,20,14]);
  assert.deepEqual(await status(),['engine','dimensions','voxels','edits','tool','colour','ghost','cursor','fps','storage']);
  await page.locator('.status [data-field=fps]').getByText(/^[1-9]\d* FPS$/).waitFor();
  assert.equal(await mode(),'anchored');
  await page.locator('.line-slot').getByRole('combobox',{name:'Command input'}).waitFor();
  await tab('Layout');
  assert.equal(await mode(),'quick');
  assert.deepEqual(await sizes(),[32,24,20,14]);
  await open();
  await click('Commands');
  await field('Docked').check();
  await click('Apply');
  await page.locator('[data-tab=console]').waitFor();
  await page.reload();
  await ready();
  assert.equal(await mode(),'docked');
  await tab('Reconstruction');
  assert.equal(await mode(),'anchored');
  await open();
  await click('Viewport');
  assert.equal(await field('Gizmo style').inputValue(),'cube');
  assert.equal(await field('Gizmo corner').inputValue(),'bottom-left');
  assert.equal(await field('Gizmo size').inputValue(),'L');
  assert.equal(await field('Gizmo opacity').inputValue(),'10');
  await click('Restore defaults');
  assert.equal(await field('Gizmo style').inputValue(),'hybrid');
  assert.equal(await field('Gizmo opacity').inputValue(),'85');
  await click('Status Bar');
  await click('Restore defaults');
  await click('Interface');
  await click('Restore defaults');
  await click('Apply');
  assert.deepEqual(await status(),standard);
  assert.deepEqual(await sizes(),comfortable);
  assert.equal(await mode(),'anchored');

  // Small screens must still expose the same settings, independent of density.
  await page.setViewportSize({width:320,height:568});
  await open('Menu');
  await field('Interface density').selectOption('compact');
  for(const label of ['Interface','Status Bar','Viewport','Commands','Controls','Storage']){
    await click(label);
    assert.ok(await dialog.evaluate(el=>[el,...el.querySelectorAll('.settings-content,nav')]
      .every(node=>node.scrollWidth<=node.clientWidth)),label);
  }
  await click('Status Bar');
  await box('Storage state').uncheck();
  await click('Apply');
  assert.ok(await desk.evaluate(el=>el.classList.contains('compact')&&el.dataset.density==='compact'));
  assert.deepEqual(await status(),standard.slice(0,-1));
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Quota','QuotaExceededError');};});
  await open('Menu');
  await box('Export button').check();
  await click('Apply');
  await page.locator('.status .storage-state.warning').waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Density, status fields, viewport defaults and Command Line placement passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
