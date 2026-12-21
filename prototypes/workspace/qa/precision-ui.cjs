// Drive Tool Settings directly. Selection changes and staged edits must not
// modify exported geometry until the user explicitly applies a voxel edit.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const number=name=>page.getByRole('spinbutton',{name,exact:true});
  const choose=(name,label)=>page.getByLabel(name,{exact:true}).selectOption({label});
  const view=page.locator('[data-view=viewport]');
  const apply=()=>button('Apply transform').click();
  const cancel=()=>button('Cancel transform').click();
  async function enter(name,value){
    await number(name).fill(String(value));
    await number(name).press('Enter');
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8')).cells.sort();
  }
  async function fit(){
    assert(await page.locator('.tool-options').evaluate(el=>el.scrollWidth<=el.clientWidth),
      'Tool Settings must fit its panel horizontally');
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  const original=await snapshot();
  await button('Select').click();
  await choose('Selection mode','Box');
  await page.getByLabel('Select through').check();
  await choose('Selection operation','Intersect');
  await choose('Selection operation','Replace');
  await choose('Selection mode','Cube');
  for(const axis of 'XYZ')await enter('Position '+axis,4);
  await choose('Transform step','2');
  await button('Increase Size X').click();
  assert.equal(await number('Size X').inputValue(),'3');
  await apply();
  assert.equal(await view.getAttribute('data-selection'),'3');
  await choose('Transform face','X+');
  await button('Shrink').click();
  await apply();
  assert.equal(await view.getAttribute('data-selection'),'1');
  await fit();

  // Drag a numeric label left by two steps, then adjust a second axis.
  await button('Move').click();
  await number('Move X').pressSequentially('999');
  assert(await button('Apply transform').isDisabled());
  await number('Move X').press('Enter');
  assert.equal(await number('Move X').inputValue(),'0','An incomplete number must not leave a partial preview');
  const xLabel=page.locator('.prec-number').filter({has:number('Move X')}).locator('.prec-drag');
  const rect=await xLabel.boundingBox();
  await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.mouse.down();
  await page.mouse.move(rect.x+rect.width/2-15,rect.y+rect.height/2,{steps:3});
  await page.mouse.up();
  assert.equal(await number('Move X').inputValue(),'-4');
  await enter('Move Y',-1);
  assert(await button('Undo').isDisabled());
  assert.deepEqual(await snapshot(),original);
  await apply();
  const expected=original.map(([x,y,z,c])=>x===4&&y===4&&z===4?[0,3,4,c]:[x,y,z,c]);
  assert.deepEqual(await snapshot(),expected.sort());
  await button('Undo').click();
  assert(await button('Undo').isDisabled());

  await choose('Transform target','Selection');
  await enter('Move X',1);
  await apply();
  assert(await button('Undo').isDisabled());
  await choose('Transform target','Voxels');
  await enter('Move X',1);
  assert(await button('Apply transform').isDisabled());
  assert.match(await page.locator('.precision-settings [role=alert]').innerText(),/unselected voxel/);
  await cancel();
  await button('Rotate').click();
  await button('Rotation X').click();
  await button('Rotate −90°').click();
  assert.equal(await view.getAttribute('data-transform'),'rotate');
  await cancel();
  await button('Extrude').click();
  await choose('Transform face','Y-');
  await enter('Extrude distance',2);
  assert(await button('Apply transform').isEnabled());
  await cancel();
  await button('Scale').click();
  assert.equal(await page.getByLabel('Transform target',{exact:true}).count(),0);
  assert.equal(await page.getByLabel('Transform step',{exact:true}).inputValue(),'grid');
  await choose('Transform anchor','Centre');
  await enter('Uniform scale',2);
  for(const axis of 'XYZ')assert.equal(await number('Scale '+axis).inputValue(),'2');
  await number('Scale X').focus();
  await number('Scale X').press('Escape');
  assert.equal(await view.getAttribute('data-transform'),'');
  assert.equal(await view.getAttribute('data-selection'),'1');
  assert.deepEqual(await snapshot(),original);

  // Scale follows the snap setting separately from Cube's numeric step.
  await button('Grid and snap').click();
  const grid=page.getByRole('dialog',{name:'Grid and snap'});
  await grid.getByLabel('Snap step').fill('3');
  await grid.getByRole('button',{name:'Apply',exact:true}).click();
  await button('Increase Size X').click();
  assert.equal(await number('Size X').inputValue(),'4');
  await choose('Transform step','1');
  await button('Increase Size X').click();
  assert.equal(await number('Size X').inputValue(),'5');
  assert.equal(await number('Scale X').inputValue(),'');
  // Returning a multiplier scrub to its starting point must keep the custom size.
  const factor=page.locator('.prec-number').filter({has:number('Scale X')}).locator('.prec-drag');
  const r=await factor.boundingBox();
  await page.mouse.move(r.x+4,r.y+5);await page.mouse.down();
  await page.mouse.move(r.x-6,r.y+5);
  assert.equal(await number('Size X').inputValue(),'4');
  await page.mouse.move(r.x+4,r.y+5);await page.mouse.up();
  assert.equal(await number('Size X').inputValue(),'5');
  await enter('Scale Y',2);
  assert.equal(await number('Size X').inputValue(),'5');
  assert.equal(await number('Size Y').inputValue(),'2');
  await enter('Size X',3);
  assert.equal(await number('Scale X').inputValue(),'3');
  assert(await button('Apply transform').isDisabled(),'Unselected neighbours prevent scaling');
  await fit();await cancel();

  await button('Select').click();
  await choose('Selection mode','Cube');
  await page.getByRole('tab',{name:'Four views'}).click();
  await button('Increase Size Y').click();
  await fit();
  await page.setViewportSize({width:390,height:844});
  await button('Tool Settings').tap();
  await fit();
  await button('Increase Size Y').tap();
  assert.equal(await number('Size Y').inputValue(),'5');
  await button('Cancel transform').tap();
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Tool Settings numeric edits, selection faces, handle controls and compact layout passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
