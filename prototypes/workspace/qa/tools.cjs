// Exercise the real pointer path and verify edits in the downloaded document.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {enableButtons,showPanel}=require('./ui.cjs');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const click=name=>button(name).click();
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),click('Export JSON')]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  await page.goto((pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href)+'#kestrel');
  await enableButtons(page);
  await page.getByRole('tab',{name:'Four views',exact:true}).click();
  const view=page.locator('[data-view=viewport-2]');
  const front=view.locator('canvas');
  await front.waitFor();
  const original=await snapshot();
  async function undo(){
    await click('Undo');
    assert.deepEqual(await snapshot(),original);
    assert(await button('Undo').isDisabled(),'One gesture should create exactly one undo step');
  }
  async function drag(dx,dy){
    const b=await front.boundingBox();
    const x=b.x+b.width*.5,y=b.y+b.height*.5;
    await page.mouse.move(x-dx*b.height,y-dy*b.height);
    await page.mouse.down();
    await page.mouse.move(x+dx*b.height,y+dy*b.height,{steps:7});
    await page.mouse.up();
  }
  await click('Eyedropper');
  await front.click();
  assert.equal(await button('Paint').getAttribute('aria-pressed'),'true');
  await showPanel(page,'Colour');
  assert.equal(await button('Use Navy').getAttribute('aria-pressed'),'true');
  assert(await button('Undo').isDisabled());
  await click('Use Signal red');
  await drag(.06,0);
  const painted=await snapshot();
  assert(painted.edits.length>=6 && painted.edits.every(c=>c[3]===10));
  await undo();
  // Locking the camera must leave the same continuous brush path and history.
  await view.getByRole('button',{name:'Lock rotation'}).click();
  await drag(.06,0);
  const locked=await snapshot();
  assert.equal(locked.edits.length,painted.edits.length,'Rotation lock swallowed the paint stroke');
  assert.deepEqual(locked.edits,painted.edits);
  assert.equal(await view.getByLabel('Camera angle').inputValue(),'Front');
  assert.match(await view.locator('.view-footer').innerText(),/Drag to edit/);
  await undo();
  // Keep the lock on for box selection and shape drags below.
  await click('Fill');
  await front.click();
  const filled=await snapshot();
  assert(filled.edits.length>1&&filled.edits.every(c=>c[3]===10));
  await undo();
  await click('Select');
  await showPanel(page,'Tool Settings');
  await page.getByLabel('Selection mode').selectOption('box');
  await drag(.05,.02);
  assert(await button('Undo').isDisabled());
  await showPanel(page,'Tool Settings');
  await click('Erase selection');
  const erased=await snapshot();
  assert(erased.edits.length>1&&erased.edits.every(c=>c[3]===0));
  await undo();

  // Y=0 is an empty slice in Kestrel. Brush and mirror add two disjoint crosses.
  await click('Add');
  await page.getByLabel('Slice plane').selectOption('1');
  await page.getByLabel('Slice index').press('Home');
  await page.getByLabel('Brush size').selectOption('3');
  await page.getByLabel('Brush shape').selectOption('sphere');
  await click('Mirror X');
  const b=await front.boundingBox();
  await front.click({position:{x:b.width/2-.1*b.height,y:b.height/2}});
  const mirrored=(await snapshot()).edits;
  assert.equal(mirrored.length,10);
  for(const [x,y,z] of mirrored){
    assert.equal(y,0);
    assert(mirrored.some(([u,,v])=>u===31-x&&v===z));
  }
  await undo();
  await click('Mirror X');
  for(const tool of ['Line','Rectangle']){
    await click(tool);
    await drag(.06,.04);
    const {edits}=await snapshot();
    const width=new Set(edits.map(c=>c[0])).size;
    const height=new Set(edits.map(c=>c[2])).size;
    assert(width>2&&height>2&&edits.every(c=>c[1]===0),tool);
    assert.equal(edits.length,tool==='Line'?Math.max(width,height):width*height);
    await undo();
  }
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Workspace editing tools passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
