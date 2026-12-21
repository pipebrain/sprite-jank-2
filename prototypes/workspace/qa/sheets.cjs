// Exercise the worker, docked panels, PNG, ZIP, recipe and guide paths in
// both builds. All source pixels come from a fresh in-memory canvas.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {crc32,inflateRawSync}=require('node:zlib');
const {chromium}=require('playwright');
const {enableButtons}=require('./ui.cjs');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';

// Read the local entries independently of the editor's ZIP encoder.
function entries(zip){
  const files=new Map();
  let offset=0;
  while(zip.readUInt32LE(offset)===0x04034b50){
    const start=offset+30,end=start+zip.readUInt16LE(offset+26);
    const name=zip.toString('utf8',start,end);
    const data=end+zip.readUInt16LE(offset+28),next=data+zip.readUInt32LE(offset+18);
    const method=zip.readUInt16LE(offset+8);
    assert([0,8].includes(method));
    const bytes=zip.subarray(data,next),raw=method===8?inflateRawSync(bytes):bytes;
    assert.equal(crc32(raw),zip.readUInt32LE(offset+14),name);
    assert(!files.has(name));
    files.set(name,raw);
    offset=next;
  }
  assert.equal(zip.readUInt32LE(offset),0x02014b50);
  return files;
}

async function check(browser,offline){
  const page=await browser.newPage({offline,viewport:{width:1440,height:900},hasTouch:true,acceptDownloads:true});
  const errors=[];
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const frame=i=>button('Select frame '+i);
  async function set(name,value){
    const input=field(name);
    await input.fill(String(value));
    await input.blur();
  }
  async function download(action){
    const [d]=await Promise.all([page.waitForEvent('download'),button(action).click()]);
    return {name:d.suggestedFilename(),buffer:await fs.readFile(await d.path())};
  }
  const snapshot=async()=>JSON.parse((await download('Export JSON')).buffer);

  await page.goto(offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site);
  await enableButtons(page);
  const initial=await snapshot();
  await button('File').click();
  await page.getByRole('menuitem',{name:/^Sprite Processor/}).click();
  await tab('Sprite Processor').waitFor();
  const image=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=96;canvas.height=48;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#ff7426';ctx.fillRect(4,6,20,36);
    ctx.fillStyle='#123456';ctx.fillRect(6,8,1,1);
    ctx.fillStyle='#00ccbb';ctx.fillRect(66,6,20,36);
    return canvas.toDataURL().split(',')[1];
  });
  const upload=page.locator('input[type=file][aria-label="Open sprite sheets"]');
  await upload.setInputFiles({name:'pair.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await frame(2).click();
  assert.equal(await frame(3).count(),0);
  assert.equal(await field('Crop X').inputValue(),'66');
  assert.equal(await field('Crop width').inputValue(),'20');

  // Exercise direct manipulation in source pixels even at non-integral zoom.
  const box=await field('Processed sprite sheet').boundingBox();
  const nextPaint=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const move=(x,y)=>page.mouse.move(box.x+box.width*x/96,box.y+box.height*y/48);
  const drag=async(x,y,u,v)=>{
    await move(x,y);await page.mouse.down();await move(u,v);await page.mouse.up();
    await nextPaint();
  };
  await button('Draw frame').click();
  await drag(26,5,44,16);
  await frame(3).waitFor();
  assert.equal(await field('Crop width').inputValue(),'18');
  await drag(44,16,51,21);
  assert.equal(await field('Crop width').inputValue(),'25');
  await drag(37,12,38,14);
  assert.equal(await field('Crop X').inputValue(),'27');
  await button('Place pivot').click();
  await move(30,13);await page.mouse.down();await page.mouse.up();await nextPaint();
  assert.equal(await field('Pivot X').inputValue(),'3');
  assert.equal(await field('Pivot Y').inputValue(),'6');
  await button('Select or resize').click();
  await page.keyboard.press('Control+z');
  await nextPaint();
  assert.notEqual(await field('Pivot X').inputValue(),'3');
  await button('Redo').click();await nextPaint();
  assert.equal(await field('Pivot X').inputValue(),'3');
  await field('Frame name').fill('Manual crop');
  await drag(70,12,70,12);
  await frame(3).click();
  assert.equal(await field('Frame name').inputValue(),'Manual crop');

  await field('Slice mode').selectOption('grid');
  await set('Columns',2);await set('Rows',2);
  await button('Slice sheet').click();
  await frame(4).click();
  assert.equal(await field('Crop X').inputValue(),'48');
  assert.equal(await field('Crop Y').inputValue(),'24');
  await frame(1).click();
  await set('Crop width',8);await set('Crop height',8);
  await set('Crop X',2);await set('Crop Y',4);
  await set('Pivot X',3);await set('Pivot Y',7);
  await set('Pose','Idle');await set('Angle','Front');
  const originalName=await field('Frame name').inputValue();
  await set('Frame name','Ember');
  await button('Undo sheet edit').click();
  assert.equal(await field('Frame name').inputValue(),originalName);
  await button('Redo sheet edit').click();
  assert.equal(await field('Frame name').inputValue(),'Ember');
  await set('Output scale',200);
  const recipe=await download('Save recipe');
  const saved=JSON.parse(recipe.buffer);
  assert.equal(saved.format,'spritejank-sheet-recipe');
  assert.equal(saved.source.name,'pair.png');
  assert.equal(saved.frames.length,4);
  assert.equal(saved.settings.mode,'grid');
  assert.equal(saved.scale,200);
  const first=saved.frames[0];
  assert.deepEqual([first.name,first.angle,first.pose],['Ember','Front','Idle']);
  assert.deepEqual([first.x,first.y,first.width,first.height,first.pivotX,first.pivotY],[2,4,8,8,3,7]);

  await set('Frame name','Temporary');
  await page.locator('input[type=file][aria-label="Load recipe"]').setInputFiles({...recipe,mimeType:'application/json'});
  await page.waitForFunction(()=>[...document.querySelectorAll('input')].some(input=>input.value==='Ember'));
  assert.deepEqual(JSON.parse((await download('Save recipe')).buffer),saved);
  const png=await download('Export PNG');
  const pixels=await page.evaluate(async b64=>{
    const bytes=Uint8Array.from(atob(b64),s=>s.charCodeAt(0));
    const image=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
    const {width,height}=image;
    const ctx=new OffscreenCanvas(width,height).getContext('2d');
    ctx.drawImage(image,0,0);image.close();
    return {width,height,rgba:Array.from(ctx.getImageData(0,0,width,height).data)};
  },png.buffer.toString('base64'));
  assert.deepEqual([pixels.width,pixels.height],[16,16]);
  const pixel=(x,y)=>pixels.rgba.slice((y*16+x)*4,(y*16+x+1)*4);
  assert.deepEqual(pixel(3,3),[0,0,0,0]);
  assert.deepEqual(pixel(4,4),[255,116,38,255]);
  assert.deepEqual(pixel(8,8),[18,52,86,255]);
  assert.deepEqual(pixel(9,9),pixel(8,8));
  const zip=entries((await download('Export ZIP')).buffer);
  const manifest=JSON.parse(zip.get('manifest.json'));
  assert.equal(zip.size,5);
  assert.equal(manifest.frames.length,4);
  assert.deepEqual(manifest.source,saved.source);
  assert.deepEqual(manifest.frames[0].output,{width:16,height:16,pivotX:6,pivotY:14});
  assert.deepEqual(zip.get(manifest.frames[0].file),png.buffer);
  assert.deepEqual(await snapshot(),initial);
  await tab('Layout').click();
  assert(await button('Undo').isDisabled());
  await tab('Sprite Processor').click();

  await button('Use as guide').click();
  await tab('Layout').click();
  const guided=await snapshot(),front=guided.refs[0];
  assert.deepEqual(guided.cells,initial.cells);
  assert.deepEqual(guided.palette,initial.palette);
  assert.deepEqual([front.view,front.width,front.height],['front',16,16]);
  assert.deepEqual(Buffer.from(front.rgba,'base64'),Buffer.from(pixels.rgba));
  await button('Undo').click();
  assert.deepEqual(await snapshot(),initial);
  await tab('Sprite Processor').click();
  assert.equal(await field('Frame name').inputValue(),'Ember');
  await upload.setInputFiles({name:'pair.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  const batch=entries((await download('Export all sheets')).buffer);
  assert.equal(batch.size,8);
  assert.deepEqual(batch.get('01-pair/'+manifest.frames[0].file),png.buffer);
  const second=JSON.parse(batch.get('02-pair/manifest.json'));
  assert.equal(second.frames.length,2);
  assert.equal(second.scale,100);
  await button('Use as guide').click();
  await button('Grow grid and import').click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await tab('Layout').click();
  assert.deepEqual((await snapshot()).size,[24,24,36]);
  await button('Undo').click();
  assert.deepEqual(await snapshot(),initial);
  await page.keyboard.press('/');
  const input=page.getByRole('combobox',{name:'Command input'});
  async function command(text){
    await input.fill(text);await input.press('Enter');
    await input.waitFor({state:'hidden'});
    await nextPaint();
  }
  await command('sprite processor');
  await frame(1).waitFor();
  await page.keyboard.press('/');
  await command('sheet select 2');
  assert.equal(await field('Crop X').inputValue(),'66');
  await page.keyboard.press('/');
  await command('sheet scale 50');
  assert.equal(await field('Output scale').inputValue(),'50');
  await page.setViewportSize({width:390,height:812});
  await button('Frames').tap();
  await frame(1).tap();
  await button('Frame').tap();
  assert.equal(await field('Crop X').inputValue(),'4');
  await button('Output').tap();
  assert.equal(await field('Output scale').inputValue(),'50');
  assert.deepEqual(errors,[]);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const offline of [true,false])await check(browser,offline);
    console.log('Sprite Processor slicing, recipe, PNG, ZIP and guide undo passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
