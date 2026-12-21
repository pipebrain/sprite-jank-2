// Exercise the default menus without the optional header controls.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {showPanel}=require('./ui.cjs');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;
const key='spritejank.kestrel.workspaces.v2';
const errors=[];
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const menuItem=(page,name)=>page.getByRole('menuitem',{name,exact:true});
const check=(page,name)=>page.getByRole('menuitemcheckbox',{name,exact:true});
const tab=(page,name)=>page.getByRole('tab',{name,exact:true});
const ready=page=>page.locator('.workbench[aria-busy=false]').waitFor();
async function start(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto((url)+'#kestrel');
  await ready(page);
  return page;
}
async function interfaceState(browser){
  const page=await start(browser),click=name=>button(page,name).click();
  const view=async name=>{await click('View');await menuItem(page,name).click();};
  const fields=['Status bar','Export button','Search button','Undo and redo buttons'];
  const buttons=page.locator('.appbar .primary,.appbar .icon,.appbar .search-launch');
  const dialog=page.getByRole('dialog',{name:'Settings'});
  const height=()=>page.locator('.desktop').evaluate(el=>el.offsetHeight);
  const original=await height();
  assert.equal(await buttons.count(),0);
  await page.locator('.status .storage-state').click();
  await dialog.getByText('Model snapshots',{exact:true}).waitFor();
  await click('Cancel');
  await view(/^Search commands/);
  await page.getByRole('region',{name:'Command List'}).waitFor();
  await click('Close Command List');
  await view('Customize status bar…');
  await dialog.getByRole('checkbox',{name:'Edited voxel count'}).check();
  await click('Apply');
  await click('File');
  const [file]=await Promise.all([page.waitForEvent('download'),menuItem(page,'Export JSON').click()]);
  assert.match(file.suggestedFilename(),/\.json$/i);
  await click('Use Signal red');
  await page.locator('canvas.space').click();
  for(const [action,label] of [[/^Undo/,'0 edited'],[/^Redo/,'1 edited']]){
    await click('Edit');
    await menuItem(page,action).click();
    await page.locator('.status .edits').getByText(label,{exact:true}).waitFor();
  }
  await view('Maximize active window');
  await button(page,'Restore 3D Viewport').waitFor();
  await view('Restore active window');
  await button(page,'Maximize 3D Viewport').waitFor();
  if(await page.evaluate(()=>document.fullscreenEnabled)){
    await view('Fullscreen');
    await page.waitForFunction(()=>!!document.fullscreenElement);
    await view('Exit fullscreen');
    await page.waitForFunction(()=>!document.fullscreenElement);
  }
  for(const name of fields){
    await click('View');
    const toggle=check(page,name);
    assert.equal(await toggle.isChecked(),name==='Status bar');
    await toggle.click();
  }
  assert.equal(await buttons.count(),4);
  assert.equal(await page.locator('.status').count(),0);
  assert.equal(await height(),original+28);
  await tab(page,'Layout').click();
  await page.reload();
  await ready(page);
  assert.equal(await buttons.count(),4);
  assert.equal(await page.locator('.status').count(),0);
  await tab(page,'Reconstruction').click({button:'right'});
  assert(await page.getByRole('menu').isHidden());
  assert.equal(await tab(page,'Layout').getAttribute('aria-selected'),'true');
  await click('Edit');
  await menuItem(page,/^Settings/).click();
  for(const name of fields)
    assert.equal(await dialog.getByRole('checkbox',{name,exact:true}).isChecked(),name!=='Status bar');
  await dialog.getByRole('checkbox',{name:'Right-click menus'}).check();
  await click('Apply');
  await view('Restore interface defaults');
  assert.equal(await buttons.count(),0);
  assert.equal(await height(),original);
  await tab(page,'Reconstruction').click({button:'right'});
  await menuItem(page,'Rename workspace').waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await ready(page);
  assert.equal(await buttons.count(),0);
  assert.equal(await page.locator('.status').count(),1);
  assert.equal(await tab(page,'Reconstruction').getAttribute('aria-selected'),'true');
  // A quota error must remain visible with no status bar.
  await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Quota','QuotaExceededError');};});
  await click('View');
  await check(page,'Status bar').click();
  await page.getByRole('alert').getByText(/storage unavailable/).waitFor();
  await page.close();
}

