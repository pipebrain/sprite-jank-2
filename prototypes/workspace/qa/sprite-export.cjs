// Read the downloaded PNG back into a clean canvas. Test the public interface
// in both distributions, including compact controls and a non-default palette.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';

async function check(browser,offline){
  const page=await browser.newPage({offline,hasTouch:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.setDefaultTimeout(7000);
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const menu=name=>page.getByRole('menuitem',{name});
  const dialog=page.getByRole('dialog',{name:'Export Sprite (PNG)'});
  const item=menu(/^Export Sprite/);
  const png=button('Export PNG');
  const field=page.getByRole('combobox',{name:'Command input'});
  const cmd=async line=>{
    await page.keyboard.press('/');await field.fill(line);await field.press('Enter');
    await field.waitFor({state:'hidden'});
  };
  async function capture(action){
    const [dl]=await Promise.all([page.waitForEvent('download'),action()]);
    return {name:dl.suggestedFilename(),buffer:await fs.readFile(await dl.path())};
  }
  async function pixels(action){
    const {name,buffer}=await capture(action);
    assert.match(name,/\.png$/);
    assert.equal(buffer.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    return page.evaluate(async b64=>{
      const bytes=Uint8Array.from(atob(b64),s=>s.charCodeAt(0));
      const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const {width:w,height:h}=image;
      const ctx=new OffscreenCanvas(w,h).getContext('2d');
      ctx.drawImage(image,0,0);image.close();
      const data=ctx.getImageData(0,0,w,h).data;
      const pixel=(x,y)=>Array.from(data.slice(4*(y*w+x),4*(y*w+x+1)));
      let opaque=0;
      for(let i=3;i<data.length;i+=4){
        if(data[i]===255)opaque++;
        else if(data[i])throw Error('Unexpected partial alpha');
      }
      return {w,h,opaque,tl:pixel(0,0),tr:pixel(w-1,0),bl:pixel(0,h-1),br:pixel(w-1,h-1)};
    },buffer.toString('base64'));
  }
  await page.goto(offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site);
  await enableButtons(page);
  const {palette,names}=JSON.parse((await capture(()=>button('Export JSON').click())).buffer);
  palette[1]='#123456';palette[2]='#EEA559';
  const blue=[18,52,86,255],gold=[238,165,89,255],blank=[0,0,0,0];
  const project={format:'spritejank-project',version:2,type:'voxel',name:'Test sprite',size:[512,8,512],
    palette,names,refs:[],blocked:false,example:null,label:'Corner test',
    base:[[0,0,0,1],[511,7,511,2],[0,2,0,2]],edits:[]};
  await button('File').click();
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),menu(/^Open…/).click()]);
  await chooser.setFiles({name:'test.spritejank.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  await page.getByText('Test sprite',{exact:true}).first().waitFor();
  await page.getByRole('tab',{name:'Four views'}).click();
  const front=page.locator('[data-view=viewport-2]');
  await page.locator('[data-tab="viewport-2"]').click();
  await front.getByLabel('Camera angle').selectOption('Front');
  await cmd('zoom 150');
  await cmd('select cube 0 0 0 1 1 1');
  await page.locator('[data-view=viewport-4] canvas.space').hover();
  assert.equal(await front.getAttribute('data-command-target'),'true');
  await button('File').click();await item.click();
  await dialog.waitFor();
  assert.match(await dialog.getByLabel('Sprite view').locator('option:checked').innerText(),/Current.*Front/);
  await dialog.getByLabel('Sprite colours').selectOption('palette');
  for(const value of ['0','1.5','2049','']){
    await dialog.getByLabel('Width (px)').fill(value);
    assert(await png.isDisabled());
  }
  await dialog.getByLabel('Size preset').selectOption('2048');
  assert.deepEqual(await pixels(()=>png.click()),{w:2048,h:2048,opaque:32,tl:blank,tr:gold,bl:blue,br:blank});
  await dialog.waitFor({state:'hidden'});
  assert.equal(await front.getAttribute('data-selection'),'1');
  await cmd('view roll right');
  assert.deepEqual(await pixels(()=>cmd('export sprite 512 512 current palette')),
    {w:512,h:512,opaque:2,tl:blue,tr:blank,bl:blank,br:gold});
  assert.deepEqual(await pixels(()=>cmd('export png 512 512 back palette')),
    {w:512,h:512,opaque:2,tl:gold,tr:blank,bl:blank,br:gold});
  await page.keyboard.press('/');await field.fill('export sprite 2049 256');
  await field.press('Enter');await page.locator('.completions [role=alert]').filter({hasText:/2048/}).waitFor();
  await field.press('Escape');
  await cmd('export sprite');
  await dialog.getByLabel('Sprite view').selectOption('front');
  await dialog.getByLabel('Width (px)').fill('1024');await dialog.getByLabel('Height (px)').fill('512');
  await dialog.getByLabel('Sprite colours').selectOption('palette');
  const preview=await dialog.locator('canvas').boundingBox();
  assert(preview.width>100&&Math.abs(preview.width/preview.height-2)<.01);
  assert.deepEqual(await pixels(()=>png.click()),{w:1024,h:512,opaque:2,tl:blank,tr:blank,bl:blank,br:blank});
  await dialog.waitFor({state:'hidden'});
  assert(await button('Undo').isDisabled());
  assert.equal(await page.locator('.project b').count(),0);
  await button('File').click();await menu('Examples').click();await menu('SJ2 Cube').click();
  await page.getByText('SJ2 Cube',{exact:true}).first().waitFor();
  await page.setViewportSize({width:390,height:844});
  await button('Menu').tap();await item.tap();
  await dialog.getByLabel('Sprite view').selectOption('orbit');
  assert(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth));
  const lit=await pixels(()=>png.tap());
  assert.equal(lit.w,256);assert.equal(lit.h,256);
  assert(lit.opaque>10000&&lit.opaque<256*256);
  assert.deepEqual(lit.tl,blank);
  await dialog.waitFor({state:'hidden'});
  await button('Menu').tap();await menu(/^New…/).tap();await button('Create').tap();
  await button('Menu').tap();assert(await item.isDisabled());
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const offline of [true,false])await check(browser,offline);
    console.log('Workspace PNG downloads, angles, alpha, palette, compact and 2048 px passed in',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
