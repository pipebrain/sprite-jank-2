// Verify the offline workspace with touch input and inspect its exported model.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const {enableButtons, showPanel} = require('./ui.cjs');

const phone = {width:390, height:844};
const desktop = {width:1440, height:900};
const file = pathToFileURL(path.resolve(__dirname, '../dist/Workspace.html'));

async function check(browser) {
  const page = await browser.newPage({offline:true, hasTouch:true, isMobile:true, viewport:phone});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url())) errors.push(request.url());
  });
  page.setDefaultTimeout(8000);
  const button = name => page.getByRole('button', {name, exact:true});
  const tap = name => button(name).tap();
  const workspace = name => page.getByRole('tab', {name, exact:true}).tap();
  const selected = async name => assert.equal(await button(name).getAttribute('aria-pressed'), 'true', name);
  const model = page.getByLabel('Kestrel voxel model');
  const activeTool = async name => assert.equal(await page.locator('[data-view]').getAttribute('data-tool'),name);
  async function snapshot() {
    const [download] = await Promise.all([page.waitForEvent('download'), tap('Export JSON')]);
    return JSON.parse(await fs.readFile(await download.path(), 'utf8'));
  }

  await page.goto((file.href)+'#kestrel');
  await model.waitFor();
  await enableButtons(page);
  const clean = await snapshot();
  // Each compact window owns one group of controls.
  for (const [name,selector] of [
    ['Tools','.tool-grid'], ['Tool Settings','.tool-options'], ['Colour','.swatches'],
    ['3D Cursor','.cursor-controls'], ['Ghost Voxel','.target-info'],
    ['Alignment','.alignment'], ['Silhouettes','.scores'], ['3D Occupancy','.volume']
  ]) {
    await showPanel(page, name);
    const panel = page.locator('.single');
    await panel.locator(selector).waitFor();
    assert.equal(await panel.locator('.toolbox, .swatches, .inspector section').count(), 1, name);
  }
  await tap('Colour');
  await tap('Use Signal red');
  await selected('Model');
  await activeTool('paint');
  await model.tap();
  const painted = await snapshot();
  assert.equal(painted.cells.length, clean.cells.length);
  assert.equal(painted.edits.length, 1);
  assert.equal(painted.edits[0][3], clean.names.indexOf('Signal red'));
  assert(painted.cells.some(cell => cell.every((n,i) => n === painted.edits[0][i])));

  await tap('Tools');
  await tap('Erase');
  await activeTool('erase');
  await model.tap();
  assert.equal((await snapshot()).cells.length, clean.cells.length - 1);
  await showPanel(page, 'Undo History');
  await tap('Previous step');
  assert.deepEqual(await snapshot(), painted);

  // A compact workspace remembers its panel and camera separately from the
  // desktop tree, even when React reuses a single Model panel.
  const mobileAngle = page.locator('.compact').getByLabel('Camera angle');
  await workspace('Four views');
  await selected('Model');
  assert.equal(await button('Link navigation').count(), 0);
  await mobileAngle.selectOption('Back');
  await workspace('Reconstruction');
  await page.locator('.single[data-screen=history]').waitFor();
  await tap('Model');
  await mobileAngle.selectOption('Left');
  await workspace('Four views');
  assert.equal(await mobileAngle.inputValue(), 'Back');
  await workspace('Reconstruction');
  assert.equal(await mobileAngle.inputValue(), 'Left');
  await activeTool('erase');
  assert.deepEqual(await snapshot(), painted);

  // Customize the desktop so a fallback to the default layout cannot pass.
  await page.setViewportSize(desktop);
  await tap('Close Colour');
  await tap('3D Viewport options');
  await page.getByRole('menuitem', {name:'New view to right'}).tap();
  const cameras = page.getByLabel('Camera angle');
  await cameras.nth(1).selectOption('Top');
  const angles = () => cameras.evaluateAll(controls => controls.map(el => el.value));
  assert.deepEqual(await angles(), ['Orbit', 'Top']);
  assert.deepEqual(await snapshot(), painted);

  await page.setViewportSize(phone);
  assert.equal(await mobileAngle.inputValue(), 'Left');
  await showPanel(page, 'References');
  await tap('Select Top');
  await showPanel(page, 'Alignment');
  await tap('Pin reference');
  await showPanel(page, 'References');
  await tap('Select Side');
  await selected('Select Side');
  await showPanel(page, 'Alignment');
  await tap('Edit mask');
  // Clear an occupied pixel. The pinned Top mask must change, even with Side selected.
  const mask = page.getByRole('dialog', {name:'Edit top mask'}).getByLabel('Mask pixels');
  await tap('Clear pixel');
  const top = painted.refs.find(ref => ref.view === 'top');
  const index = top.slots.findIndex(slot => slot !== 0);
  const box = await mask.boundingBox();
  await mask.tap({position:{
    x:(index % top.width + 0.5) * box.width / top.width,
    y:(Math.floor(index / top.width) + 0.5) * box.height / top.height
  }});
  await tap('Apply mask');
  const corrected = await snapshot();
  const expected = structuredClone(painted.refs);
  const changed = expected.find(ref => ref.view === 'top');
  changed.slots[index] = 0;
  changed.modified = true;
  assert.deepEqual(corrected.refs, expected);
  assert.deepEqual(corrected.edits, painted.edits);

  await tap('Model');
  // A centered, overflowing palette can put the first row above the scrollable area.
  const swatches = page.getByLabel('Kestrel palette').getByRole('button');
  for (const size of [{width:844, height:390}, {width:568, height:320}]) {
    await page.setViewportSize(size);
    await tap('Tools');
    await tap('Select');
    await activeTool('select');
    await tap('Colour');
    await swatches.first().waitFor();
    const clipped = await swatches.evaluateAll(buttons => buttons.filter(button => {
      const {left, width, top, bottom} = button.getBoundingClientRect();
      return [top + 4, bottom - 4].some(y => !button.contains(document.elementFromPoint(left + width / 2, y)));
    }).map(button => button.getAttribute('aria-label')));
    assert.deepEqual(clipped, [], 'Clipped landscape swatches at width ' + size.width);
    await swatches.first().tap();
    await selected('Model');
    await activeTool('paint');
    await tap('Colour');
    await swatches.last().tap();
    await selected('Model');
  }
  assert.deepEqual(await snapshot(), corrected);

  await page.setViewportSize(desktop);
  await cameras.nth(1).waitFor();
  assert.deepEqual(await angles(), ['Orbit', 'Top']);
  assert.equal(await button('Close Colour').count(), 0);
  assert.deepEqual(await snapshot(), corrected);
  await tap('Undo');
  assert.deepEqual(await snapshot(), painted);
  await page.setViewportSize(phone);
  await selected('Model');
  await page.reload();
  await model.waitFor();
  assert.equal(await mobileAngle.inputValue(), 'Left');
  await workspace('Four views');
  assert.equal(await mobileAngle.inputValue(), 'Back');
  await workspace('Reconstruction');
  await showPanel(page, 'Alignment');
  await button('Unpin reference').waitFor();
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    await check(browser);
    console.log('Offline compact workspace passed in Chromium', browser.version(), 'with emulated touch');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
