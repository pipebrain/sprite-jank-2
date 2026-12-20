// Test the real static Vite output under a repository subpath, plus an offline file launch.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {chromium} = require('playwright');
const root = path.resolve(__dirname,'..'), dist=path.join(root,'dist');
const output=path.resolve(root,'../../.local/qa/gate0'), evidence=path.join(root,'evidence');
const site='https://fixture.invalid/SpriteJank/export/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');

async function exercise(browser,portable) {
  const context = await browser.newContext({offline:portable,serviceWorkers:'block', viewport:{width:1340,height:900}});
  const page = await context.newPage();
  const requests=[], issues=[];
  let closed=portable;
  page.on('pageerror',e=>issues.push(e.message));
  await context.route(/^https?:/, async route=>{
    const url=route.request().url();
    const file=url.slice(site.length) || 'index.html';
    if (closed || !url.startsWith(site) || !/^(index\.html|assets\/[\w-]+\.(js|css))$/.test(file)) {
      issues.push('unexpected request '+url);
      return route.abort();
    }
    requests.push(file);
    await route.fulfill({path:path.join(dist,file)});
  });
  try {
    await page.goto(portable?pathToFileURL(path.join(dist,'Beacon-Courier.html')).href:site);
    await page.waitForSelector('main[data-ready], [role=alert]',{timeout:10000});
    if (await page.locator('[role=alert]').count()) throw Error(await page.locator('[role=alert]').innerText());
    closed=true;
    await context.setOffline(true);
    assert(!await page.evaluate(()=>navigator.onLine));
    const button = name => page.getByRole('button',{name,exact:true});
    const pixels = () => page.locator('.view canvas').evaluateAll(elements => elements.map(c=>c.toDataURL()));
    const first=await pixels();
    await page.waitForFunction(old=>document.querySelector('.view canvas').toDataURL()!==old,first[0]);
    await button('Pause').click();
    const slider=page.getByRole('slider');
    await slider.focus();
    await page.keyboard.press('Home');
    const all=await pixels();
    await button('Body').click();
    const body=await pixels();
    await button('Gear').click();
    const gear=await pixels();
    assert.equal(all[0],body[0]);
    assert.equal(all[0],gear[0]);
    assert.equal(new Set([all[1],body[1],gear[1]]).size,3);
    await button('All').click();
    const views=[new Set(),new Set()];
    for (const b of await page.locator('.strip button').all()) {
      await b.click();
      (await pixels()).forEach((v,i)=>views[i].add(v));
    }
    assert.deepEqual(views.map(v=>v.size),[8,8]);
    await button('Southeast').click();
    assert.deepEqual(await pixels(),all);
    for (const [w,h] of [[1340,900],[390,844]]) {
      await page.setViewportSize({width:w,height:h});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if (!portable) await page.screenshot({path:path.join(evidence,w>500?'desktop.png':'mobile.png'),fullPage:true});
    }
    const save = async name=>{
      const event=page.waitForEvent('download',{timeout:10000});
      await button(name).click();
      const download=await event;
      return fs.readFile(await download.path());
    };
    const manifest=await save('Manifest');
    assert.equal(JSON.parse(manifest).frames.length,128);
    const notices=await save('Notices');
    assert.equal(notices.toString(),await fs.readFile(path.join(dist,'NOTICES.txt'),'utf8'));
    const zip=await save('Download both targets');
    assert.deepEqual(issues,[]);
    assert.equal(requests.length,portable?0:3);
    return {requests,zip,manifest};
  } finally {
    await context.close();
  }
}

(async()=>{
  await fs.mkdir(output,{recursive:true});
  await fs.mkdir(evidence,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    const hosted=await exercise(browser,false);
    const file=await exercise(browser,true);
    assert.deepEqual(hosted.manifest,file.manifest);
    assert.deepEqual(hosted.zip,file.zip);
    await fs.writeFile(path.join(output,'Beacon-Courier.zip'),hosted.zip);
    await fs.writeFile(path.join(output,'downloaded-manifest.json'),hosted.manifest);
    const {revision,profileRevision,frames}=JSON.parse(hosted.manifest);
    const html=await fs.readFile(path.join(dist,'Beacon-Courier.html'));
    const report={timestamp:new Date().toISOString(),chromium:browser.version(),requests:hosted.requests,
      afterLoadRequests:0,standaloneOffline:true,identicalDownloads:true,
      revision,profileRevision,frames:frames.length,distinctViewsPerProjection:8,layerControls:true,
      manifestSha256:sha(hosted.manifest),archiveSha256:sha(hosted.zip),archiveBytes:hosted.zip.length,
      portableSha256:sha(html),portableBytes:html.length};
    console.log(report);
    await fs.writeFile(path.join(evidence,'browser.json'),JSON.stringify(report,null,2)+'\n');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
