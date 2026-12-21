// Validate grid rendering and picking through the standalone editor, without internal app state.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const view=page.locator('[data-view=viewport]'),canvas=view.locator('canvas');
  const camera=view.getByLabel('Camera angle');
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function image(){
    await page.mouse.move(2,2);
    await frame();
    return createHash('sha256').update(await canvas.evaluate(c=>c.toDataURL())).digest('hex');
  }
  async function create(dimensions){
    await button('File').click();
    await page.getByRole('menuitem',{name:/^New…/}).click();
    const dialog=page.getByRole('dialog',{name:'New project'});
    if(dimensions){
      await button('Custom',dialog).click();
      for(const [i,n] of dimensions.entries())await dialog.getByLabel('Size '+'XYZ'[i]).fill(String(n));
    }
    await button('Create',dialog).click();
    await dialog.waitFor({state:'hidden'});
    await camera.selectOption('Front');
    return snapshot();
  }
  async function grid(plane='auto',spacing=1,snap=1){
    await button('Grid and snap').click();
    const dialog=page.getByRole('dialog',{name:'Grid and snap'});
    await dialog.getByLabel('Construction plane').selectOption(plane);
    const custom=spacing===3;
    await dialog.getByLabel('Grid spacing').selectOption(custom?'custom':String(spacing));
    if(custom)await dialog.getByLabel('Custom spacing').fill(String(spacing));
    await dialog.getByLabel('Snap step').fill(String(snap));
    await button('Apply',dialog).click();
    await dialog.waitFor({state:'hidden'});
  }
  // Cardinal projections fit the entire custom grid in 90% of the pane.
  async function position(u,v,w=16,h=16){
    const b=await canvas.boundingBox(),unit=.9*Math.min(b.width/w,b.height/h);
    return {x:b.width/2+(u+.5-w/2)*unit,y:b.height/2-(v+.5-h/2)*unit};
  }
  async function hover(expected,...args){
    await canvas.hover({position:await position(...args)});
    await frame();
    assert.equal(await view.getAttribute('data-ghost'),expected.join(),args.join());
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  await camera.selectOption('Front');
  await grid('auto',2,4);
  await hover([10,3,13],10,13,24,24); // A surface hit ignores the empty-space snap.
  for(const size of [[1,1,1],[128,128,16],[32,20,48],[13,8,31]]){
    const [x,y,z]=size;
    assert.deepEqual((await create(size)).size,size);
    await hover([0,Math.floor(y/2),0],0,0,x,z);
    await hover([x-1,Math.floor(y/2),z-1],x-1,z-1,x,z);
  }

  const initial=await create();
  assert.deepEqual(initial.size,[128,128,128]);
  assert.deepEqual(initial.cells,[]);
  await hover([0,64,0],0,0,128,128);
  await hover([127,64,127],127,127,128,128);

  // Keep the small-grid picking and spacing checks at their original scale.
  const empty=await create([16,16,16]);
  assert.deepEqual(empty.cells,[]);
  assert.deepEqual(empty.size,[16,16,16]);
  const fine=await image();
  await grid('auto',4);
  assert.notEqual(await image(),fine);
  await grid('auto',3);
  const custom=await image();
  await grid('auto','brush');
  assert.equal(await image(),fine);
  await page.getByLabel('Brush size').selectOption('3');
  assert.equal(await image(),custom);
  await page.getByLabel('Brush size').selectOption('1');
  await grid('xz',2,4);
  const visible=await image();
  await hover([4,8,12],3,15); // Upper edge rounds to the last in-bounds multiple.
  await hover([],-1,7);
  await button('Toggle grid',view).click();
  assert.notEqual(await image(),visible);
  await hover([4,8,8],3,7);
  await canvas.click({position:await position(3,7)});
  assert.deepEqual((await snapshot()).cells.map(c=>c.slice(0,3)),[[4,8,8]]);
  await button('Undo').click();
  assert.deepEqual(await snapshot(),empty);
  await button('Toggle grid',view).click();
  assert.equal(await image(),visible);

  await grid('xy'); // Edge-on in Front, no unique empty-space hit.
  await hover([],5,6);
  await grid('off');
  await hover([],5,6);
  await page.getByLabel('Slice plane').selectOption('1');
  await page.getByLabel('Slice index').press('Home');
  await hover([5,0,6],5,6);
  await page.getByLabel('Slice plane').selectOption('');
  await grid();
  await canvas.click({position:await position(5,6),modifiers:['Shift']});
  assert.equal(await view.getAttribute('data-cursor'),'5,8,6');
  await camera.selectOption('Side');
  await hover([5,2,4],2,4);
  await camera.selectOption('Top');
  await hover([3,12,6],3,12);
  await camera.selectOption('Orbit');
  await canvas.hover();
  await frame();
  assert.equal((await view.getAttribute('data-ghost')).split(',')[2],'6');
  assert.deepEqual(await snapshot(),empty);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Grid dimensions, construction planes, spacing and snapping passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
