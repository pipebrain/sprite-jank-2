// Exercise the real canvas picker, screen-space marquee and SVG handles.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const panels=page.locator('[data-view]');
  const front=page.locator('[data-view=viewport-2]');
  async function command(...lines){
    for(const text of lines){
      await page.keyboard.press('/');
      const input=page.getByRole('combobox',{name:'Command input'});
      await input.fill(text);
      await input.press('Enter');
      await input.waitFor({state:'hidden'});
    }
    await frame();
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function shared(key,value){
    await frame();
    const values=await panels.evaluateAll((els,k)=>els.map(el=>el.dataset[k]),key);
    assert.deepEqual(values,Array(4).fill(String(value)),key);
  }
  async function point(handle,part=''){
    const locator=front.locator('[data-handle="'+handle+'"] '+part);
    await locator.waitFor();
    const r=await locator.boundingBox();
    return [r.x+r.width/2,r.y+r.height/2];
  }
  async function drag(a,b){
    await page.mouse.move(...a);
    await page.mouse.down();
    await page.mouse.move(...b,{steps:4});
    await page.mouse.up();
    await frame();
  }
  async function undo(){
    await button('Undo').click();
    assert(await button('Undo').isDisabled(),'Preview must only create one history step on Apply');
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  await page.getByRole('tab',{name:'Four views'}).click();
  await front.getByRole('button',{name:'Lock rotation'}).click();
  const canvas=await front.locator('canvas.space').boundingBox();
  const unit=.9*Math.min(canvas.width,canvas.height)/24;
  const at=(x,z)=>[canvas.x+canvas.width/2+(x-11.5)*unit,canvas.y+canvas.height/2-(z-11.5)*unit];

  // This rectangle contains 5 by 4 cells on the starter cube. The through
  // selection includes the buried interior, not just exposed faces.
  await command('tool box');
  const low=at(7.75,8.75),high=at(12.25,12.25);
  await drag(low,high);
  await shared('selection',20);
  await page.mouse.move(...low);
  await page.mouse.down();
  await page.mouse.move(...at(14,14),{steps:3});
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await shared('selection',20);
  await command('select through on');
  await drag(high,low);
  await shared('selection',320);
  await command('slice y 10');
  await drag(low,high);
  await shared('selection',20);
  await command('slice off','select box 4 4 8 6 6 10','tool cube');
  await shared('selection',27);
  await page.mouse.click(...await point('x+','.face-tab'));
  await shared('transform','face');
  await command('transform apply');
  await shared('selection',36);
  assert(await button('Undo').isDisabled());

  // The X handle should move by two whole cells under the locked Front camera.
  await command('select box 4 4 8 6 6 10','tool move');
  const [x,y]=await point('x','.tip');
  await drag([x,y],[x-2*unit,y]);
  await shared('transform','move');
  assert(await button('Undo').isDisabled());
  await front.getByRole('button',{name:'Apply preview'}).click();
  const moved=await snapshot();
  assert.equal(moved.edits.length,36);
  assert(moved.edits.every(([x,y,z,colour])=>y>=4&&y<=6&&z>=8&&z<=10&&(colour?x===2||x===3:x===5||x===6)));
  await undo();
  await frame();

  // Constrain to XZ. Cancel preserves all geometry and the original selection.
  const [px,py]=await point('xz','.plane-pad');
  await drag([px,py],[px-3*unit,py-unit]);
  assert.equal(await page.getByLabel('Move X',{exact:true}).inputValue(),'-3');
  assert.equal(await page.getByLabel('Move Z',{exact:true}).inputValue(),'1');
  await page.keyboard.press('Escape');
  await shared('selection',27);
  assert(await button('Undo').isDisabled());

  // A quarter turn about +Y appears clockwise when the camera faces -Y.
  await command('tool rotate');
  const ring=await front.locator('[data-handle="y"] .grab').boundingBox();
  await drag([ring.x+ring.width,ring.y+ring.height/2],[ring.x+ring.width/2,ring.y+ring.height]);
  await shared('transform','rotate');
  assert.equal(await button('Rotate +90°').getAttribute('aria-pressed'),'true');
  await command('transform cancel','tool extrude');
  const [fx,fy]=await point('x-','.face-tab');
  await drag([fx,fy],[fx-2*unit,fy]);
  await shared('transform','extrude');
  await command('transform apply');
  const pulled=await snapshot();
  assert.equal(pulled.edits.length,18);
  assert(pulled.edits.every(([x,y,z,colour])=>colour&&x>=2&&x<=3&&y>=4&&y<=6&&z>=8&&z<=10));
  await undo();

  // A tap grows the three-voxel extent by one cell. Each drag starts at
  // the current preview, even if a multiplier produced that preview.
  await command('select box 17 4 8 19 6 10','tool scale');
  const width=page.getByRole('spinbutton',{name:'Size X',exact:true});
  async function scaleDrag(distance,expected){
    const [sx,sy]=await point('x','.tip');
    await drag([sx,sy],[sx+distance*unit,sy]);
    await shared('transform','scale');
    assert.equal(await width.inputValue(),String(expected));
  }
  await page.touchscreen.tap(...await point('x','.tip'));
  await shared('transform','scale');
  assert.equal(await width.inputValue(),'4');
  await command('transform apply');
  const grown=await snapshot();
  assert.equal(grown.edits.length,9);
  assert(grown.edits.every(([x,y,z,colour])=>colour&&x===20&&y>=4&&y<=6&&z>=8&&z<=10));
  await undo();
  await shared('selection',27);
  await command('scale x 2');
  await scaleDrag(-1,5);
  await scaleDrag(-3,2);
  await command('transform apply');
  const shrunk=await snapshot();
  assert.equal(shrunk.edits.length,9);
  assert(shrunk.edits.every(([x,y,z,colour])=>!colour&&x===19&&y>=4&&y<=6&&z>=8&&z<=10));
  await undo();
  await shared('selection',27);

  // Snap distance is relative to the starting size and can be non-binary.
  await command('grid settings');
  const grid=page.getByRole('dialog',{name:'Grid and snap'});
  await grid.getByLabel('Snap step').fill('3');
  await grid.getByRole('button',{name:'Apply'}).click();
  await scaleDrag(2,6);
  await command('transform apply');
  const scaled=await snapshot();
  assert.equal(scaled.edits.length,27);
  assert(scaled.edits.every(([x,y,z,colour])=>colour&&x>=20&&x<=22&&y>=4&&y<=6&&z>=8&&z<=10));
  await undo();
  assert.equal(await front.getByLabel('Camera angle').inputValue(),'Front');

  // The same world X points down after rolling a linked Front view. Drag
  // upward by two voxels using the linked group's current pixel scale.
  const top=page.locator('[data-view=viewport-4]');
  for(const view of [top,front])await view.getByRole('button',{name:'Link navigation'}).click();
  await command('view roll right','zoom 125','select box 4 4 10 6 6 12','tool move');
  const topCanvas=await top.locator('canvas.space').boundingBox();
  const linked=1.25*Math.min(unit,.9*Math.min(topCanvas.width,topCanvas.height)/24);
  const [rx,ry]=await point('x','.tip');
  await drag([rx,ry],[rx,ry-2*linked]);
  assert.equal(await page.getByLabel('Move X',{exact:true}).inputValue(),'-2');
  await command('transform cancel');
  assert(await button('Undo').isDisabled());
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Marquee depth, cube faces, locked handle gestures, preview and touch passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
