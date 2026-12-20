// Verify linked navigation through the shipped controls and rendered canvases.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function check(browser) {
  const page = await browser.newPage({offline:true, viewport:{width:1440,height:900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const tab = name => page.getByRole('tab',{name,exact:true});
  const button = (panel,name) => panel.getByRole('button',{name,exact:true});
  const views = ['viewport-2','viewport-3','viewport-4','viewport'].map(id => page.locator('[data-view="'+id+'"]'));
  const [front,side,top,orbit] = views;
  const canvas = front.locator('canvas');
  const frame = () => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  async function zoom(...expected) {
    await frame();
    assert.deepEqual(await Promise.all(views.map(v => v.locator('output').innerText())),expected.map(n => n+'%'));
  }
  async function pixels() {
    await page.mouse.move(5,5);
    await frame();
    return Promise.all(views.map(async v => createHash('sha256')
      .update(await v.locator('canvas').evaluate(el=>el.toDataURL())).digest('hex')));
  }
  async function drag(dx,dy) {
    const r = await canvas.boundingBox();
    const x = Math.floor(r.x+r.width/2), y = Math.floor(r.y+r.height/2);
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+dx,y+dy,{steps:4});
    await page.mouse.up();
    return pixels();
  }
  async function focused() {
    await top.locator('canvas').waitFor();
    await page.mouse.move(5,5);
    await zoom(200,200,200,100);
    assert.deepEqual(await Promise.all(views.map(v=>v.getByLabel('Camera angle').inputValue())),
      ['Front','Side','Bottom','Orbit']);
    assert.equal(await button(front,'Unlock rotation').getAttribute('aria-pressed'),'true');
    assert.equal(await button(side,'Toggle grid').getAttribute('aria-pressed'),'false');
    assert.equal(await button(orbit,'Link navigation').getAttribute('aria-pressed'),'false');
    for (const v of [front,side,top]) {
      assert.equal(await button(v,'Unlink navigation').getAttribute('aria-pressed'),'true');
      // The orange cursor centre must land at the centre of all three images.
      const center = await v.locator('canvas').evaluate(c => Array.from(
        c.getContext('2d').getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data));
      assert.deepEqual(center,[255,139,48,255]);
    }
  }

  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await tab('Four views').click();
  await top.locator('canvas').waitFor();
  assert.equal(await button(page,'Link navigation').count(),4);
  await button(front,'Zoom in').click();
  await zoom(117,100,100,100);
  for (const view of [front,side,top]) await button(view,'Link navigation').click();
  await zoom(117,117,117,100);
  await button(front,'Lock rotation').click();
  await button(side,'Toggle grid').click();
  await button(front,'Frame all').click();

  // Front shows X/Z, Side shows Y/Z and Top shows X/Y. Only shared axes move.
  const start = await pixels();
  const horizontal = await drag(31,0);
  assert.deepEqual(horizontal.map((p,i)=>p!==start[i]),[true,false,true,false]);
  const vertical = await drag(0,19);
  assert.deepEqual(vertical.map((p,i)=>p!==horizontal[i]),[true,true,false,false]);
  await canvas.hover();
  await page.keyboard.press('Home');
  assert.deepEqual(await pixels(),start);

  // Mark an off-centre voxel and focus it, including its hidden depth.
  const {width,height} = await canvas.boundingBox();
  await canvas.click({modifiers:['Shift'],position:{x:width/2-height*.22,y:height*.48}});
  await page.keyboard.press('f');
  await top.getByLabel('Camera angle').selectOption('Bottom');
  await focused();
  await tab('Reconstruction').click();
  assert.equal(await button(orbit,'Link navigation').getAttribute('aria-pressed'),'false');
  await button(orbit,'Zoom out').click();
  await tab('Four views').click();
  await focused();
  await page.reload();
  await focused();

  await button(side,'Unlink navigation').click();
  await button(top,'Frame all').click();
  await zoom(100,200,100,100);
  await button(orbit,'Zoom in').click();
  await zoom(100,200,100,117);

  // A linked pane behind another tab must still receive navigation.
  await button(page,'3D Viewport 4 options').click();
  await page.getByRole('menuitem',{name:'Combine with 3D Viewport',exact:true}).click();
  await page.locator('[data-tab="viewport"]').click();
  await top.waitFor({state:'hidden'});
  await button(front,'Focus on 3D cursor').click();
  await page.locator('[data-tab="viewport-4"]').click();
  await top.locator('canvas').waitFor();
  assert.equal(await top.locator('output').innerText(),'200%');
  assert.equal(await top.getByLabel('Camera angle').inputValue(),'Bottom');
  assert(await button(page,'Undo').isDisabled());
  assert.deepEqual(errors,[]);
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    await check(browser);
    console.log('Linked and independent navigation passed in Chromium',browser.version());
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
