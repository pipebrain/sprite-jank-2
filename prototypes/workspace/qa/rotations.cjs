// Exercise the same rotation commands from Tool Settings, the menu and the CLI.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  let page;
  const errors=[];
  const cw='Rotate 90° Clockwise',ccw='Rotate 90° Counterclockwise',half='Rotate 180°';
  const button=name=>page.getByRole('button',{name,exact:true});
  const item=name=>page.getByRole('menuitem',{name});
  const camera=()=>page.getByLabel('Camera angle');
  const pivot=()=>page.getByLabel('Rotation pivot');
  const pivotName=()=>pivot().locator('option:checked').innerText();
  async function command(text){
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(text);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function expectCells(expected){
    const {cells}=await snapshot();
    assert.deepEqual(cells.sort(),[...expected].sort());
  }
  // Fresh sessions isolate undo stacks and keep downloads under Chromium's limit.
  async function start(base){
    await page?.close();
    page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
    await enableButtons(page);
    const {palette,names}=await snapshot();
    const project={format:'spritejank-project',version:2,type:'voxel',name:'Pattern',size:[9,9,5],
      palette,names,refs:[],blocked:false,example:null,label:'Open pattern',base,edits:[]};
    await button('File').click();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),item(/^Open…/).click()]);
    await chooser.setFiles({name:'pattern.spritejank.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.workbench[aria-busy=false]').waitFor();
    await camera().selectOption('Top');
  }

  // Three corners of a square. One neighbour shares the layer, two sit above it.
  const pattern=[[1,1,1,8],[3,1,1,9],[1,3,1,11]];
  const neighbour=[6,4,1,7],other=[[1,1,2,3],[1,2,3,12]];
  const original=[...pattern,neighbour,...other];
  const select='select box 1 1 1 3 3 1';
  await start(original);
  await button('Edit').click();
  for(const label of [cw,ccw,half])assert(await item(label).isDisabled());
  await page.keyboard.press('Escape');
  await command('slice z 1');
  await command(select);
  assert.equal(await pivotName(),'Selection Centre');
  await button(cw).click();
  const turned=[[1,3,1,8],[1,1,1,9],[3,3,1,11],neighbour,...other];
  await expectCells(turned);
  await button('Undo').click();
  await expectCells(original);
  assert(await button('Undo').isDisabled(),'One rotation must be one history entry');
  await button('Redo').click();
  await expectCells(turned);
  // The inverse must follow the moved selection after redo, including its hole.
  await command('rotate ccw');
  await expectCells(original);

  // A user-chosen pivot changes the centre, while selection still limits the edit.
  await command('cursor 4 3 3');
  await command('pivot cursor');
  assert.equal(await pivotName(),'3D Cursor');
  await command('rotate cw');
  await expectCells([[2,6,1,8],[2,4,1,9],[4,6,1,11],neighbour,...other]);
  await button(ccw).click();
  await expectCells(original);
  await command('pivot slice');
  assert.equal(await pivotName(),'Slice Centre');
  await command('rotate 180');
  await expectCells([[7,7,1,8],[5,7,1,9],[7,5,1,11],neighbour,...other]);
  await command('pivot selection');
  assert.equal(await pivotName(),'Selection Centre');

  // Orbit looks down on this slice even though its closest face is Front.
  // Roll must leave the visible sense of clockwise unchanged.
  await start(original);
  await command('view reset');
  await command('slice z 1');
  await command(select);
  await command('rotate cw');
  await expectCells(turned);
  await command('view roll right');
  await command('rotate ccw');
  await expectCells(original);
  await button('Edit').click();
  await item('Rotation pivot').click();
  await page.getByRole('menuitemcheckbox',{name:'3D Cursor'}).click();
  assert.equal(await pivotName(),'3D Cursor');

  // Bottom reverses the turn relative to Top. Rolling it preserves handedness.
  await start(original);
  await camera().selectOption('Bottom');
  await command('slice z 1');
  assert.equal(await pivotName(),'Slice Centre');
  await command('view roll right');
  await button('Edit').click();
  await item(cw).click();
  const bottom=[[7,1,1,8],[7,3,1,9],[5,1,1,11],[4,6,1,7],...other];
  await expectCells(bottom);
  assert.equal(await camera().inputValue(),'Bottom');
  await button('Undo').click();
  await command('slice off');

  // Right (+X) turns YZ across several X depths, even when hovering Front.
  await page.getByRole('tab',{name:'Four views'}).click();
  await command('select box 1 1 1 3 3 3');
  await page.locator('[data-tab=viewport-3]').click();
  await page.locator('[data-view=viewport-2] canvas.space').hover();
  await command('rotate cw');
  await expectCells([[1,1,3,8],[3,1,3,9],[1,1,1,11],neighbour,[1,2,3,3],[1,3,2,12]]);
  await button('Undo').click();

  // Compact Tool Settings temporarily hides the model and its camera.
  await page.setViewportSize({width:390,height:844});
  await button('Model').click();
  await camera().selectOption('Bottom');
  await command('slice z 1');
  await button('Tool Settings').click();
  await button(cw).click();
  await expectCells(bottom);
  await button(half).click();
  await button(cw).click();
  await expectCells(original);

  // Mixed odd/even dimensions require a reversible half-cell pivot convention.
  const mixed=[[2,2,1,8],[4,2,1,9],[2,3,1,11]];
  await start(mixed);
  await command('select box 2 2 1 4 3 1');
  await button(cw).click();
  const {cells}=await snapshot();
  const span=values=>Math.max(...values)-Math.min(...values)+1;
  assert.equal(span(cells.map(p=>p[0])),2);
  assert.equal(span(cells.map(p=>p[1])),3);
  for(let i=0;i<3;i++)await button(cw).click();
  await expectCells(mixed);

  // A blocked destination or a turn outside the grid must reject the whole edit.
  const blocked=[[1,1,1,8],[3,1,1,9],[2,2,1,11]];
  await start(blocked);
  await command('select box 1 1 1 3 1 1');
  await button(cw).click();
  await page.getByText(/unselected voxel/).waitFor();
  await expectCells(blocked);
  assert(await button('Undo').isDisabled());
  await command('cursor 0 0 1');
  await pivot().selectOption({label:'3D Cursor'});
  await button(cw).click();
  await page.getByText(/outside the grid/).waitFor();
  await expectCells(blocked);
  assert(await button('Undo').isDisabled());
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Selection and slice rotations, pivots, camera targeting, undo and rejection checks passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
