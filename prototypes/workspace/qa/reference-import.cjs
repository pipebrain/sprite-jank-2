// Exercise native-size guides from the starter without external sprite assets.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons,showPanel}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.showSaveFilePicker=window.showOpenFilePicker=undefined;
    window.pad={connected:true,buttons:Array.from({length:17},()=>({pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad]});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  const file=async(...items)=>{
    await button('File').click();
    for(const name of items)await page.getByRole('menuitem',{name}).click();
  };
  async function download(trigger){
    const [result]=await Promise.all([page.waitForEvent('download'),trigger()]);
    return JSON.parse(await fs.readFile(await result.path(),'utf8'));
  }
  const snapshot=()=>download(()=>button('Export JSON').click());
  async function command(line){
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(line);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  }
  async function choose(index,width,height){
    await file('Import Reference Image');
    await dialog.getByLabel('Assign view').selectOption(String(index));
    const data=await page.evaluate(([w,h])=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d');ctx.fillStyle='#ff7426';
      ctx.fillRect(0,0,1,1);ctx.fillRect(w-1,h-1,1,1);
      return c.toDataURL().split(',')[1];
    },[width,height]);
    await dialog.locator('input[type=file]').setInputFiles({
      name:'guide.png',mimeType:'image/png',buffer:Buffer.from(data,'base64')
    });
  }

  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  const initial=await snapshot();
  await choose(0,513,1);
  assert.match(await dialog.getByRole('alert').innerText(),/512 × 512/);
  await button('Close').click();
  await choose(0,36,87);
  await dialog.getByText(/36 × 24 × 87/).waitFor();
  await button('Cancel').click();
  assert.deepEqual(await snapshot(),initial);
  assert(await button('Undo').isDisabled());

  await command('voxel add 23 5 7');
  await command('tool erase');
  await command('voxel erase 4 4 4');
  await command('cursor 7 8 9');
  const edited=await snapshot();
  assert.equal(edited.edits.length,2);
  await choose(0,36,87);
  await button('Grow grid and import').click();
  const front=await snapshot();
  assert.deepEqual(front.size,[36,24,87]);
  assert.deepEqual(front.cells,edited.cells);
  assert.deepEqual(front.edits,edited.edits);
  assert.equal(front.refs[0].slots.filter(Boolean).length,2);
  assert.equal(await page.locator('.viewport').first().getAttribute('data-cursor'),'7,8,9');
  await button('Undo').click();
  assert.deepEqual(await snapshot(),edited);
  await button('Redo').click();
  assert.deepEqual(await snapshot(),front);

  // Both history directions are available. A single gamepad poll can issue
  // Undo and Redo before React renders the grid between them.
  await command('voxel erase 5 5 5');
  await button('Undo').click();
  await page.keyboard.press('Control+,');
  await dialog.getByLabel('Input profile').selectOption('Gamepad');
  await button('Apply').click();
  await dialog.waitFor({state:'hidden'});
  await page.evaluate(async()=>{
    for(const pressed of [true,false]){
      pad.buttons[2].pressed=pad.buttons[3].pressed=pressed;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    }
  });
  assert.deepEqual((await snapshot()).size,front.size);

  await choose(1,51,72);
  await button('Grow grid and import').click();
  const side=await snapshot();
  assert.deepEqual(side.size,[36,51,87]);
  assert.deepEqual(side.cells,edited.cells);
  assert.deepEqual(side.refs[0],front.refs[0]);
  await command('cursor 35 50 86');
  await showPanel(page,'Undo History');
  await page.locator('.step-list button').first().click();
  assert.deepEqual(await snapshot(),initial);
  assert.equal(await page.locator('.viewport').first().getAttribute('data-cursor'),'23,23,23');
  await page.locator('.step-list button').last().click();
  assert.deepEqual(await snapshot(),side);
  await file(/^Save As/);
  await dialog.getByLabel('Project name').fill('Expanded');
  const saved=await download(()=>button('Save').click());
  assert.deepEqual(saved.refs,side.refs);
  assert.deepEqual(saved.edits,side.edits);

  // The unchanged depth would exceed the budget. A new project can use
  // eight layers instead. Cancel the unsaved-changes prompt once first.
  await command('voxel erase 5 5 5');
  const dirty=await snapshot();
  await choose(2,512,512);
  await dialog.getByText(/2,097,152/).waitFor();
  assert.equal(await button('Grow grid and import').count(),0);
  await button('New project from PNG').click();
  await page.getByRole('dialog',{name:'Save changes?'}).waitFor();
  await button('Cancel').click();
  assert.deepEqual(await snapshot(),dirty);
  await choose(2,512,512);
  await button('New project from PNG').click();
  await button('Discard').click();
  const fresh=await snapshot();
  assert.deepEqual(fresh.size,[512,512,8]);
  assert.equal(fresh.cells.length,0);
  assert.equal(fresh.refs[2].slots.filter(Boolean).length,2);
  assert.equal(await page.locator('.project b').count(),1);

  await file('Examples','Kestrel');
  await button('Discard').click();
  const example=await snapshot();
  await choose(0,36,87);
  await dialog.getByText(/Kestrel reconstruction/).waitFor();
  assert.equal(await button('Grow grid and import').count(),0);
  await button('Cancel').click();
  assert.deepEqual(await snapshot(),example);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Reference grid growth, Undo, history jumps, new projects and Kestrel passed in',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
