// Exercise project replacement and grid picking through the standalone editor.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const panel=n=>page.locator('[data-view=viewport-'+n+']');
  const front=panel(2),side=panel(3),top=panel(4);
  const canvas=view=>view.locator('canvas.space');
  const settings=page.getByRole('dialog',{name:'Grid and snap'});
  const plane=settings.getByLabel('Construction plane');
  const spacing=settings.getByLabel('Grid spacing');
  const custom=settings.getByLabel('Custom spacing');
  const snap=settings.getByLabel('Snap step');
  const brush=page.getByLabel('Brush size',{exact:true});
  const slice=page.getByLabel('Slice plane');
  const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const open=()=>button('Grid and snap').click();
  async function configure(value){
    await open();
    await plane.selectOption(value);
    await button('Apply',settings).click();
  }
  async function command(text){
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(text);await input.press('Enter');
    await input.waitFor({state:'hidden'});
    await wait();
  }
  async function pixels(view){
    await button('Grid and snap').hover();
    await wait();
    return canvas(view).evaluate(c=>c.toDataURL());
  }
  async function hover(view,expected){
    await canvas(view).hover();
    await wait();
    const ghosts=await page.locator('[data-view]').evaluateAll(views=>views.map(v=>v.dataset.ghost));
    assert.deepEqual(ghosts,Array(4).fill(expected),'All viewports should preview the same plane cell');
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await page.getByRole('tab',{name:'Four views'}).click();
  assert.equal(await front.getAttribute('data-tool'),'add');
  assert.equal(await front.getAttribute('data-cursor'),'12,12,12');
  await open();
  await plane.selectOption('xy');
  await spacing.selectOption('custom');
  await custom.fill('3');
  await snap.fill('0');
  assert(await button('Apply',settings).isDisabled());
  await snap.fill('4');
  await button('Apply',settings).click();
  await brush.selectOption('3');
  await slice.selectOption('2');
  await button('Mirror X').click();

  // Changing documents must discard the previous brush, slice and cursor.
  // Odd dimensions make the cell at each canvas centre unambiguous.
  await page.keyboard.press('Control+n');
  const dialog=page.getByRole('dialog');
  await button('Custom',dialog).click();
  for(const [axis,n] of [['X',15],['Y',13],['Z',17]])await dialog.getByLabel('Size '+axis).fill(String(n));
  await button('Create',dialog).click();
  await dialog.waitFor({state:'hidden'});
  await wait();
  assert.equal(await front.getAttribute('data-cursor'),'7,6,8');
  assert.equal(await brush.inputValue(),'1');
  assert.equal(await slice.inputValue(),'');
  assert.equal(await button('Mirror X').getAttribute('aria-pressed'),'false');
  await command('grid settings');
  assert.equal(await plane.inputValue(),'auto');
  assert.equal(await spacing.inputValue(),'auto');
  assert.equal(await snap.inputValue(),'1');
  await spacing.selectOption('brush');
  await button('Apply',settings).click();
  await command('cursor 3 5 7');
  await hover(front,'7,5,8');
  await hover(side,'3,6,8');
  await hover(top,'7,6,7');

  // Brush-driven spacing changes the rendered grid independently of picking.
  const unit=await pixels(front);
  await brush.selectOption('3');
  assert(await pixels(front)!==unit,'Changing brush width should change brush-based grid spacing');
  await hover(front,'7,5,8');
  await brush.selectOption('1');
  await button('Toggle grid',front).click();
  const hidden=await pixels(front);
  assert(hidden!==unit,'Hiding the grid should remove its lines');
  assert.equal(await button('Toggle grid',side).getAttribute('aria-pressed'),'true');
  await open();
  await spacing.selectOption('custom');
  await custom.fill('3');
  await snap.fill('4');
  await button('Apply',settings).click();
  assert(await pixels(front)===hidden,'Spacing changes should leave a hidden grid hidden');
  await hover(front,'8,5,8');
  await hover(side,'3,8,8');
  await hover(top,'8,8,7');
  await open();
  await button('Restore defaults',settings).click();
  await button('Cancel',settings).click();
  await open();
  assert.equal(await custom.inputValue(),'3');
  assert.equal(await snap.inputValue(),'4');
  await button('Apply',settings).click();

  // An explicit plane parallel to a ray has no hit. A slice takes priority
  // even with the construction plane off, preserving its fixed coordinate.
  await configure('xy');await hover(front,'');await hover(top,'8,8,7');
  await configure('yz');await hover(side,'3,8,8');await hover(top,'');
  await configure('xz');await hover(front,'8,5,8');await hover(side,'');
  await configure('off');await hover(front,'');
  await slice.selectOption('1');
  await hover(front,'8,5,8');
  await canvas(front).click();
  assert.match(await page.getByTestId('count').innerText(),/^1 voxel/);
  await slice.selectOption('');
  await button('Select').click();
  await command('view right');
  assert.equal(await front.getByLabel('Camera angle').inputValue(),'Side');
  await command('view left');
  await command('view side');
  assert.equal(await front.getByLabel('Camera angle').inputValue(),'Side');
  await command('view front');
  await command('cursor center');
  assert.equal(await front.getAttribute('data-cursor'),'7,6,8');
  await page.keyboard.press('/');
  const input=page.getByRole('combobox',{name:'Command input'});
  await input.fill('cursor 15 0 0');
  await input.press('Enter');
  await page.getByRole('alert').filter({hasText:'X 0–14, Y 0–12, Z 0–16'}).waitFor();
  await input.press('Escape');

  // Pointer snapping must not coarsen keyboard nudges. A half-built line and
  // its keyboard preview must disappear on Clear Scene, including after undo.
  await button('Line').click();
  await canvas(front).focus();
  await page.keyboard.press('ArrowRight');await page.keyboard.press('ArrowRight');
  assert.equal(await front.getAttribute('data-ghost'),'9,6,8');
  await page.keyboard.press('Enter');
  await page.getByText('Choose the opposite endpoint.').waitFor();
  await command('edit clear');
  await button('Clear',dialog).click();
  await wait();
  assert.equal(await front.getAttribute('data-tool'),'add');
  assert.equal(await front.getAttribute('data-ghost'),'');
  assert.match(await page.getByTestId('count').innerText(),/^0 voxel/);
  await page.keyboard.press('Control+z');
  await wait();
  assert.match(await page.getByTestId('count').innerText(),/^1 voxel/);
  await button('Line').click();
  assert.equal(await page.getByText('Choose the opposite endpoint.').count(),0);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Construction planes, independent snap and grid visibility passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