async function compactCommands(browser){
  const page=await start(browser);
  for(const size of [{width:390,height:844},{width:568,height:320}]){
    await page.setViewportSize(size);
    await page.locator('.compact').waitFor();
    await showPanel(page,'Alignment');
    await showPanel(page,'Command Line');
    assert.equal(await button(page,'Windows').getAttribute('aria-pressed'),'true');
    const field=page.getByLabel('Command input');
    await field.fill('view front');
    await field.press('Enter');
    assert.equal(await page.getByLabel('Camera angle').inputValue(),'Front');
    await showPanel(page,'Ghost Voxel');
    const canvas=page.locator('canvas.space');
    await canvas.hover();
    await page.waitForFunction(()=>!!document.querySelector('[data-view]')?.dataset.ghost);
    assert.match(await page.locator('.target-info output').innerText(),/\d/);
    await showPanel(page,'3D Cursor');
    await page.getByLabel('Cursor X').fill('9');
    await page.getByLabel('Cursor X').press('Enter');
    assert.match(await page.locator('[data-view]').getAttribute('data-cursor'),/^9,/);
    await button(page,'Model').click();
    assert.equal(await page.getByLabel('Camera angle').inputValue(),'Front');
    await page.getByLabel('Camera angle').selectOption('Orbit');
  }
  await page.close();
}

async function migratedWindows(browser){
  const page=await start(browser);
  const panel=id=>page.locator('[data-tab="'+id+'"]');
  const group=id=>page.locator('.dv-groupview').filter({has:panel(id)});
  const bounds=()=>group('viewport').boundingBox();
  // Use a real saved tree with compound editors and an existing colour window.
  for(const name of ['Tool Settings','Silhouettes','3D Occupancy'])
    await button(page,'Close '+name).click();
  await page.getByLabel('Camera angle').selectOption('Side');
  await showPanel(page,'Command Line');
  // Compare two restores of the same saved grid. Dockview rounds fractional
  // sash positions on every restore, including those with no migration.
  await page.waitForFunction(key=>{
    const data=JSON.parse(localStorage.getItem(key));
    return data?.items.find(item=>item.id===data.active)?.tree?.panels.console;
  },key);
  const source=await page.evaluate(key=>localStorage.getItem(key),key);
  await page.reload();
  await ready(page);
  await panel('console').waitFor();
  const before=await bounds();
  await page.addInitScript(({key,source})=>{
    if(sessionStorage.getItem('converted'))return;
    const data=JSON.parse(source);
    const item=data.items.find(item=>item.id===data.active);
    delete item.windowVersion;
    item.tree.panels.properties.title='Properties';
    item.tree.panels.palette.title='Palette';
    localStorage.setItem(key,JSON.stringify(data));
    sessionStorage.setItem('converted','yes');
  },{key,source});
  await page.reload();
  await ready(page);
  await panel('console').waitFor();
  assert.deepEqual(await bounds(),before);
  assert.equal(await page.getByLabel('Camera angle').inputValue(),'Side');
  const windows={tools:['settings','cursor','ghost'],properties:['silhouettes','occupancy'],console:['commandList','commandHistory','macros']};
  for(const [id,children] of Object.entries(windows)){
    for(const child of children)assert.equal(await group(id).locator('[data-tab="'+child+'"]').count(),1,child);
  }
  assert.equal(await panel('palette').count(),1);
  assert.equal(await group('tools').locator('[data-tab=palette]').count(),0);
  assert.equal(await page.locator('[data-tab]').count(),15);
  for(const title of ['3D Cursor','Ghost Voxel','Tool Settings','Command List','Command History','Macros','3D Occupancy','Silhouettes']){
    await showPanel(page,title);
    await button(page,'Close '+title).click();
  }
  await page.reload();
  await ready(page);
  assert.equal(await page.locator('[data-tab]').count(),7);
  await button(page,'Add').click();
  assert.equal(await page.getByLabel('Brush size',{exact:true}).count(),0);
  await showPanel(page,'Tool Settings');
  await page.getByLabel('Brush size',{exact:true}).selectOption('5');
  await button(page,'Close Tool Settings').click();
  await showPanel(page,'Tool Settings');
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'5');
  assert.equal(await page.locator('[data-view]').getAttribute('data-tool'),'add');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await interfaceState(browser);
    await migratedWindows(browser);
    await compactCommands(browser);
    assert.deepEqual(errors,[]);
    console.log('Interface defaults, storage, menu actions and split-window migration passed.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
