// Independently sample source pixel centres in each of the six cardinal projections.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const button=(name,parent=page)=>parent.getByRole('button',{name,exact:true});
  const panel=id=>page.locator('[data-view="'+id+'"]');
  const pixels=async view=>createHash('sha256').update(await view.locator('canvas').evaluate(c=>c.toDataURL())).digest('hex');
  const workspace=name=>page.getByRole('tab',{name,exact:true}).click();
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function compare(view,doc,zoom=1,dx=0,dy=0){
    await wait();
    const angle=await view.getByLabel('Camera angle').inputValue();
    const index=['Front','Back','Side','Left','Top','Bottom'].indexOf(angle)>>1;
    const source=doc.refs[index];
    const result=await view.locator('canvas').evaluate((canvas,{source,palette,index,angle,zoom,dx,dy})=>{
      const top=index===2,side=index===1;
      const {width:w,height:h}=canvas;
      const unit=zoom*Math.min(.92*w/(side?16:30),.87*h/(top?16:45));
      const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
      const flipX=['Back','Left'].includes(angle)?-1:1;
      const flipY=angle==='Bottom'?-1:1;
      const width=side?20:32,height=top?20:48;
      const left=Math.floor((width-source.width)/2)+source.x;
      const first=(top?Math.floor((height-source.height)/2):height-source.height)+source.y;
      let tested=0,matching=0;
      source.slots.forEach((slot,i)=>{
        if(!slot)return;
        const u=left+i%source.width,v=first+Math.floor(i/source.width);
        if(u<0||u>=width||v<0||v>=height)return;
        const x=Math.floor(w/2+dx*w/canvas.clientWidth+flipX*(u+.5-width/2)*unit);
        const y=Math.floor(h/2+dy*h/canvas.clientHeight+flipY*(v+.5-(top?10:25.5))*unit);
        if(x<0||x>=w||y<0||y>=h)return;
        const j=(x+y*w)*4;
        const rgb=(pixels[j]<<16)|(pixels[j+1]<<8)|pixels[j+2];
        tested++;
        if(rgb===parseInt(palette[slot].slice(1,7),16))matching++;
      });
      return {tested,matching};
    },{source,palette:doc.palette,index,angle,zoom,dx,dy});
    // Cursor and selection markers intentionally draw on top of the image.
    assert(result.tested>100&&result.matching/result.tested>.97,angle+' '+JSON.stringify(result));
  }

  await page.goto((pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href)+'#kestrel');
  await require('./ui.cjs').enableButtons(page);
  await workspace('Four views');
  const front=panel('viewport-2'),side=panel('viewport-3'),top=panel('viewport-4');
  await top.locator('canvas').waitFor();
  assert.equal(await button('Show reference overlay',panel('viewport')).count(),0,'Orbit has no cardinal reference');
  const original=await snapshot();
  const initial=await pixels(front),unchanged=await pixels(side);
  await button('Show reference overlay',front).click();
  await wait();
  const half=await pixels(front);
  assert.notEqual(half,initial);
  assert.equal(await pixels(side),unchanged);
  assert.equal(await front.getByLabel('Reference opacity').inputValue(),'50');
  await button('Hide reference overlay',front).click();
  await wait();
  assert.equal(await pixels(front),initial);
  for(const [view,opposite] of [[front,'Back'],[side,'Left'],[top,'Bottom']]){
    await button('Show reference overlay',view).click();
    await view.getByLabel('Reference opacity').press('End');
    await compare(view,original);
    await view.getByLabel('Camera angle').selectOption(opposite);
    await compare(view,original);
  }
  await page.setViewportSize({width:1350,height:820});
  await button('Zoom in',front).click();
  await compare(front,original,1.17);
  const b=await front.locator('canvas').boundingBox();
  const x=b.x+b.width/2,y=b.y+b.height/2;
  await page.mouse.move(x,y);
  await page.keyboard.down('Shift');
  await page.mouse.down();
  await page.mouse.move(x+18,y+12,{steps:4});
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await page.mouse.move(4,4);
  await compare(front,original,1.17,18,12);
  await front.getByLabel('Camera angle').selectOption('Orbit');
  await wait();
  assert.equal(await front.getByLabel('Reference opacity').count(),0);
  assert.deepEqual(await snapshot(),original);
  assert(await button('Undo').isDisabled());

  // A smaller, asymmetric imported image is centred horizontally, grounded,
  // then moved and clipped using the same offsets as the mask preview.
  await workspace('Reconstruction');
  const main=panel('viewport');
  await main.getByLabel('Camera angle').selectOption('Front');
  await button('Show reference overlay',main).click();
  await main.getByLabel('Reference opacity').press('End');
  const png=await page.evaluate(palette=>{
    const c=document.createElement('canvas');c.width=18;c.height=30;
    const ctx=c.getContext('2d');
    ctx.fillStyle=palette[10];ctx.fillRect(0,0,18,30);
    ctx.fillStyle=palette[2];ctx.fillRect(3,4,5,9);
    return c.toDataURL().split(',')[1];
  },original.palette);
  await button('Import PNG').click();
  await page.locator('input[type=file]').setInputFiles({name:'offset.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByText('offset.png',{exact:true}).waitFor();
  for(const [axis,value] of [['X','8'],['Y','3']]){
    const field=page.getByLabel('Offset '+axis);
    await field.fill(value);
    await field.press('Enter');
    await page.locator('.workbench[aria-busy=false]').waitFor();
  }
  const imported=await snapshot();
  assert.deepEqual([imported.refs[0].x,imported.refs[0].y],[8,3]);
  await compare(main,imported);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Reference alignment and overlay isolation passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
