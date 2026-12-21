// Compare the live four-view preview, pointer edits and CLI results with exported cells.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons,showPanel}=require('./ui.cjs');

async function check(browser){
  let page;
  const errors=[];
  const button=name=>page.getByRole('button',{name,exact:true});
  const mode=()=>page.getByLabel('Erase mode',{exact:true});
  const operation=()=>page.getByLabel('Operation',{exact:true});
  const chosen=select=>select.locator('option:checked').innerText();
  const choices=select=>select.locator('option').allTextContents();
  const frame=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  async function command(...lines){
    for(const line of lines){
      await page.keyboard.press('/');
      const input=page.getByRole('combobox',{name:'Command input'});
      await input.fill(line);
      await input.press('Enter');
      await input.waitFor({state:'hidden'});
    }
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function expectCells(expected){
    const {cells}=await snapshot();
    assert.deepEqual(cells.sort(),[...expected].sort());
  }
  async function undo(){
    await button('Undo').click();
    assert(await button('Undo').isDisabled(),'A single edit should take one undo step');
    await expectCells(base);
  }
  async function start(){
    await page?.close();
    page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(6000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
    await enableButtons(page);
    const {palette,names}=await snapshot();
    const project={format:'spritejank-project',version:2,type:'voxel',name:'Erase',size:[9,9,9],
      palette,names,refs:[],blocked:false,example:null,label:'Open shape',base,edits:[]};
    await button('File').click();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('menuitem',{name:/^Open…/}).click()]);
    await chooser.setFiles({name:'erase.spritejank.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.workbench[aria-busy=false]').waitFor();
    await page.getByLabel('Camera angle').selectOption('Top');
  }

  // A C-shaped cluster extends into the next layer. The centre only touches
  // diagonally. At right, mirrored seeds can land on two different colours.
  const a=[2,4,4,3],b=[2,3,4,3],c=[3,3,4,3],d=[2,5,4,3],e=[3,5,4,3];
  const raised=[2,5,5,3],centre=[4,4,4,3],other=[6,3,4,3],mirror=[6,4,4,4];
  const cluster=[a,b,c,d,e,raised],base=[...cluster,centre,other,mirror];

  await start();
  await button('Erase').click();
  assert.deepEqual(await choices(mode()),['Brush','Line','Rectangle','Connected colour','Matching colour']);
  assert.equal(await chosen(mode()),'Brush');
  await mode().selectOption({label:'Connected colour'});
  await command('mirror x on','voxel erase 2 4 4');
  await expectCells([centre,other,mirror]);
  await undo();
  await button('Redo').click();
  await expectCells([centre,other,mirror]);
  await undo();
  await command('voxel erase 2 3 4');
  await expectCells([centre,mirror]);
  await undo();
  await command('mirror x off','erase matching','voxel erase 4 4 4');
  await expectCells([mirror]);
  await undo();
  await button('Erase').click();
  assert.equal(await chosen(mode()),'Brush');

  // Flood traversal cannot cross the unselected bridge between c and e.
  await start();
  await command('slice z 4','select box 3 3 4 3 5 4','erase connected','voxel erase 3 3 4');
  await expectCells(base.filter(p=>p!==c));
  await undo();
  // Undo also restores the mask. Sampling outside it must be harmless.
  await command('erase matching','voxel erase 2 4 4');
  assert(await button('Undo').isDisabled());
  await command('voxel erase 3 3 4');
  await expectCells(base.filter(p=>p!==c&&p!==e));
  await undo();
  await command('selection clear','erase matching','voxel erase 2 4 4');
  await expectCells([raised,mirror]);
  await undo();
  await command('erase line','voxel erase 0 0 4','voxel erase 1 1 4');
  assert(await button('Undo').isDisabled(),'Erasing empty space should not change history');
  await command('voxel erase 2 4 4','voxel erase 6 4 4');
  await expectCells([b,c,d,e,raised,other]);
  await undo();

  await start();
  await command('slice z 4','colour 10','line paint','voxel line 2 4 4','voxel line 6 4 4');
  assert.equal(await chosen(operation()),'Paint');
  await expectCells(base.map(([x,y,z,slot])=>[x,y,z,y===4?10:slot]));
  await undo();
  await button('Rectangle').click();
  assert.deepEqual(await choices(operation()),['Add','Paint','Erase']);
  assert.equal(await chosen(operation()),'Add');
  await operation().selectOption({label:'Erase'});
  await command('voxel rectangle 2 3 4','voxel rectangle 4 5 4');
  await expectCells([raised,other,mirror]);
  await undo();
  await command('erase rectangle','voxel erase 2 3 4','voxel erase 4 5 4');
  await expectCells([raised,other,mirror]);
  await undo();
  await button('Fill').click();
  assert.deepEqual(await choices(operation()),['Paint','Erase']);
  assert.equal(await chosen(operation()),'Paint');
  await command('fill erase','voxel fill 2 4 4');
  await expectCells([raised,centre,other,mirror]);
  await undo();

  // Verify a real destructive preview in every canvas, beyond its text label.
  await start();
  await page.getByRole('tab',{name:'Four views'}).click();
  const panels=page.locator('[data-view]');
  await panels.nth(3).locator('canvas.space').waitFor();
  const top=panels.filter({has:page.locator('option:checked[value=Top]')}).locator('canvas.space');
  await showPanel(page,'Ghost Voxel');
  await command('cursor 0 0 0','erase matching');
  async function reds(){
    await frame();
    return panels.locator('canvas.space').evaluateAll(canvases=>canvases.map(canvas=>{
      const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
      let count=0;
      for(let i=0;i<data.length;i+=4)if(data[i]>150&&data[i]-data[i+1]>75&&data[i+2]>data[i+1])count++;
      return count;
    }));
  }
  const before=await reds();
  assert.equal(before.length,4);
  await top.hover();
  const after=await reds();
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.dataset.ghost)),Array(4).fill('4,4,4'));
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.dataset.operation)),Array(4).fill('erase'));
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.dataset.affected)),Array(4).fill('8'));
  assert(after.every((count,i)=>count>before[i]),'Red erase preview expected on each canvas');
  assert.match(await page.locator('.target-info p').innerText(),/\b8 voxels\b/);
  assert(await button('Undo').isDisabled(),'Preview alone must leave history untouched');
  await top.click();
  await expectCells([mirror]);
  await undo();
  await command('erase connected','ghost at 2 4 4');
  assert.deepEqual(await panels.evaluateAll(els=>els.map(el=>el.dataset.affected)),Array(4).fill('6'));
  assert(await button('Undo').isDisabled());
  await command('ghost apply');
  await expectCells([centre,other,mirror]);
  await undo();

  // Replay a destructive colour action after switching back to the brush.
  await start();
  await command('erase connected','voxel erase 2 4 4');
  await undo();
  await showPanel(page,'Command History');
  const history=page.getByRole('region',{name:'Command History'});
  for(const label of ['erase connected','voxel erase 2 4 4'])
    await history.getByLabel('Record '+label,{exact:true}).check();
  await history.getByLabel('Macro name').fill('Cut');
  await history.getByRole('button',{name:'Save as macro'}).click();
  await button('Close Command History').click();
  await command('erase brush','@Cut');
  await page.getByText('Ran Cut.',{exact:true}).waitFor();
  await expectCells([centre,other,mirror]);
  await undo();
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Erase modes, geometry operations, four-view preview and scoped edits passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
