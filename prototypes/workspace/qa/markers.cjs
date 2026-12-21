// Compare what the four cameras draw with the editor controls and downloaded model.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const {enableButtons, showPanel} = require('./ui.cjs');

async function check(browser) {
  const page = await browser.newPage({offline:true, viewport:{width:1440, height:900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  const button = name => page.getByRole('button', {name, exact:true});
  const workspace = name => page.getByRole('tab', {name, exact:true});
  const panels = page.locator('[data-view]');
  const frame = () => page.evaluate(() => new Promise(done =>
    requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  async function snapshot(keepPointer = false) {
    const save = button('Export JSON');
    const [download] = await Promise.all([page.waitForEvent('download'),
      keepPointer ? save.press('Enter') : save.click()]);
    const doc = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    assert(!Object.keys(doc).some(key => /cursor|ghost/i.test(key)));
    return doc;
  }
  async function shared(key, expected) {
    await frame();
    const values = await panels.evaluateAll((els,k) => els.map(el => el.dataset[k]), key);
    const value = expected ?? values[0];
    assert.deepEqual(values, Array(4).fill(value), 'Shared ' + key);
    return value;
  }
  async function cursor() {
    const fields = await Promise.all(['X','Y','Z'].map(axis =>
      page.getByLabel('Cursor ' + axis, {exact:true}).inputValue()));
    return shared('cursor', fields.join(','));
  }
  async function tool(label, id) {
    const control = page.locator('.tool-grid').getByRole('button', {name:label, exact:true});
    await control.click();
    assert.equal(await control.getAttribute('aria-pressed'), 'true');
    await shared('tool', id);
  }
  async function pixels() {
    await frame();
    const images = await panels.evaluateAll(els => els.map(el => [
      el.querySelector('select[aria-label="Camera angle"]').value,
      el.querySelector('canvas').toDataURL('image/png')
    ]));
    return Object.fromEntries(images.map(([name,url]) =>
      [name, createHash('sha256').update(url).digest('hex')]));
  }
  async function changedEverywhere(before) {
    const after = await pixels();
    for (const name of Object.keys(before)) assert.notEqual(after[name], before[name], name + ' must redraw');
  }

  await page.goto((pathToFileURL(path.resolve(__dirname, '../dist/Workspace.html')).href)+'#kestrel');
  await enableButtons(page);
  await workspace('Four views').click();
  await panels.nth(3).locator('canvas').waitFor();
  const views = {};
  for (const panel of await panels.all()) views[await panel.getByLabel('Camera angle').inputValue()] = panel;
  assert.deepEqual(Object.keys(views).sort(), ['Front','Orbit','Side','Top']);
  await shared('tool', 'select');
  assert.equal(await button('Select').getAttribute('aria-pressed'), 'true');
  const original = await snapshot();
  const occupied = new Set(original.cells.map(cell => cell.slice(0,3).join(',')));
  await showPanel(page, '3D Cursor');
  const initial = await cursor();
  assert.equal(initial, original.size.map(n => Math.floor(n / 2)).join(','));
  const start = await pixels();

  // Both placement gestures move the marker without adding an undo step.
  const front = views.Front.locator('canvas');
  await front.click({modifiers:['Shift']});
  await page.mouse.move(4,4);
  const first = await cursor();
  assert.notEqual(first, initial);
  assert(occupied.has(first));
  await changedEverywhere(start);
  await tool('3D Cursor', 'cursor');
  await views.Side.locator('canvas').click();
  await page.mouse.move(4,4);
  const placed = await cursor();
  assert.notEqual(placed, first);
  assert(occupied.has(placed));
  assert(await button('Undo').isDisabled());
  assert.deepEqual(await snapshot(), original);
  const angle = views.Orbit.getByLabel('Camera angle');
  await angle.selectOption('Top');
  await shared('cursor', placed);
  await angle.selectOption('Orbit');

  await tool('Paint', 'paint');
  await views.Orbit.locator('canvas').hover();
  assert(occupied.has(await shared('ghost')), 'Paint should target a visible voxel');
  await tool('Erase', 'erase');
  await views.Top.locator('canvas').hover();
  assert(occupied.has(await shared('ghost')), 'Erase should target a visible voxel');
  await tool('Add', 'add');
  await shared('ghost', '');
  const baseline = await pixels();
  // Aim for Kestrel's left arm. Another voxel hides this point when looking from +X.
  const {width, height} = await front.boundingBox();
  const position = {x:width/2 - height*0.22, y:height*0.48};
  await front.hover({position});
  const ghost = await shared('ghost');
  const [x,y,z] = ghost.split(',').map(Number);
  assert(!occupied.has(ghost) && occupied.has([x,y+1,z].join(',')), 'Expected an empty front-adjacent voxel');
  assert(original.cells.some(([a,b,c]) => a > x && b === y && c === z), 'Preview must be occluded from Side');
  await changedEverywhere(baseline);
  assert.deepEqual(await snapshot(true), original, 'An active preview must stay out of exports');
  await shared('ghost', ghost);
  await page.mouse.move(4,4);
  await shared('ghost', '');
  assert.equal(await cursor(), placed);
  assert.deepEqual(await pixels(), baseline);

  await front.click({position});
  const edited = await snapshot();
  assert.equal(edited.cells.length, original.cells.length + 1);
  assert.equal(edited.edits.length, 1);
  assert.deepEqual(edited.edits[0].slice(0,3), [x,y,z]);
  assert(edited.cells.some(cell => cell.every((n,i) => n === edited.edits[0][i])));
  await button('Undo').click();
  assert.deepEqual(await snapshot(), original);
  assert.deepEqual(await pixels(), baseline);

  // A larger brush previews only eligible cells. One undo removes the whole stroke.
  await page.getByLabel('Brush size').selectOption('3');
  await showPanel(page, 'Ghost Voxel');
  await front.hover({position});
  await shared('ghost',ghost);
  const expected=[];
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
    if(!occupied.has([i,j,k].join()))expected.push([i,j,k].join());
  }
  assert(expected.length>1 && expected.length<27);
  assert.equal(await page.locator('.target-info p').innerText(),'Add · '+expected.length+' voxels');
  await front.click({position});
  const stroke=await snapshot();
  assert.deepEqual(stroke.edits.map(c=>c.slice(0,3).join()).sort(),expected.sort());
  await button('Undo').click();
  assert.deepEqual(await snapshot(),original);
  await showPanel(page, '3D Cursor');
  await page.getByLabel('Brush size').selectOption('1');

  // F and Home use the selected camera, independently of the editing tool.
  await page.locator('[data-tab=viewport-2]').click();
  await tool('Add','add');
  await front.hover({position});
  await page.keyboard.press('f');
  await frame();
  assert.equal(await views.Front.locator('output').innerText(),'200%');
  assert.equal(await views.Side.locator('output').innerText(),'100%');
  await page.keyboard.press('Home');
  await frame();
  assert.equal(await views.Front.locator('output').innerText(),'100%');
  await views.Front.getByRole('button',{name:'Lock rotation'}).click();
  await front.hover({position});
  // A locked orbit gesture pans while the primary button stays bound to Add.
  await page.mouse.down({button:'middle'});
  const rect=await front.boundingBox();
  await page.mouse.move(rect.x+position.x+33,rect.y+position.y+20,{steps:5});
  await page.mouse.up({button:'middle'});
  await page.mouse.move(4,4);
  const panned=await pixels();
  assert.notEqual(panned.Front,baseline.Front);
  for(const angle of ['Top','Side','Orbit'])assert.equal(panned[angle],baseline[angle]);
  assert.equal(await views.Front.getByLabel('Camera angle').inputValue(),'Front');
  await views.Front.getByRole('button',{name:'Frame all'}).click();
  assert.deepEqual(await pixels(),baseline);
  assert.equal(await cursor(),placed);
  assert(await button('Undo').isDisabled());

  // Selection, camera movements and cursor coordinates never enter model history.
  await tool('Select','select');
  await front.click({position});
  await button('Move cursor to selection').click();
  assert.equal(await cursor(),[x,y+1,z].join());
  const field=page.getByLabel('Cursor X',{exact:true});
  await field.fill('31');
  await field.press('Enter');
  const exact=[31,y+1,z].join();
  assert.equal(await cursor(),exact);
  await field.fill('32');
  await field.press('Enter');
  assert.equal(await cursor(),exact);
  await button('Close Tools').click();
  await page.keyboard.press('3');
  await shared('tool','erase');
  await button('Window').click();
  await page.getByRole('menuitem',{name:'Tools',exact:true}).click();
  assert.equal(await cursor(),exact);
  await workspace('Reconstruction').click();
  await frame();
  assert.equal(await panels.first().getAttribute('data-cursor'),exact);
  await workspace('Four views').click();
  await panels.nth(3).locator('canvas').waitFor();
  await shared('tool','erase');
  assert.equal(await cursor(),exact);
  await page.reload();
  await panels.nth(3).waitFor();
  assert.equal(await cursor(),exact);
  await shared('ghost','');

  // Closing the controls must leave both overlays active in every camera.
  await button('Close 3D Cursor').click();
  await button('Close Ghost Voxel').click();
  await button('Close Tool Settings').click();
  await tool('Paint','paint');
  await button('Close Tools').click();
  await shared('cursor',exact);
  const withoutPreview=await pixels();
  await front.hover();
  assert(occupied.has(await shared('ghost')));
  await shared('cursor',exact);
  await changedEverywhere(withoutPreview);
  assert.deepEqual(await snapshot(),original);
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    await check(browser);
    console.log('Shared cursor, four-view preview and undo passed in Chromium', browser.version());
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
