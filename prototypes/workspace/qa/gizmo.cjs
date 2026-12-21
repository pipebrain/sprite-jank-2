// Exercise real SVG targets and independently verify the rotated raster and picking IDs.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const panel=id=>page.locator('[data-view=viewport-'+id+']');
  const view=panel(2),peer=panel(3),canvas=view.locator('canvas');
  const angle=view.getByLabel('Camera angle'),guide=view.locator('.axis-guide');
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const faces=()=>guide.locator('.cube-face').evaluateAll(nodes=>nodes.map(n=>n.dataset.snap).sort());
  async function control(label){
    await guide.locator('.compass').hover();
    await button(label,guide).click();
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function drag(){
    const b=await guide.boundingBox();
    await page.mouse.move(b.x+b.width/2,b.y+b.height/2);
    await page.mouse.down();
    await page.mouse.move(b.x-47,b.y+b.height,{steps:7});
    await page.mouse.up();
  }
  await page.goto((url)+'#kestrel');
  await enableButtons(page);
  await page.getByRole('tab',{name:'Four views'}).click();
  await canvas.waitFor();
  const original=await snapshot();
  await button('Erase').click();

  // A normal faces the viewer. A second click reverses it. The other
  // regions of this square aim at a shared edge or a three-face corner.
  await button('Front face',guide).click();
  assert.equal(await angle.inputValue(),'Back');
  await control('Flip view');
  assert.equal(await angle.inputValue(),'Front');
  await guide.locator('.cube-edge[data-snap="1,-1,0"]').click();
  assert.deepEqual(await faces(),['0,-1,0','1,0,0']);
  await angle.selectOption('Front');
  await guide.locator('.cube-corner[data-snap="1,-1,1"]').click();
  assert.deepEqual(await faces(),['0,-1,0','0,0,1','1,0,0']);
  await control('Home view');
  await guide.locator('.axis-tip[data-snap="1,0,0"]').press('Enter');
  assert.equal(await angle.inputValue(),'Side');

  await button('Lock rotation',view).click();
  await drag();
  assert.equal(await angle.inputValue(),'Side');
  await button('Unlock rotation',view).click();
  await drag();
  assert.equal(await angle.inputValue(),'Orbit');
  await angle.selectOption('Front');
  await control('Roll right');
  assert.equal(await guide.getAttribute('data-roll'),'1');
  await button('Show reference overlay',view).click();
  await view.getByLabel('Reference opacity').press('End');
  await frame();
  // Front + 90° maps height to screen X and width to screen Y.
  const overlap=await canvas.evaluate((c,{refs,palette})=>{
    const {width:w,height:h}=c,unit=Math.min(.92*h/30,.87*w/45);
    const pixels=c.getContext('2d').getImageData(0,0,w,h).data;
    let tested=0,matching=0;
    refs[0].slots.forEach((slot,i)=>{
      if(!slot)return;
      const x=Math.floor(w/2+(25-Math.floor(i/32))*unit);
      const y=Math.floor(h/2+(i%32-15.5)*unit),j=4*(y*w+x);
      const rgb=(pixels[j]<<16)|(pixels[j+1]<<8)|pixels[j+2];
      if(rgb===parseInt(palette[slot].slice(1,7),16))matching++;
      tested++;
    });
    return matching/tested;
  },{refs:original.refs,palette:original.palette});
  assert(overlap>.97,'Misregistered rolled overlay '+overlap);
  await button('Hide reference overlay',view).click();
  assert.deepEqual(await snapshot(),original);
  assert(await button('Undo').isDisabled(),'Gizmo gestures must not edit the model');
  const cell=original.cells.filter(([x,,z])=>x===13&&z===30).sort((a,b)=>a[1]-b[1])[0];
  const rect=await canvas.boundingBox(),unit=Math.min(.92*rect.height/30,.87*rect.width/45);
  await canvas.click({position:{x:rect.width/2+8*unit,y:rect.height/2-2.5*unit}});
  assert.deepEqual((await snapshot()).edits,[[...cell.slice(0,3),0]]);
  await button('Undo').click();

  await button('Link navigation',view).click();
  await button('Link navigation',peer).click();
  await control('Roll left');
  await control('Roll left');
  assert.equal(await guide.getAttribute('data-roll'),'3');
  assert.equal(await peer.locator('.axis-guide').getAttribute('data-roll'),'0');
  assert.equal(await peer.getByLabel('Camera angle').inputValue(),'Side');
  await page.reload();
  await canvas.waitFor();
  assert.equal(await guide.getAttribute('data-roll'),'3');

  const phone=await browser.newPage({offline:true,isMobile:true,hasTouch:true,viewport:{width:390,height:844}});
  phone.on('pageerror',e=>errors.push(e.message));
  await phone.goto((url)+'#kestrel');
  const mobile=phone.locator('.axis-guide');
  await button('Front face',mobile).tap();
  assert.equal(await phone.getByLabel('Camera angle').inputValue(),'Front');
  await button('Roll right',mobile).tap();
  assert.equal(await mobile.getAttribute('data-roll'),'1');
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Navigation gizmo, rotated picking, overlays and linked angles passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
