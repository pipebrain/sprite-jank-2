// Keep the command camera, transient hover and text focus independent.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {showPanel}=require('./ui.cjs');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const button=name=>page.getByRole('button',{name,exact:true});
  async function menu(name,item){
    await button(name).click();
    await page.getByRole('menuitem',{name:item,exact:true}).click();
  }
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const viewport=id=>page.locator('[data-view="'+id+'"]');
  const front=viewport('viewport-2'),side=viewport('viewport-3');
  const target=page.getByLabel('Target viewport');
  const field=page.getByRole('combobox',{name:'Command input'});
  const selected=async id=>{
    assert.equal(await target.inputValue(),id);
    assert.equal(await page.locator('[data-view][data-command-target=true]').getAttribute('data-view'),id);
    assert.equal(await field.count(),1);
  };
  const submit=async text=>{
    await field.fill(text);
    await field.press('Enter');
  };
  const zoom=panel=>panel.locator('.view-footer output').innerText();
  await page.goto((url)+'#kestrel');
  await tab('Four views').click();
  await page.locator('[data-tab=viewport-2]').click();
  await side.locator('canvas').hover();
  await page.waitForFunction(()=>!!document.querySelector('[data-view=viewport-3]').dataset.ghost);
  await button('Select').hover();
  await menu('View',/^Enter command/);
  assert.equal(await page.locator('dialog[open]').count(),0);
  await selected('viewport-2');
  await submit('zoom 150');
  assert.equal(await zoom(front),'150%');
  assert.equal(await zoom(side),'100%');
  await field.waitFor({state:'hidden'});

  await showPanel(page,'Command Line');
  await selected('viewport-2');
  await button('Maximize Command Line').click();
  await page.keyboard.press('/');
  assert(await field.evaluate(el=>document.activeElement===el));
  await button('Restore Command Line').click();
  await selected('viewport-2');
  await side.locator('canvas').hover();
  await button('Add').click();
  await selected('viewport-2');
  await field.fill('zoom 125');
  await showPanel(page,'Command List');
  await menu('Command Line options','Combine with Command List');
  await page.locator('[data-tab=commandList]').click();
  await field.waitFor({state:'hidden'});
  await side.locator('canvas').hover();
  await page.keyboard.press('/');
  await field.waitFor();
  await selected('viewport-2');
  assert(await field.evaluate(el=>document.activeElement===el));
  assert.equal(await field.inputValue(),'zoom 125');
  await field.press('Enter');
  assert.equal(await zoom(front),'125%');
  assert.equal(await zoom(side),'100%');

  await target.selectOption('viewport-3');
  await front.locator('canvas').hover();
  await selected('viewport-3');
  await submit('zoom 180');
  assert.equal(await zoom(side),'180%');
  await tab('Layout').click();
  await tab('Four views').click();
  await field.waitFor();
  await selected('viewport-3');
  await page.reload();
  await field.waitFor();
  await selected('viewport-3');
  await button('Close 3D Viewport 3').click();
  await side.waitFor({state:'hidden'});
  assert.notEqual(await target.inputValue(),'viewport-3');
  assert(await target.isEnabled());
  await button('Close Command Line').click();
  await page.locator('[data-tab=viewport-2]').click();
  await page.keyboard.press('/');
  await selected('viewport-2');
  await field.press('Escape');
  await field.waitFor({state:'hidden'});

  // Only the overridden properties diverge from global viewport defaults.
  const options=()=>menu('3D Viewport 2 options','Navigation gizmo settings…');
  const guide=front.locator('.axis-guide');
  await options();
  await page.getByLabel('Gizmo style').selectOption('axes');
  await page.getByLabel('Gizmo corner').selectOption('bottom-left');
  await button('Apply').click();
  assert.equal(await guide.getAttribute('data-style'),'axes');
  const peer=viewport('viewport').locator('.axis-guide');
  assert.equal(await peer.getAttribute('data-style'),'hybrid');
  await menu('Edit','Settings…');
  await button('Viewport').click();
  await page.getByLabel('Gizmo size').selectOption('L');
  await page.getByLabel('Gizmo style').selectOption('cube');
  await button('Apply').click();
  await page.reload();
  await guide.waitFor();
  assert.equal(await guide.getAttribute('data-style'),'axes');
  assert.equal(await front.locator('.axis-guide-layer').getAttribute('data-corner'),'bottom-left');
  assert.equal(await guide.getAttribute('data-size'),'L');
  assert.equal(await peer.getAttribute('data-style'),'cube');
  await options();
  await button('Restore defaults').click();
  await button('Apply').click();
  assert.equal(await guide.getAttribute('data-style'),'cube');
  assert.equal(await front.locator('.axis-guide-layer').getAttribute('data-corner'),'top-right');
  await menu('3D Viewport 2 options','Toggle navigation gizmo');
  assert.equal(await guide.count(),0);
  assert(await peer.isVisible());
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Camera selection, docked drafts, activation and viewport overrides passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
