// Exercise actual panel gestures and model downloads without importing the editor.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const dist=path.join(root,'dist'),evidence=path.join(root,'evidence');
const site='https://workspace.invalid/sprite-jank-2/';
const desktop={width:1440,height:900};
const workspace=(page,name)=>page.getByRole('tab',{name,exact:true});

// Some browsers return a Promise from scrollIntoView. Exercise that contract
// even on older Chromium, without changing the main end-to-end runs.
async function checkLayoutSwitch(browser){
  const page=await browser.newPage({offline:true,viewport:desktop});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  try{
    await page.addInitScript(()=>{
      const scroll=Element.prototype.scrollIntoView;
      Element.prototype.scrollIntoView=function(...args){
        return Promise.resolve(scroll.apply(this,args));
      };
    });
    await page.goto((pathToFileURL(path.join(dist,'Workspace.html')).href)+'#kestrel');
    for(const name of ['Four views','Reconstruction','Four views']){
      await workspace(page,name).click();
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
      assert.deepEqual(errors,[],'Unexpected browser errors switching to '+name);
      const angles=await page.locator('.view-selector select').evaluateAll(els=>els.map(el=>el.value).sort());
      assert.deepEqual(angles,name==='Four views'?['Front','Orbit','Side','Top']:['Orbit']);
    }
  }finally{await page.close();}
}

