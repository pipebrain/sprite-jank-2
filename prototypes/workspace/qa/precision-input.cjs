// Exercise contextual movement, exact keypad entry and controller navigation.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs/promises');
const {enableButtons}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    window.pad={connected:true,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const view=page.locator('[data-view=viewport]');
  const focus=()=>view.locator('canvas.space').focus();
  const key=k=>page.keyboard.press(k);
  const data=name=>view.getAttribute('data-'+name);
  async function cmd(line){
    await key('/');
    const f=page.getByRole('combobox',{name:'Command input'});
    await f.fill(line);await f.press('Enter');await f.waitFor({state:'hidden'});
  }
  async function pulse(index){
    await page.evaluate(async i=>{
      const tick=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      pad.buttons[i].pressed=true;await tick();
      pad.buttons[i].pressed=false;await tick();
    },index);
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8')).cells.sort();
  }
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  await view.getByLabel('Camera angle').selectOption('Front');
  const original=await snapshot();
  const shifted=n=>original.map(c=>c.slice(0,3).join()==='4,4,4'?[4+n,4,4,c[3]]:c).sort();
  await focus();await key('m');
  assert.equal(await data('select-mode'),'box');
  await cmd('ghost at 7 4 8');await focus();await key('Enter');
  await key('ArrowRight');await key('ArrowUp');await key('Enter');
  assert.equal(await data('selection'),'4');
  await cmd('select through on');await cmd('select marquee 7 4 8 8 4 9');
  assert.equal(await data('selection'),'64');
  await cmd('select through off');
  await cmd('select cube 4 4 4 1 1 1');
  await focus();await key('Shift+m');
  assert.equal(await data('tool'),'move');
  await key('ArrowLeft');
  assert.equal(await data('transform'),'move');
  assert.equal(await data('invalid'),'');
  assert(await button('Undo').isDisabled());
  await key('Escape');
  assert.equal(await data('transform'),'');
  assert.equal(await data('selection'),'1');
  await key('Shift+ArrowLeft');
  await key('Enter');
  assert.deepEqual(await snapshot(),shifted(-4));
  await button('Undo').click();await focus();
  await key('Tab');
  assert.equal(await data('handle-focus'),'y');
  await key('ArrowDown');await key('Enter');
  assert.deepEqual(await snapshot(),original.map(c=>c.slice(0,3).join()==='4,4,4'?[4,3,4,c[3]]:c).sort());
  await button('Undo').click();await focus();await key('Shift+m');
  await key('-');await key('2');
  const pad=page.getByRole('dialog',{name:'Precise value'});
  assert.equal(await pad.locator('output').innerText(),'-2');
  await key('Enter');await pad.waitFor({state:'hidden'});
  assert.equal(await data('transform'),'move');
  await key('Enter');
  assert.deepEqual(await snapshot(),shifted(-2));
  await button('Undo').click();await focus();
  await key('Shift+r');assert.equal(await data('tool'),'rotate');
  await key('ArrowRight');assert.equal(await data('transform'),'rotate');
  await key('Escape');await key('Escape');
  assert.equal(await data('selection'),'0');
  // Scale input is always an absolute number of voxels, even when the
  // current preview came from a multiplier. Only in-plane handles cycle.
  const extent=axis=>page.getByRole('spinbutton',{name:'Size '+axis,exact:true}).inputValue();
  await cmd('select cube 17 4 4 3 1 1');await focus();await key('Shift+s');
  await key('ArrowRight');assert.equal(await extent('X'),'4');
  await key('ArrowLeft');await key('ArrowLeft');assert.equal(await extent('X'),'2');
  await cmd('scale x 2');await focus();await key('ArrowLeft');assert.equal(await extent('X'),'5');
  await key('0');await key('Enter');assert.match(await pad.innerText(),/at least one/);
  await key('Backspace');await key('4');await key('Enter');assert.equal(await extent('X'),'4');
  await key('Enter');
  const last=original.find(c=>c.slice(0,3).join()==='19,4,4');
  assert.deepEqual(await snapshot(),[...original,[20,4,4,last[3]]].sort());
  await button('Undo').click();
  await cmd('slice x 4');await cmd('select cube 4 4 4 1 3 1');await cmd('tool scale');await focus();
  assert.equal(await data('handle-focus'),'y');
  await key('Tab');assert.equal(await data('handle-focus'),'z');
  await key('Tab');assert.equal(await data('handle-focus'),'y');
  await key('ArrowDown');assert.equal(await extent('Y'),'2');
  assert.equal(await data('invalid'),'');
  await key('Escape');await key('Escape');await cmd('slice off');await focus();
  await key('Control+,');
  const settings=page.getByRole('dialog',{name:'Settings'});
  await settings.getByLabel('Input profile').selectOption('Gamepad');
  await button('Apply').click();await settings.waitFor({state:'hidden'});
  await focus();await pulse(11);
  assert.equal(await data('select-mode'),'box');
  await pulse(2);
  assert(await page.getByLabel('Select through').isChecked());
  await pulse(3);
  assert.equal(await page.getByLabel('Selection operation').inputValue(),'add');
  await cmd('selection operation replace');await cmd('select through off');
  await cmd('select cube 4 4 4 1 1 1');await focus();
  await pulse(11);assert.equal(await data('tool'),'move');
  await pulse(14);assert.equal(await data('transform'),'move');
  await pulse(1);assert.equal(await data('selection'),'1');
  await pulse(4);assert.equal(await data('transform'),'move');
  await pulse(1);
  await pulse(2);await pad.waitFor();
  // Start on Use. Left twice and up selects ±, then up and right selects 2.
  for(const n of [14,14,12,0,12,15,0])await pulse(n);
  assert.equal(await pad.locator('output').innerText(),'-2');
  for(const n of [13,13,15,0])await pulse(n);
  await pad.waitFor({state:'hidden'});
  await pulse(0);
  assert.deepEqual(await snapshot(),shifted(-2));
  await button('Undo').click();await focus();
  await pulse(3);assert.equal(await data('handle-focus'),'y');
  await pulse(6);assert.equal(await data('transform-target'),'selection');
  await pulse(13);await pulse(0);
  assert.deepEqual(await snapshot(),original);
  await cmd('select cube 17 4 4 3 1 1');await cmd('tool scale');await focus();
  await pulse(15);assert.equal(await extent('X'),'4');
  await pulse(6);assert.equal(await data('transform-target'),'voxels');
  assert.equal(await extent('X'),'4');
  await pulse(14);await pulse(14);assert.equal(await extent('X'),'2');
  await pulse(0);assert.equal(await data('selection'),'2');
  await button('Undo').click();assert.deepEqual(await snapshot(),original);
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{await check(browser);console.log('Precision keyboard, controller, keypad and selection-only edits passed in',browser.version());}
  finally{await browser.close();}
})().catch(error=>{console.error(error.message.slice(0,650),error.stack.split('\n').filter(s=>s.includes('precision-input.cjs')).join('\n'));process.exitCode=1;});
