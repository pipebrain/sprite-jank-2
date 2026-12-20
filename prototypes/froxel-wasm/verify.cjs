// Production subpath + fresh Chromium profile. Only the local build can be fetched.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { gzipSync } = require('node:zlib');
const { chromium } = require('playwright');

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const base = '/SpriteJank/probe/';
const dist = path.join(__dirname, 'dist');
const evidence = path.join(__dirname, 'evidence');
const mime = {'.html':'text/html', '.js':'text/javascript', '.json':'application/json',
  '.css':'text/css', '.wasm':'application/wasm', '.txt':'text/plain'};

async function checkPortable(browser, cases) {
  const file = path.join(dist, 'SpriteJank-Lab.html');
  const url = pathToFileURL(file).href;
  const context = await browser.newContext({offline:true, serviceWorkers:'block'});
  const issues = [];
  await context.route(/^https?:/, route => {
    issues.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', err => issues.push(err.message));
  await page.goto(url);
  await page.waitForFunction(() => ['ready','failed'].includes(document.body.dataset.state));
  assert.equal(await page.evaluate(() => navigator.onLine || !!window.carveQA), false);
  assert.equal(await page.locator('body').getAttribute('data-match'), 'true',
    await page.locator('#failure').textContent());
  assert.equal(page.workers().length, 1);
  for (let i = 0; i < cases.length; i++) {
    await page.selectOption('#case-select', String(i));
    await page.waitForFunction(() => document.body.dataset.state === 'ready');
    assert.equal(await page.locator('body').getAttribute('data-match'), 'true', cases[i].name);
  }
  const notices = await page.locator('footer a').evaluate(async a => (await fetch(a.href)).text());
  assert.equal(notices, await fs.readFile(path.join(dist,'NOTICES.txt'), 'utf8'));
  assert.deepEqual(issues, []);
  await context.close();
  const bytes = await fs.readFile(file);
  return {offlineFromStart:true, cases:cases.length, bytes:bytes.length, sha256:sha256(bytes)};
}

async function verify() {
  const cases = JSON.parse(await fs.readFile(path.join(evidence,'reference.json')));
  const sweep = JSON.parse(await fs.readFile(path.join(evidence,'sweep.json')));
  const requests = [], issues = [];
  const server = http.createServer(async (req, res) => {
    const file = req.url.split('?')[0].slice(base.length) || 'index.html';
    if (!req.url.startsWith(base) || !/^(assets\/)?[\w-]+\.(html|wasm|js|json|css|txt)$/.test(file)) {
      issues.push('Unexpected URL ' + req.url);
      return res.writeHead(404).end();
    }
    try {
      requests.push(file);
      const body = await fs.readFile(path.join(dist, file));
      res.writeHead(200, {'Content-Type': mime[path.extname(file)], 'Cache-Control':'no-store'}).end(body);
    } catch (err) {
      issues.push(err.message);
      res.writeHead(404).end();
    }
  });
  await new Promise((resolve,reject) => server.once('error', reject).listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:' + server.address().port + base;
  let browser;
  try {
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
    const context = await browser.newContext({viewport:{width:1360,height:870}, serviceWorkers:'block'});
    let offline = false;
    await context.route('**/*', route => {
      if (!offline && route.request().url().startsWith(url)) return route.continue();
      issues.push('Unexpected network ' + route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', err => issues.push(err.message));
    page.on('console', msg => {if (msg.type() === 'error') console.error(msg.text());});
    const state = async () => {
      await page.waitForFunction(() => ['ready','failed'].includes(document.body.dataset.state));
      const result = await page.evaluate(() => ({
        status: document.body.dataset.state, match:document.body.dataset.match,
        error:document.getElementById('failure').textContent,
      }));
      assert.equal(result.status, 'ready', result.error);
      assert.equal(result.match, 'true');
    };
    await page.goto(url + '?qa');
    await state();
    assert.equal(await page.locator('#case-select').inputValue(), String(cases.findIndex(c => c.name === 'figure')));
    assert.equal(await page.evaluate(() => !!window.carveQA), true);
    assert.equal(page.workers().length, 1);
    const count = requests.length;
    offline = true;
    await context.setOffline(true);
    assert.equal(await page.evaluate(() => navigator.onLine), false);

    const report = await page.evaluate(async () => {
      const { run, cases, initialBytes, initMs, coldMs, execute } = window.carveQA;
      const samples = [];
      for (let i = 0; i < cases.length; ++i) {
        const baseline = await run(i);
        const runs = [];
        for (let n = 0; n < 30; ++n) {
          const r = await run(i);
          if (!r.match || !baseline.match || JSON.stringify(r.actual) !== JSON.stringify(baseline.actual)) {
            throw Error('Nonmatching output: ' + cases[i].name);
          }
          runs.push(r);
        }
        const mean = key => Number((runs.reduce((a,b) => a + b[key], 0) / runs.length).toFixed(4));
        samples.push({
          name: cases[i].name, actual: baseline.actual,
          computeMs:mean('computeMs'), roundTripMs:mean('roundTripMs'),
          messagingMs:Number((mean('roundTripMs') - mean('computeMs')).toFixed(4)),
          inputBytes: baseline.inputBytes, outputBytes: baseline.outputBytes,
          memoryBytes: Math.max(...runs.map(r => r.memoryBytes)),
          growthBytes: runs.at(-1).memoryBytes - baseline.memoryBytes,
        });
      }
      const input = cases[0].input;
      const guards = [];
      for (const bad of [
        { size:[128,128,128] }, {origin:[2147483647,0,0]}, {palette:0}, {cellsPerPixel:2},
        {views:input.views.map(v => ({...v, depth:true}))}
      ]) {
        const {actual} = await execute({...input, ...bad});
        if (!actual.error) throw Error('Unexpectedly accepted invalid input');
        guards.push(actual.error);
      }
      // A same-count, one-slot mutation must fail even if all aggregate metrics agree.
      const altered = structuredClone(input);
      altered.palette = 8;
      const saved = cases[0].input;
      cases[0].input = altered;
      const mismatch = await run(0);
      cases[0].input = saved;
      if (mismatch.match || mismatch.actual.cells[0][3] !== 8 || !(await run(0)).match) {
        throw Error('Parity control failed');
      }
      return {coldMs, initMs, initialBytes, repeats:30, samples, guards, mismatchDetected:true};
    });
    const extra = await page.evaluate(async inputs => {
      const results = [];
      for (const input of inputs) results.push((await window.carveQA.execute(input)).actual);
      return results;
    }, sweep.map(c => c.input));
    assert.equal(extra.length, 50);
    extra.forEach((actual, i) => assert.deepEqual(actual, sweep[i].expected, sweep[i].name));
    report.sweep = {matches:extra.length, nonempty:extra.filter(r => r.cells.length).length,
      sha256:sha256(JSON.stringify(extra))};
    for (const [i, sample] of report.samples.entries()) {
      assert.deepEqual(sample.actual, cases[i].expected);
      sample.cells = sample.actual.cells?.length ?? null;
      sample.outputSha256 = sha256(JSON.stringify(sample.actual));
      delete sample.actual;
      await page.selectOption('#case-select', String(i));
      await state();
      assert.equal(await page.locator('#masks figure').count(), cases[i].input.views.length);
    }
    await page.locator('#run').click();
    await state();
    const imageData = () => page.locator('#voxel-view').evaluate(canvas => canvas.toDataURL());
    const initial = await imageData();
    await page.locator('#right').click();
    await page.waitForFunction(old => document.querySelector('#voxel-view').toDataURL() !== old, initial);
    await page.locator('#reset').click();
    await page.waitForFunction(old => document.querySelector('#voxel-view').toDataURL() === old, initial);
    for (const [name, width, height] of [['desktop',1360,870],['mobile',390,844]]) {
      await page.setViewportSize({width, height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' overflow');
      await page.screenshot({path:path.join(evidence, name + '.png'), fullPage:true});
    }
    assert.equal(requests.length, count);
    assert.deepEqual(issues, []);
    const wasm = requests.filter(f => f.endsWith('.wasm'));
    assert.equal(wasm.length, 1);
    const data = await fs.readFile(path.join(dist, wasm[0]));
    const result = {timestamp:new Date().toISOString(), chromium:browser.version(), platform:os.platform(),
      arch:os.arch(), cpu:os.cpus()[0]?.model, wasmBytes:data.length, wasmGzipBytes:gzipSync(data).length,
      wasmSha256:sha256(data), requests, networkAfterLoad:0,
      portable:await checkPortable(browser, cases), ...report};
    await fs.writeFile(path.join(evidence,'browser.json'),JSON.stringify(result,null,2)+'\n');
    console.log(JSON.stringify(result,null,2));
  } finally {
    await browser?.close();
    server.close();
  }
}
verify().catch(error => {console.error(error); process.exitCode = 1;});
