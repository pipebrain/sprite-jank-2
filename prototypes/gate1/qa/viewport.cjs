// Exercise editing through the visible canvas, then verify downloaded data independently.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const root = path.resolve(__dirname, '..'), output=path.resolve(root,'../../.local/qa/gate1');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const id=cell=>cell.slice(0,3).join(',');
const index=doc=>new Map(doc.cells.map(cell=>[id(cell),cell[3]]));
const changed=(a,b)=>{
  const one=index(a), two=index(b);
  return [...new Set([...one.keys(),...two.keys()])].filter(k=>one.get(k)!==two.get(k));
};

async function test(browser, mobile) {
  const context=await browser.newContext({offline:true,hasTouch:mobile,
    viewport:mobile?{width:390,height:844}:{width:1440,height:900}});
  const page=await context.newPage(), issues=[];
  page.setDefaultTimeout(6500);
  page.on('pageerror',e=>issues.push(e.message));
  page.on('request',r=>{if (/^https?:/.test(r.url()))issues.push(r.url());});
  const button=name=>page.getByRole('button',{name,exact:true});
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  const canvas=page.locator('canvas.space');
  const snapshot=async file=>{
    await frame();
    const evt=page.waitForEvent('download');
    await page.getByRole('button',{name:/^Export/}).click();
    const download=await evt;
    const json=await fs.readFile(await download.path());
    if (!mobile&&file) await fs.writeFile(path.join(output,file+'.json'),json);
    const doc=JSON.parse(json);
    assert.equal(index(doc).size,doc.cells.length);
    return doc;
  };
  try{
    await page.goto(pathToFileURL(path.join(root,'dist/Kestrel.html')).href);
    await canvas.waitFor();
    const original=await snapshot('Kestrel');
    assert.equal(original.cells.length,8321);
    const box=await canvas.boundingBox();
    const x=Math.round(box.x+box.width/2),y=Math.round(box.y+box.height/2);
    const clickPoint=(u=x,v=y)=>mobile?page.touchscreen.tap(u,v):page.mouse.click(u,v);
    const pixels=async()=>{
      await frame();
      return hash(await canvas.evaluate(el=>el.toDataURL()));
    };
    const before=await pixels();
    await button('Use Signal red').click();
    assert.equal(await button('Paint').getAttribute('aria-pressed'),'true');
    await clickPoint(box.x+16,box.y+box.height*.28);
    assert(await button('Undo').isDisabled());
    if(!mobile){await page.mouse.move(x,y);await frame();}
    const hit=(await page.locator('.position').textContent()).match(/\d+/g)?.map(Number);
    await clickPoint();
    const painted=await snapshot('painted');
    const delta=changed(original,painted);
    assert.equal(delta.length,1);
    assert.equal(index(painted).get(delta[0]),original.names.indexOf('Signal red'));
    if(!mobile)assert.equal(hit.join(','),delta[0]);
    assert.equal(painted.cells.length,original.cells.length);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await snapshot(),original);
    await page.keyboard.press('Control+Shift+z');
    assert.deepEqual(await snapshot(),painted);
    // Rebuilding with a reference excluded retains the paint override.
    await button('Exclude Side').click();
    await page.locator('main[aria-busy=false]').waitFor();
    const rebuilt=await snapshot();
    assert.equal(index(rebuilt).get(delta[0]),original.names.indexOf('Signal red'));
    assert.equal(rebuilt.refs[1].enabled,false);
    await button('Undo').click();
    assert.deepEqual(await snapshot(),painted);
    await button('Add').click();
    await clickPoint();
    const added=await snapshot('added');
    const adjacent=changed(painted,added);
    assert.equal(adjacent.length,1);
    assert.equal(added.cells.length,painted.cells.length+1);
    const a=adjacent[0].split(',').map(Number),b=delta[0].split(',').map(Number);
    assert.equal(a.reduce((s,n,i)=>s+Math.abs(n-b[i]),0),1);
    await button('Erase').click();
    await clickPoint();
    const erased=await snapshot();
    assert.deepEqual(erased,painted);
    await button('Undo').click();
    assert.deepEqual(await snapshot(),added);
    await button('Redo').click();
    assert.deepEqual(await snapshot(),erased);
    await button('Erase').click();
    await clickPoint();
    const carved=await snapshot('erased');
    assert.deepEqual(changed(painted,carved),delta);
    assert.equal(carved.cells.length,8320);
    await button('Undo').click();
    assert.deepEqual(await snapshot(),painted);
    await button('Reset example').click();
    await page.locator('main[aria-busy=false]').waitFor();
    assert.deepEqual(await snapshot(),original);
    await button('Paint').click();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+85,y-40,{steps:8});
    await page.mouse.up();
    await page.mouse.move(4,4);
    assert.notEqual(await pixels(),before);
    assert.deepEqual(await snapshot(),original);
    await button('Reset camera').click();
    assert.equal(await pixels(),before);
    await button('Toggle grid').click();
    assert.notEqual(await pixels(),before);
    await button('Toggle grid').click();
    await button('Zoom in').click();
    assert.notEqual(await pixels(),before);
    await button('Zoom out').click();
    assert.equal(await pixels(),before);
    await button('Expand viewport').click();
    assert(await page.locator('.refs').isHidden());
    await button('Restore panels').click();
    await button('Select Top').click();
    await button('Edit mask').click();
    const rect=await page.getByLabel('Mask pixels').boundingBox();
    assert(Math.abs(rect.width/rect.height-1.6)<.01);
    await button('Cancel').click();
    assert.deepEqual(issues,[]);
    return {input:mobile?'emulated touch':'mouse',painted:delta[0],added:adjacent[0],erased:delta[0],
            undoRedoExact:true,emptySpaceUnchanged:true,paintRetainedAfterRebuild:true,
            orbitPreservesModel:true,cameraResetExact:true,grid:true,zoom:true,topMaskAspect:true};
  } finally {await context.close();}
}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  await fs.mkdir(path.join(root,'evidence'),{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const result={chromium:browser.version(),portableSha256:hash(await fs.readFile(path.join(root,'dist/Kestrel.html'))),
                  desktop:await test(browser,false),mobile:await test(browser,true)};
    await fs.writeFile(path.join(root,'evidence/viewport.json'),JSON.stringify(result,null,2)+'\n');
    console.log(result);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
