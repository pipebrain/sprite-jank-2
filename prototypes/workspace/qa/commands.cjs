// Exercise command lookup, frozen viewport context, persistent macros and keyboard editing.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {showPanel}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5500);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url());});
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const press=key=>page.keyboard.press(key);
  const bar=page.getByRole('dialog',{name:'Omnibar'});
  const history=page.getByRole('region',{name:'Command History'});
  const macros=page.getByRole('region',{name:'Macros'});
  const field=bar.getByLabel('Search or type a command');
  const front=page.locator('[data-view=viewport-2]');
  const orbit=page.locator('[data-view=viewport]');
  const all=page.locator('[data-view]');
  const wait=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function open(){
    await press('Control+k');
    await field.waitFor();
  }
  async function command(text){
    if(!await bar.isVisible())await open();
    await field.fill(text);
    await field.press('Enter');
    await bar.waitFor({state:'hidden'});
    await wait();
  }
  async function shared(key,expected){
    await wait();
    assert.deepEqual(await all.evaluateAll((views,key)=>views.map(v=>v.dataset[key]),key),Array(4).fill(expected));
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await tab('Four views').click();
  await front.locator('canvas').hover();
  await open();
  assert.match(await bar.locator('.command-target').innerText(),/Viewport 2 · Front/);
  await page.mouse.move(3,3);
  await command('zoom 150');
  assert.equal(await front.locator('output').innerText(),'150%');
  assert.equal(await orbit.locator('output').innerText(),'100%');
  await command('view back');
  assert.equal(await front.locator('select').inputValue(),'Back');
  await command('view front');
  await command('tool add');
  await open();
  await field.fill('how do I change the brush size');
  await field.press('Tab');
  assert.equal(await field.inputValue(),'brush size ');
  await field.fill('brush size 2');
  await field.press('Enter');
  await bar.getByRole('alert').waitFor();
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'1');
  await command('brush size 3');
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'3');
  await command('mirror x on');
  assert.equal(await button('Mirror X').getAttribute('aria-pressed'),'true');
  await command('cursor 2 3 4');
  await shared('cursor','2,3,4');
  await open();
  await field.fill('cursor 100 0 0');
  await field.press('Enter');
  await bar.getByRole('alert').waitFor();
  await shared('cursor','2,3,4');
  await field.fill('brush size');
  await button('Star Brush size',bar).click();
  assert.equal(await bar.locator('.command-sections').count(),0);
  await button('Close omnibar',bar).click();
  await showPanel(page,'Command History');
  await button('Recall cursor 2 3 4',history).click();
  assert.equal(await field.inputValue(),'cursor 2 3 4');
  await button('Close omnibar',bar).click();
  // Select out of order. Saved commands must run chronologically.
  for(const label of ['cursor 2 3 4','brush size 3','mirror x on'])
    await history.getByLabel('Record '+label,{exact:true}).check();
  await history.getByLabel('Macro name').fill('Detail');
  await button('Save as macro',history).click();
  await history.getByLabel('Record brush size 3',{exact:true}).check();
  await history.getByLabel('Macro name').fill('Small');
  await button('Save as macro',history).click();
  await button('Clear command history',history).click();
  assert.equal(await history.getByRole('checkbox').count(),0);
  await button('Close Command History').click();
  await showPanel(page,'Macros');
  const detail=macros.getByRole('option',{name:'Run macro Detail'});
  assert.match(await detail.innerText(),/brush size 3 → mirror x on → cursor 2 3 4/);
  const filter=macros.getByLabel('Filter macros');
  await filter.fill('@small');
  assert.equal(await macros.getByRole('option').count(),1);
  await filter.press('Escape');
  await filter.press('ArrowDown');
  await filter.press('Enter');
  await page.getByText('Ran Small.',{exact:true}).waitFor();
  await button('Delete macro Small',macros).click();
  assert.equal(await macros.getByRole('option').count(),1);
  await button('Close Macros').click();
  assert.equal(await page.locator('.edits').innerText(),'0 edited');
  await page.reload();
  await front.waitFor();
  await open();
  assert.match(await bar.getByRole('option').first().innerText(),/Brush size/);
  await command('tool.add');
  await command('cursor 5 5 5');
  await command('@Detail');
  await page.getByText('Ran Detail.',{exact:true}).waitFor();
  await shared('cursor','2,3,4');
  assert.equal(await button('Mirror X').getAttribute('aria-pressed'),'true');
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'3');
  await command('mirror x off');
  await command('brush size 1');
  await command('controls');
  const settings=page.getByRole('dialog',{name:'Settings'});
  await page.getByLabel('Input profile').selectOption('Keyboard');
  await button('Apply',settings).click();
  await settings.waitFor({state:'hidden'});
  // Use the focused Front view to change X, Z, and hidden depth. Camera
  // navigation, the pointer and the persistent cursor must not move the ghost.
  await front.locator('canvas').focus();
  await press('ArrowRight');await press('ArrowUp');await press('PageUp');
  await shared('ghost','3,4,5');
  await shared('cursor','2,3,4');
  await press('Enter');
  await wait();
  assert.equal(await page.locator('.edits').innerText(),'1 edited');
  await press('p');
  await shared('cursor','3,4,5');
  await press('Tab');
  assert.notEqual(await page.evaluate(()=>document.activeElement.closest('[data-view]')?.dataset.view),'viewport-2');
  await press('Control+z');
  await wait();
  assert.equal(await page.locator('.edits').innerText(),'0 edited');
  await command('workspace new "Armour"');
  assert.equal(await tab('Armour').getAttribute('aria-selected'),'true');
  await command('workspace switch Four views');
  await command('panel console');
  const dock=page.locator('.command-ui.docked');
  await dock.waitFor();
  await dock.locator('input').fill('brush size 5');
  await dock.locator('input').press('Enter');
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'5');
  await dock.locator('input').press('ArrowUp');
  assert.equal(await dock.locator('input').inputValue(),'brush size 5');
  await dock.locator('input').fill('@det');
  await dock.locator('input').press('Tab');
  assert.equal(await dock.locator('input').inputValue(),'@Detail');
  await dock.locator('input').press('Enter');
  await page.getByText('Ran Detail.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Brush size',{exact:true}).inputValue(),'3');
  await button('Close Command Line').click();
  await page.setViewportSize({width:390,height:844});
  await page.locator('.compact').waitFor();
  await button('Menu').click();
  await page.getByRole('menuitem',{name:/^Search commands/}).click();
  await command('tool paint');
  assert.equal(await all.getAttribute('data-tool'),'paint');
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Search, CLI, command history, macros and keyboard editing passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
