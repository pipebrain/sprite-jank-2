// Verify occupied-face picking and the shared preview through real canvas gestures.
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
  page.on('pageerror',e=>errors.push(e.message));
  const button=name=>page.getByRole('button',{name,exact:true});
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  await page.getByRole('tab',{name:'Four views'}).click();
  const front=page.locator('[data-view=viewport-2]');
  await front.getByRole('button',{name:'Lock rotation'}).click();
  const original=await snapshot();
  // The starter cube's front face is Y=4. Y=3 is where Add would place cells.
  const canvas=await front.locator('canvas.space').boundingBox();
  const unit=.9*Math.min(canvas.width,canvas.height)/original.size[0];
  const at=(x,z)=>[canvas.x+canvas.width/2+(x-11.5)*unit,canvas.y+canvas.height/2-(z-11.5)*unit];
  const start=at(7,9),right=at(15,9),opposite=at(15,13);
  const line=Array.from({length:9},(_,i)=>[7+i,4,9]);
  const rectangle=line.flatMap(([x,y,z])=>Array.from({length:5},(_,i)=>[x,y,z+i]));

  async function preview(operation,count){
    await frame();
    const panels=page.locator('[data-view]');
    const values=await panels.evaluateAll(views=>views.map(v=>[v.dataset.operation,Number(v.dataset.affected)]));
    assert.deepEqual(values,Array(4).fill([operation,count]));
    assert.match(await front.locator('.view-footer').innerText(),new RegExp(count+' voxels'));
    if(operation==='erase'){
      const red=await panels.locator('canvas.space').evaluateAll(canvases=>canvases.map(c=>{
        const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);
        for(let i=0;i<data.length;i+=4){
          // Secondary outlines blend with the background. Erase has more
          // blue than green, unlike the orange cube and cursor.
          if(data[i]>150&&data[i]-data[i+1]>75&&data[i+2]>data[i+1])return true;
        }
        return false;
      }));
      assert.deepEqual(red,[true,true,true,true],'Erase must preview in red even in the hidden views');
    }
  }
  async function verify(points,slot,priorStroke=false){
    const result=await snapshot();
    assert.deepEqual(result.edits.sort(),points.map(p=>[...p,slot]).sort());
    assert.equal(result.cells.length,original.cells.length-(slot?0:points.length));
    assert.equal(await front.getByLabel('Camera angle').inputValue(),'Front');
    await button('Undo').click();
    if(priorStroke)await button('Undo').click();
    assert(await button('Undo').isDisabled(),'Each shape must create one undo step');
    assert.deepEqual(await snapshot(),original);
  }
  async function drag(end){
    await page.mouse.move(...start);
    await page.mouse.down();
    await page.mouse.move(...end,{steps:5});
  }

  await button('Erase').click();
  await page.getByLabel('Erase mode').selectOption({label:'Line'});
  await drag(right);
  await preview('erase',line.length);
  assert(await button('Undo').isDisabled(),'Preview must not edit the model');
  await page.mouse.up();
  await verify(line,0);

  await page.getByLabel('Erase mode').selectOption({label:'Rectangle'});
  await drag(opposite);
  await preview('erase',rectangle.length);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  assert(await button('Undo').isDisabled());
  assert.deepEqual(await snapshot(),original);

  // Remove the opposite corner first. Although the second click now lands
  // on Y=5, only the remaining cells on the first face should be erased.
  await button('Erase').click();
  await page.mouse.click(...opposite);
  await button('Rectangle').click();
  await page.getByLabel('Operation').selectOption({label:'Erase'});
  await page.mouse.click(...start);
  await page.mouse.move(...opposite);
  await preview('erase',rectangle.length-1);
  await page.mouse.click(...opposite);
  await verify(rectangle,0,true);

  // The far corner is in empty space, beyond the edge of the 16³ cube.
  // Finish on the first face, clipping the footprint to occupied cells.
  const beyond=at(21,10);
  const edge=Array.from({length:13},(_,i)=>[[7+i,4,9],[7+i,4,10]]).flat();
  await page.mouse.click(...start);
  await page.mouse.move(...beyond);
  await preview('erase',edge.length);
  await page.mouse.click(...beyond);
  await verify(edge,0);

  await button('Use Signal red').click();
  await button('Line').click();
  await page.getByLabel('Operation').selectOption({label:'Paint'});
  await drag(right);
  await preview('paint',line.length);
  await page.mouse.up();
  await verify(line,original.names.indexOf('Signal red'));

  // A one-finger rectangle stroke must follow the same face and commit once.
  await button('Erase').click();
  await page.getByLabel('Erase mode').selectOption({label:'Rectangle'});
  const session=await page.context().newCDPSession(page);
  const touch=(type,point)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:point?[{x:point[0],y:point[1],id:1}]:[]
  });
  await touch('touchStart',start);
  await touch('touchMove',opposite);
  await preview('erase',rectangle.length);
  await touch('touchEnd');
  await verify(rectangle,0);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Shape previews, locked gesture edits, cancellation, touch and undo passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