async function exercise(browser,offline){
  const context=await browser.newContext({offline,viewport:desktop,serviceWorkers:'block'});
  const page=await context.newPage(),errors=[],requests=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',err=>{errors.push(err.message);console.error(err.message);});
  await context.route(/^https?:/,route=>{
    const url=route.request().url(),file=url.slice(site.length)||'index.html';
    if(offline||!url.startsWith(site)||!/^(index\.html|assets\/[\w-]+\.(js|css|wasm))$/.test(file)){
      errors.push('Unexpected request '+url);
      return route.abort();
    }
    requests.push(file);
    return route.fulfill({path:path.join(dist,file)});
  });
  const button=(name,inPanel=page)=>inPanel.getByRole('button',{name,exact:true});
  const ready=async()=>{
    await page.locator('.workbench[aria-busy=false]').waitFor();
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  };
  const click=async(name,inPanel)=>{await button(name,inPanel).click();await ready();};
  const menu=async(name,item)=>{
    await button(name).click();
    await page.getByRole('menuitem',{name:item,exact:true}).click();
    await ready();
  };
  const shot=async name=>{if(offline)await page.screenshot({path:path.join(evidence,name+'.png')});};
  const view=id=>page.locator('[data-view="'+id+'"]');
  const tab=id=>page.locator('[data-tab="'+id+'"]');
  const first=view('viewport'),second=view('viewport-2');
  const groups=()=>page.locator('.dv-groupview').count();
  const snapshot=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  };
  const drag=async(source,target,fy=0.5)=>{
    const from=await source.boundingBox(),to=await target.boundingBox();
    const x=from.x+from.width/2,y=from.y+from.height/2;
    const endX=to.x+to.width/2,endY=to.y+to.height*fy;
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+9,y+1,{steps:4});
    await page.mouse.move(endX,endY,{steps:22});
    await page.mouse.move(endX+1,endY);
    await page.mouse.up();
    await ready();
  };
  const angle=panel=>panel.locator('select').inputValue();
  const zoom=panel=>panel.locator('output').innerText();
  const grid=panel=>button('Toggle grid',panel).getAttribute('aria-pressed');

  await page.goto((offline?pathToFileURL(path.join(dist,'Workspace.html')).href:site)+'#kestrel');
  await ready();
  assert.equal(await workspace(page,'Reconstruction').getAttribute('aria-selected'),'true');
  assert.equal(await groups(),7);
  await shot('desktop');
  await require('./ui.cjs').enableButtons(page);
  await menu('View','Customize status bar…');
  await page.getByRole('checkbox',{name:'Edited voxel count'}).check();
  await click('Apply');
  const original=await snapshot();
  assert.equal(original.cells.length,8321);

  // Resize a real sash, merge a tab at the center and split it back out at an edge.
  const refs=page.locator('.refs');
  const left=await refs.boundingBox();
  await page.mouse.move(left.x+left.width+2,left.y+80);
  await page.mouse.down();
  await page.mouse.move(left.x+left.width+32,left.y+80,{steps:8});
  await page.mouse.up();
  await ready();
  assert.ok((await refs.boundingBox()).width>left.width+20);
  await drag(tab('history'),refs);
  assert.equal(await groups(),7);
  assert.equal(await page.locator('.dv-groupview').filter({has:tab('history')}).locator('[data-tab=references]').count(),1);
  await drag(tab('history'),first.locator('.world'),.86);
  assert.equal(await groups(),8);
  await menu('Undo History options','Combine with Alignment');
  await menu('Undo History options','Split below');
  assert.equal(await groups(),8);
  await tab('viewport').dblclick();
  await button('Restore 3D Viewport').waitFor();
  await page.keyboard.press('Escape');
  await button('Maximize 3D Viewport').waitFor();
  await menu('Window','Reset workspace');
  await click('Reset');
  await click('Close Colour');
  assert.equal(await tab('palette').count(),0);
  await menu('Window','Colour');
  assert.equal(await tab('palette').count(),1);

  // The Alignment panel can stay on one reference while another is selected.
  await click('Pin reference');
  await click('Select Side');
  await click('Increase X');
  const aligned=await snapshot();
  assert.deepEqual(aligned.refs.map(r=>r.x),[1,0,0]);
  await click('Edit mask');
  await page.getByRole('dialog',{name:'Edit front mask'}).waitFor();
  await click('Cancel');
  await click('Unpin reference');
  assert.equal(await page.getByLabel('Offset X').inputValue(),'0');
  await click('Undo');
  await click('Select Front');

  // Compare two views with independent cameras, shared tools and one shared model.
  await menu('Window','New 3D Viewport');
  assert.equal(await angle(first),'Orbit');
  assert.equal(await angle(second),'Front');
  await shot('two-views');
  await click('Toggle grid',second);
  await click('Zoom out',second);
  assert.deepEqual([await grid(first),await grid(second),await zoom(first),await zoom(second)],['true','false','100%','85%']);
  await click('Use Signal red');
  assert.equal(await button('Paint').getAttribute('aria-pressed'),'true');
  for(const view of [first,second])assert.equal(await view.getAttribute('data-tool'),'paint');
  const before=await first.locator('canvas').screenshot();
  await second.locator('canvas').click();
  await page.mouse.move(4,4);
  await ready();
  const edited=await snapshot();
  assert.equal(edited.edits.length,1);
  assert.equal(edited.edits[0][3],10);
  assert.notDeepEqual(await first.locator('canvas').screenshot(),before);
  await page.keyboard.press('2');
  assert.equal(await button('Add').getAttribute('aria-pressed'),'true');
  for(const view of [first,second])assert.equal(await view.getAttribute('data-tool'),'add');
  await tab('history').click();
  await page.locator('.step-list button').first().click();
  assert.deepEqual((await snapshot()).cells,original.cells);
  await click('Redo');
  assert.deepEqual((await snapshot()).cells,edited.cells);

  // Duplicate the two-camera arrangement. Each tab keeps its own camera settings.
  await menu('Workspace options','Duplicate workspace');
  await page.getByRole('textbox',{name:'Workspace name',exact:true}).fill('Pair');
  await click('Duplicate');
  await workspace(page,'Four views').click();
  await ready();
  assert.deepEqual(await page.locator('.view-selector select').evaluateAll(els=>els.map(el=>el.value).sort()),['Front','Orbit','Side','Top']);
  const front=second.locator('canvas');
  const {width,height}=await front.boundingBox();
  await front.hover({position:{x:width/2-height*.22,y:height*.48}});
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('[data-view]')).every(el=>el.dataset.ghost));
  await ready();
  await shot('four-views');
  await workspace(page,'Pair').click();
  await ready();
  assert.equal(await grid(second),'false');
  assert.equal(await zoom(second),'85%');
  assert.deepEqual((await snapshot()).cells,edited.cells);
  await click('Maximize 3D Viewport 2');
  await second.locator('select').selectOption('Side');
  await page.reload();
  await ready();
  assert.equal(await workspace(page,'Pair').getAttribute('aria-selected'),'true');
  assert.equal(await angle(second),'Side');
  assert.equal(await zoom(second),'85%');
  assert.equal(await grid(second),'false');
  await click('Restore 3D Viewport 2');
  assert.equal(await angle(first),'Orbit');
  assert.equal(await page.locator('.status .edits').innerText(),'0 edited');
  await workspace(page,'Reconstruction').click();
  await ready();
  assert.equal(await angle(second),'Front');
  assert.equal(await zoom(second),'85%');
  await menu('Window','Reset workspace');
  await click('Reset');

  // Empty desktops have a recovery path and can still export the document.
  for(const id of ['3D Viewport','Tools','References','Colour','Alignment','Undo History','Silhouettes','3D Occupancy','Tool Settings'])await click('Close '+id);
  await page.getByText('Kestrel is still open').waitFor();
  await click('Reset workspace');
  await click('Reset');
  await click('Import PNG');
  await page.locator('input[type=file]').setInputFiles(path.join(dist,'fixtures/front.png'));
  await page.getByText('front.png',{exact:true}).waitFor();
  assert.deepEqual((await snapshot()).cells,original.cells);
  assert.deepEqual(errors,[]);
  if(!offline)assert.ok(requests.some(r=>r.endsWith('.wasm')));
  await context.close();
  return {mode:offline?'standalone':'static',requests:[...new Set(requests)],voxels:original.cells.length,
    painted:edited.edits[0],cameraAfterReload:'Side, 85%, grid off',errors};
}

(async()=>{
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await checkLayoutSwitch(browser);
    const report={chromium:browser.version(),runs:[]};
    for(const offline of [true,false])report.runs.push(await exercise(browser,offline));
    await fs.writeFile(path.join(evidence,'browser.json'),JSON.stringify(report,null,2)+'\n');
    console.log(report);
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
