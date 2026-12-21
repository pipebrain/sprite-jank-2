// Compare every saved voxel, including colour, after flips through the public UI.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  let page;
  const errors=[];
  async function start(){
    page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(5000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
    await enableButtons(page);
  }
  const button=name=>page.getByRole('button',{name,exact:true});
  const item=name=>page.getByRole('menuitem',{name});
  const horizontal='Flip Horizontal',vertical='Flip Vertical';
  const camera=()=>page.getByLabel('Camera angle');
  const open=async buffer=>{
    await button('File').click();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),item(/^Open…/).click()]);
    await chooser.setFiles({name:'pattern.spritejank.json',mimeType:'application/json',buffer});
    await page.locator('.workbench[aria-busy=false]').waitFor();
  };
  const download=async name=>{
    const [file]=await Promise.all([page.waitForEvent('download'),button(name).click()]);
    return fs.readFile(await file.path());
  };
  const snapshot=async()=>JSON.parse(await download('Export JSON'));
  async function expectCells(expected){
    const {cells}=await snapshot();
    assert.deepEqual(cells.sort(),[...expected].sort());
  }
  async function command(text){
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(text);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  }

  await start();
  const {palette,names}=await snapshot();
  // An off-centre L with a repainted cell, a deleted cell and an addition.
  // One other voxel shares its slice. Two more sit on different layers.
  const pattern=[[1,1,1,8],[3,1,1,9],[1,2,1,11]];
  const neighbour=[6,4,1,7],other=[[1,1,2,3],[1,2,4,12]];
  const original=[...pattern,neighbour,...other];
  const project={format:'spritejank-project',version:2,type:'voxel',name:'Pattern',size:[7,6,5],
    palette,names,refs:[],blocked:false,example:null,label:'Open pattern',
    base:[pattern[0],[3,1,1,1],[3,2,1,3],neighbour,...other],
    edits:[pattern[1],[3,2,1,0],pattern[2]]};
  await open(Buffer.from(JSON.stringify(project)));
  await expectCells(original);
  await button('Edit').click();
  assert(await item(horizontal).isDisabled());
  assert(await item(vertical).isDisabled());
  await page.keyboard.press('Escape');

  // A selection takes priority over the rest of the active slice. Flip twice
  // to verify that the selection follows the displaced voxels, including holes.
  await camera().selectOption('Bottom');
  await command('slice z 1');
  await command('select box 1 1 1 3 2 1');
  assert.equal(await button(horizontal).innerText(),'X');
  assert.equal(await button(vertical).innerText(),'Y');
  await button(horizontal).click();
  const flipped=[[3,1,1,8],[1,1,1,9],[3,2,1,11],neighbour,...other];
  await expectCells(flipped);
  await button('Undo').click();
  await expectCells(original);
  assert(await button('Undo').isDisabled(),'A flip must be one history entry');
  await button('Redo').click();
  await expectCells(flipped);
  await button(horizontal).click();
  await expectCells(original);
  await command('flip vertical');
  await expectCells([[1,2,1,8],[3,2,1,9],[1,1,1,11],neighbour,...other]);
  await button('Undo').click();

  // A voxel added to a hole after selection is not part of that selection.
  await command('voxel add 3 2 1');
  await button(horizontal).click();
  await page.getByText(/overwrite an unselected voxel/).waitFor();
  await expectCells([...original,[3,2,1,8]]);
  await button('Undo').click();
  await expectCells(original);

  // Keep each isolated browser session below the automated download limit.
  await page.close();
  await start();
  await open(Buffer.from(JSON.stringify(project)));
  await camera().selectOption('Bottom');
  await command('slice z 1');

  // Without a selection, the whole 7 × 6 layer uses the grid centre.
  await button('Edit').click();
  await item(horizontal).click();
  const bottom=[[5,1,1,8],[3,1,1,9],[5,2,1,11],[0,4,1,7],...other];
  await expectCells(bottom);
  assert.equal(await camera().inputValue(),'Bottom');
  await button('Undo').click();
  const upsideDown=[[1,4,1,8],[3,4,1,9],[1,3,1,11],[6,1,1,7],...other];
  await button(vertical).click();
  await expectCells(upsideDown);
  await button('Undo').click();
  await command('view roll right');
  assert.equal(await button(horizontal).innerText(),'Y');
  await command('flip horizontal');
  await expectCells(upsideDown);
  await button('Undo').click();

  // Select the Right camera (+X), then hover Front. Horizontal must still
  // reflect Y and vertical must reflect Z on the selected volume.
  await command('slice off');
  await page.getByRole('tab',{name:'Four views'}).click();
  await command('select box 1 1 1 3 2 4');
  await page.locator('[data-tab=viewport-3]').click();
  await page.locator('[data-view=viewport-2] canvas.space').hover();
  assert.equal(await button(horizontal).innerText(),'Y');
  assert.equal(await button(vertical).innerText(),'Z');
  await button(horizontal).click();
  await expectCells([[1,2,1,8],[3,2,1,9],[1,1,1,11],neighbour,[1,2,2,3],[1,1,4,12]]);
  await button('Undo').click();
  await command('flip vertical');
  await expectCells([[1,1,4,8],[3,1,4,9],[1,2,4,11],neighbour,[1,1,3,3],[1,2,1,12]]);
  await button('Undo').click();

  // The compact Tool Settings screen hides the canvas during the operation.
  await page.setViewportSize({width:390,height:844});
  await button('Model').click();
  await camera().selectOption('Bottom');
  await command('slice z 1');
  await button('Tool Settings').click();
  await button(horizontal).click();
  await expectCells(bottom);
  await button('Model').click();
  await button('Menu').click();
  await item(vertical).click();
  await expectCells([[5,4,1,8],[3,4,1,9],[5,3,1,11],[0,1,1,7],...other]);
  await button('Undo').click();
  await page.setViewportSize({width:1440,height:900});
  await button('File').click();
  await item(/^Save As/).click();
  const saved=await download('Save');
  await open(saved);
  await expectCells(bottom);
  assert(await button('Undo').isDisabled());
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Selection and slice flips, camera targeting, undo and file persistence passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
