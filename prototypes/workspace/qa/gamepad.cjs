// Synthetic input only. No physical controller or platform permission required.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');

async function check(browser){
  const page=await browser.newPage({offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4000);
  await page.addInitScript(()=>{
    window.pad={connected:true,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad,null]});
  });
  await page.goto((pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href)+'#kestrel');
  const view=page.locator('[data-view=viewport]');
  const zoom=view.locator('output');
  const button=name=>page.getByRole('button',{name,exact:true});
  async function pulse(input,value=1){
    await page.evaluate(async({input,value})=>{
      const set=n=>{
        if(typeof input==='string')pad.axes[Number(input)]=n;
        else pad.buttons[input].pressed=!!n;
      };
      const frames=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())));
      set(value);await frames();set(0);await frames();
    },{input,value});
  }
  await view.waitFor();
  await pulse(7);
  assert.equal(await zoom.innerText(),'100%');
  await page.keyboard.press('Control+,');
  const settings=page.getByRole('dialog',{name:'Settings'});
  await settings.getByLabel('Input profile').selectOption('Gamepad');
  await pulse(7);
  await button('Cancel').click();
  await pulse(7);
  assert.equal(await zoom.innerText(),'100%');
  await page.keyboard.press('Control+,');
  assert.equal(await settings.getByLabel('Input profile').inputValue(),'Default');
  await settings.getByLabel('Input profile').selectOption('Gamepad');
  await button('Apply').click();
  await settings.waitFor({state:'hidden'});
  assert.equal(await zoom.innerText(),'100%');
  await pulse(7);
  assert.equal(await zoom.innerText(),'117%');
  await pulse('0',.2);
  assert.equal(await view.getAttribute('data-ghost'),'');
  await pulse('0',.9);
  assert.equal(await view.getAttribute('data-ghost'),'17,10,24');
  await pulse(10);
  assert.equal(await view.getAttribute('data-cursor'),'17,10,24');
  await pulse(14);
  assert.equal(await view.getAttribute('data-ghost'),'16,10,24');
  await pulse(9);
  const line=page.getByRole('combobox',{name:'Command input'});
  await line.waitFor();
  assert(await line.evaluate(el=>el===document.activeElement));
  await pulse(6);
  await page.keyboard.press('Escape');
  await line.waitFor({state:'hidden'});
  assert.equal(await zoom.innerText(),'117%');
  await page.evaluate(()=>{pad.connected=false;});
  await pulse(6);
  assert.equal(await zoom.innerText(),'117%');
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Simulated gamepad input, dead zone, focus and disconnect passed in',browser.version());
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
