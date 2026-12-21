// Standalone and static, exercising the worker through public controls.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const dist=path.resolve(__dirname,'../dist');
const site='https://workspace.invalid/sprite-jank-2/';

async function check(browser,offline){
  const page=await browser.newPage({offline,hasTouch:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push(url);return route.abort();
    }
    return route.fulfill({path:path.join(dist,file)});
  });
  const field=name=>page.getByLabel(name,{exact:true});
  const button=name=>page.getByRole('button',{name,exact:true});
  const ready=async()=>{
    await page.locator('.rc-picture[aria-busy=false]').waitFor();
    await page.locator('.rc-stat').waitFor();
  };
  const fusion=page.locator('.rc-methods button').last();
  const image=async(w,h,rects)=>{
    const data=await page.evaluate(({w,h,rects})=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d');
      for(const [x,y,width,height,color] of rects){ctx.fillStyle=color;ctx.fillRect(x,y,width,height);}
      return c.toDataURL().split(',')[1];
    },{w,h,rects});
    return {name:'mask.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')};
  };
  const download=async action=>{
    const [r]=await Promise.all([page.waitForEvent('download'),button(action).click()]);
    return {name:r.suggestedFilename(),mimeType:'application/json',buffer:await fs.readFile(await r.path())};
  };
  const project=async()=>JSON.parse((await download('Download project')).buffer);
  const input=async(name,n)=>{await field(name).fill(String(n));await field(name).blur();await ready();};
  const slide=async(name,values)=>{
    await field(name).evaluate(async (el,values)=>{
      const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      for(const value of values){
        set.call(el,value);
        el.dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(resolve=>setTimeout(resolve,1));
      }
    },values);
    await ready();
  };
  await page.goto(offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site);
  await button('File').click();
  await page.getByRole('menuitem',{name:/^Sprite Processor/}).click();
  const pair=await image(64,24,[[4,4,12,16,'#d1644c'],[36,4,8,16,'#46adba']]);
  await field('Open sprite sheets').setInputFiles(pair);
  await button('Select frame 2').waitFor();
  await page.keyboard.press('/');
  const command=page.getByRole('combobox',{name:'Command input'});
  await command.fill('sheet reconstruct fusion');await command.press('Enter');
  await ready();
  assert.equal(await fusion.getAttribute('aria-pressed'),'true');
  assert(await field('Inflation').isDisabled());
  await field('View 2 direction').selectOption('W');await ready();
  await input('View 2 Y shift',3);
  assert.match(await fusion.innerText(),/1,248 voxels/);
  await button('Auto align').click();await button('Undo alignment').waitFor();await ready();
  assert.equal(await field('View 2 Y shift').inputValue(),'0');
  assert.match(await fusion.innerText(),/1,536 voxels · 100.0%/);
  await button('Undo alignment').click();await ready();
  assert.equal(await field('View 2 Y shift').inputValue(),'3');
  await input('View 2 Y shift',0);
  await slide('Inflation',[.5,.15,.65,.23,.8,.94,.12,.45]);
  await slide('Softness',[1.4]);
  await slide('Relief',[.5]);
  await field('Surface colour').selectOption('blend');await ready();
  const mixed=await project();
  const settings=await download('Save setup');
  assert.deepEqual(JSON.parse(settings.buffer).fusion,{mix:.45,softness:1.4,relief:.5,strength:1,blend:true,stack:null});
  await button('Reset fusion sliders').click();await ready();
  const original=await project();
  assert.equal(original.base.length,1536);
  assert.notEqual(mixed.base.length,1536);
  await button('Edit slices').click();
  const canvas=field('XY slice');
  const [width,height,depth]=original.size.map(n=>n-8);
  const z=+await field('Slice Z').inputValue();
  assert.equal(z,Math.floor(depth/2));
  await canvas.click();
  await button('Undo slice edit').click();
  assert(await button('Clear layer').isDisabled());
  await button('Redo slice edit').click();
  await button('Apply slices').click();await ready();
  assert(await field('Grid limit').isDisabled());
  assert.equal((await project()).base.length,1535);
  await slide('Slice mix',[0]);assert.deepEqual(await project(),original);
  await button('Edit slices').click();
  await field('Pin').check();
  await canvas.click();await button('Next slice').click();
  await field('Pin').uncheck();
  await field('Open slice mask').setInputFiles(pair);
  await page.getByText(/Choose a .*PNG with transparency/).waitFor();
  const png=await image(width,height,[[0,0,1,1,'#f9a540'],[2,height-1,1,1,'#aa3300']]);
  await field('Open slice mask').setInputFiles(png);
  await page.getByText(/Choose a .*PNG with transparency/).waitFor({state:'hidden'});
  await button('Apply slices').click();await ready();
  assert.equal((await project()).base.length,1535,'pin survives 0% strength');
  await slide('Slice mix',[1]);
  const carved=await project();
  assert.deepEqual(carved.base.filter(c=>c[2]===z+5).map(c=>c.slice(0,2)),[[4,height+3],[6,4]]);
  const recipe=await download('Save setup');
  const saved=JSON.parse(recipe.buffer);
  assert.equal(saved.version,2);
  assert.equal(saved.fusion.stack.layers.length,2);
  await button('Edit slices').click();await button('Clear all').click();await button('Apply slices').click();await ready();
  assert(await field('Grid limit').isEnabled());
  assert.deepEqual(await project(),original);
  await field('Open reconstruction setup').setInputFiles(recipe);
  await page.locator('.rc-inputs fieldset:disabled').waitFor();await ready();
  assert.deepEqual(await project(),carved);
  await page.setViewportSize({width:390,height:812});
  await page.locator('.compact').waitFor();
  await button('Edit slices').tap();
  const editor=page.getByRole('dialog',{name:'Edit fusion slices'});
  assert(await editor.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await button('Fill').tap();await canvas.tap();await button('Cancel').tap();
  await ready();assert.deepEqual(await project(),carved);
  await button('Create project').tap();
  await page.getByTestId('count').filter({hasText:carved.base.length.toLocaleString('en-US')+' voxels'}).waitFor();
  assert.deepEqual(errors,[]);
  await page.close();
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const offline of [true,false])await check(browser,offline);
    console.log('Fusion controls, alignment, painted and imported slices, exact holes, pins and reload passed.',browser.version());
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
