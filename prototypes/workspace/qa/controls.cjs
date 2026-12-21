// Use the standalone editor and real profile downloads in a fresh browser context.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const dialog=page.getByRole('dialog',{name:'Settings'});
  const button=(name,root=dialog)=>root.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  const profile=dialog.getByLabel('Input profile');
  const input=dialog.getByRole('combobox',{name:'Input',exact:true});
  const record=dialog.getByLabel('Record shortcut');
  const search=dialog.getByLabel('Search settings');
  const option=name=>dialog.getByRole('checkbox',{name,exact:true});
  const open=async(menu='Edit')=>{
    await button(menu,page).click();
    await page.getByRole('menuitem',{name:/^Settings/}).click();
    await option('Status bar').waitFor();
  };
  const download=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),click('Export profile')]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  };
  const upload=data=>dialog.locator('input[type=file]').setInputFiles({
    name:'controls.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))
  });
  await page.goto((url)+'#kestrel');
  await open();
  assert.deepEqual(await dialog.getByRole('navigation',{name:'Settings categories'}).getByRole('button')
    .allTextContents(),['Interface','Status Bar','Viewport','Commands','Controls','Storage']);
  assert.equal(await option('Status bar').isChecked(),true);
  for(const label of ['Export button','Search button','Undo and redo buttons','Right-click menus'])
    assert.equal(await option(label).isChecked(),false);
  await option('Status bar').uncheck();
  await option('Export button').check();
  await search.fill('model snapshots');
  await dialog.getByText('Model snapshots',{exact:true}).waitFor();
  await search.fill('paint');
  await button('Add binding for Paint').waitFor();
  await click('Controls');
  await search.clear();
  const originals=await profile.locator('option').allTextContents();
  await profile.selectOption('Mouse');
  assert.equal((await download()).bindings.find(b=>b.gesture==='Mouse3').command,'pointer.orbit');
  await click('Gamepad');
  await click('Cancel');
  await open();
  assert.equal(await option('Status bar').isChecked(),true);
  assert.equal(await option('Export button').isChecked(),false);
  await click('Controls');
  assert.deepEqual(await profile.locator('option').allTextContents(),originals);
  assert.equal((await download()).bindings.some(b=>b.gesture==='Mouse3'),false);
  await click('Cancel');
  await page.keyboard.press('Control+,');
  await profile.waitFor();
  assert.equal(await profile.inputValue(),'Default');
  assert.equal(await button('Add binding for Brush size').count(),0);
  await click('Add binding for Orbit camera');
  assert.equal(await button('Keyboard').count(),0);
  await click('Touch');
  assert.deepEqual(await input.locator('option').allTextContents(),
    ['One finger','Two fingers']);
  await click('Cancel');

  // A conflict needs confirmation, and replacing one key leaves the others intact.
  await click('Add binding for Erase');
  await record.press('b');
  assert.match(await dialog.getByRole('alert').innerText(),/Paint/);
  await click('Cancel');
  assert.equal(await profile.inputValue(),'Default');
  await click('Add binding for Erase');
  await record.press('b');
  await click('Replace binding');
  assert.equal(await profile.inputValue(),'Default custom');
  await click('Rename profile');
  await dialog.getByLabel('Profile name').fill('Voxel keys');
  await click('Rename');
  await click('Add binding for Add');
  await record.press('Control+Shift+x');
  await click('Assign');
  await click('Add binding for Add');
  await click('Gamepad');
  await input.selectOption('Axis0+');
  await button('Replace binding').waitFor();
  await input.selectOption('Pad16');
  await click('Assign');
  await click('Add binding for Eyedropper');
  await click('Mouse');
  await input.selectOption('Mouse3');
  await click('Assign');
  await click('Touch');
  const saved=await download();
  assert.equal(saved.devices.touch,false);
  const map=Object.fromEntries(saved.bindings.map(b=>[b.gesture,b.command]));
  assert.equal(map.Mouse3,'tool.eyedropper');
  assert.deepEqual(['B','E','3','4','2','Mod+Shift+X','Pad16'].map(k=>map[k]),
    ['tool.erase','tool.erase','tool.erase','tool.paint','tool.add','tool.add','tool.add']);
  await click('Interface');
  await option('Status bar').uncheck();
  await option('Export button').check();
  await option('Right-click menus').check();
  await click('Apply');
  await page.reload();
  const view=page.locator('[data-view=viewport]');
  await view.locator('canvas').focus();
  await page.keyboard.press('b');
  assert.equal(await view.getAttribute('data-tool'),'erase');
  await page.keyboard.press('Control+Shift+x');
  assert.equal(await view.getAttribute('data-tool'),'add');
  await open();
  assert.equal(await option('Status bar').isChecked(),false);
  assert.equal(await option('Export button').isChecked(),true);
  assert.equal(await option('Right-click menus').isChecked(),true);
  await click('Restore defaults');
  assert.equal(await option('Status bar').isChecked(),true);
  assert.equal(await option('Export button').isChecked(),false);
  await click('Controls');
  assert.deepEqual(await download(),saved);

  // Reject ambiguous or incompatible files without replacing the active profile.
  await upload({...saved,bindings:[...saved.bindings,saved.bindings[0]]});
  await dialog.getByText(/More than one command/).waitFor();
  await upload({...saved,bindings:[{gesture:'B',command:'pointer.orbit'}]});
  await dialog.getByText(/unsupported input/).waitFor();
  await upload({...saved,bindings:[{gesture:'B',command:'workspace.switch'}]});
  assert.deepEqual(await download(),saved);
  await upload(saved);
  await dialog.getByRole('alert').waitFor({state:'hidden'});
  assert.equal(await profile.inputValue(),'Voxel keys 2');
  await click('Reset profile');
  await click('Reset');
  assert.equal((await download()).devices.touch,true);
  await click('Delete profile');
  await click('Delete');
  assert.equal(await profile.inputValue(),'Default');
  await click('Cancel');
  await open();
  assert.equal(await option('Status bar').isChecked(),false);
  await click('Controls');
  assert.deepEqual(await download(),saved);

  // The application menus must stay available with all canvas inputs disabled.
  await click('Cancel');
  await page.setViewportSize({width:320,height:568});
  await open('Menu');
  await click('Controls');
  await profile.selectOption('Touch');
  await click('Touch');
  await click('Apply');
  await open('Menu');
  await click('Controls');
  for(const name of ['Keyboard','Mouse','Touch','Gamepad'])
    assert.equal(await button(name).getAttribute('aria-pressed'),'false');
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await profile.selectOption('Default');
  await click('Apply');
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Settings, profile drafts, conflict handling, JSON and compact recovery passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
