// Exercise the shipped editor with mouse events and emulated touch contacts.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check(browser) {
  const page = await browser.newPage({offline:true,hasTouch:true,viewport:{width:1440,height:900}});
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(6000);
  const button = (name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const front = page.locator('[data-view="viewport-2"]');
  const canvas = front.locator('canvas');
  const angle = front.getByLabel('Camera angle');
  const zoom = front.locator('output');
  const frame = ()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function model() {
    const [download] = await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await download.path(),'utf8'));
  }
  async function pixels() {
    await page.mouse.move(5,5);
    await frame();
    return canvas.evaluate(c=>c.toDataURL());
  }

  await page.goto((pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href)+'#kestrel');
  await require('./ui.cjs').enableButtons(page);
  await page.getByRole('tab',{name:'Four views'}).click();
  await canvas.waitFor();
  const original = await model();
  const rect = await canvas.boundingBox();
  const x = Math.round(rect.x+rect.width/2), y = Math.round(rect.y+rect.height/2);
  const pan = async (button='left')=>{
    await page.mouse.move(x,y);
    await page.mouse.down({button});
    await page.mouse.move(x+36,y+14,{steps:4});
    await page.mouse.up({button});
  };
  // The CDP touch API lets a second finger arrive during a live stroke.
  const session = await page.context().newCDPSession(page);
  const touch = (type,...points)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1}))
  });
  await page.keyboard.press('e');
  assert.equal(await front.getAttribute('data-tool'),'erase');
  await touch('touchStart',[x-21,y]);
  await touch('touchMove',[x,y]);
  await frame();
  await touch('touchStart',[x,y],[x+64,y]);
  await touch('touchMove',[x-16,y+20],[x+80,y+20]);
  await touch('touchEnd');
  await frame();
  assert.equal(await zoom.innerText(),'150%');
  assert.equal(await angle.inputValue(),'Front');
  assert(await button('Undo').isDisabled(),'A pinch must cancel the pending stroke');
  assert.deepEqual(await model(),original);

  await button('Frame all',front).click();
  const initial = await pixels();
  await touch('touchStart',[x-40,y],[x+40,y]);
  await touch('touchMove',[x-40,y+26],[x+40,y+26]);
  await touch('touchEnd');
  assert(await pixels()!==initial,'Two fingers must pan without editing');
  assert.equal(await zoom.innerText(),'100%');
  await button('Frame all',front).click();
  await button('Lock rotation',front).click();
  await touch('touchStart',[x-21,y]);
  await touch('touchMove',[x+21,y]);
  await touch('touchEnd');
  const erased = await model();
  assert(erased.cells.length<original.cells.length-4,'One finger must erase the whole stroke with rotation locked');
  await button('Undo').click();
  assert.deepEqual(await model(),original);

  // The chosen brush stays active while the user navigates with a modifier.
  await canvas.focus();
  await page.keyboard.down('Space');
  await pan();
  await page.keyboard.up('Space');
  assert(await pixels()!==initial,'Space-drag must pan');
  assert.equal(await angle.inputValue(),'Front');
  await button('Unlock rotation',front).click();
  await button('Frame all',front).click();
  await canvas.click({modifiers:['Alt']});
  assert.equal(await front.getAttribute('data-tool'),'paint','Alt-click samples the surface');
  await canvas.click({button:'right'});
  const bar = page.getByRole('region',{name:'Command Line'});
  assert(await bar.isHidden());
  assert(await page.getByRole('menu').isHidden());
  await button('Edit').click();
  await page.getByRole('menuitem',{name:/^Settings/}).click();
  await page.getByRole('checkbox',{name:'Right-click menus'}).check();
  await button('Apply').click();
  await canvas.click({button:'right'});
  await page.getByRole('menuitem',{name:/^Enter command/}).click();
  await bar.waitFor();
  await page.keyboard.press('Escape');
  await bar.waitFor({state:'hidden'});

  // An explicit Mouse binding takes precedence even with right-click menus enabled.
  await button('Edit').click();
  await page.getByRole('menuitem',{name:/^Settings/}).click();
  await button('Controls').click();
  await page.getByLabel('Input profile').selectOption({label:'Mouse'});
  await button('Apply').click();
  await pan('right');
  assert(await page.getByRole('menu').isHidden());
  assert.equal(await angle.inputValue(),'Orbit');
  assert(await bar.isHidden());
  assert(await button('Undo').isDisabled());
  assert.deepEqual(await model(),original);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    await check(browser);
    console.log('Pointer gestures and touch stroke cancellation passed in Chromium',browser.version());
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
