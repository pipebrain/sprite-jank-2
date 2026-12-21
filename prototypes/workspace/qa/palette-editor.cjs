// File dialogs, swatch edits and generated image guides in the offline app.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons,showPanel}=require('./ui.cjs');

async function check(browser){
  const page=await browser.newPage({offline:true,hasTouch:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(7000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    window.showOpenFilePicker=window.showSaveFilePicker=undefined;
    localStorage.setItem('spritejank.commands.v1',JSON.stringify({macros:[
      {name:'Wide',lines:['palette preset doom','colour 256','voxel add 1 2 3']},
      {name:'Narrow',lines:['palette preset kestrel','colour 256','voxel add 2 3 4']}
    ]}));
  });
  const button=(name,scope=page)=>scope.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  const editor=page.getByRole('dialog',{name:'Project Palette'});
  const source=editor.getByLabel('Palette source');
  const swatches=editor.getByLabel('Palette swatches').getByRole('button');
  const open=()=>button('Edit project palette').click();
  const apply=()=>button('Apply',editor).click();
  const file=async(...items)=>{
    await button('File').click();
    for(const name of items)await page.getByRole('menuitem',{name}).click();
  };
  async function command(line){
    await page.keyboard.press('/');
    const field=page.getByRole('combobox',{name:'Command input'});
    await field.fill(line);await field.press('Enter');
    await field.waitFor({state:'hidden'});
  }
  async function download(action){
    const [d]=await Promise.all([page.waitForEvent('download'),action()]);
    return {name:d.suggestedFilename(),buffer:await fs.readFile(await d.path()),mimeType:'application/octet-stream'};
  }
  const snapshot=async()=>JSON.parse((await download(()=>button('Export JSON').click())).buffer);
  const upload=async data=>{
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),button('Import…',editor).click()]);
    await chooser.setFiles(data);
  };
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await enableButtons(page);
  const original=await snapshot();
  await command('@Wide');
  await page.getByText('Ran Wide.',{exact:true}).waitFor();
  assert.deepEqual((await snapshot()).edits,[[1,2,3,256]]);
  await command('@Narrow');
  await page.getByText(/Step 2 · Choose a palette/).waitFor();
  assert.equal((await snapshot()).edits.length,1);
  for(let i=0;i<3;i++)await button('Undo').click();
  assert.deepEqual(await snapshot(),original);
  await command('colour 8');
  await open();
  assert.equal(await swatches.count(),12);
  await editor.getByLabel('Hex').fill('#12');
  assert(await button('Apply',editor).isDisabled());
  await editor.getByLabel('Hex').fill('#1245AB');
  await editor.getByLabel('Name',{exact:true}).fill('Blue metal');
  await apply();
  const recoloured=await snapshot();
  assert.deepEqual(recoloured.cells,original.cells);
  assert.equal(recoloured.palette[8],'#1245AB');
  assert.equal(recoloured.names[8],'Blue metal');
  const frame=await download(()=>command('export sprite 16 16 front palette'));
  const rgb=await page.evaluate(async url=>{
    const image=new Image();image.src=url;await image.decode();
    const c=document.createElement('canvas'),ctx=c.getContext('2d');
    ctx.drawImage(image,0,0);
    return Array.from(ctx.getImageData(8,8,1,1).data);
  },'data:image/png;base64,'+frame.buffer.toString('base64'));
  assert.deepEqual(rgb,[18,69,171,255]);
  await button('Undo').click();assert.deepEqual(await snapshot(),original);
  await button('Redo').click();assert.deepEqual(await snapshot(),recoloured);
  await open();
  await button('Add swatch',editor).click();
  assert.equal(await swatches.count(),13);
  await button('Remove swatch',editor).click();
  assert.equal(await swatches.count(),12);
  await source.selectOption('doom');
  assert.equal(await swatches.count(),256);
  const lmp=await download(()=>button('LMP',editor).click());
  assert.equal(lmp.buffer.length,768);
  const gpl=await download(()=>button('GPL',editor).click());
  assert.match(gpl.buffer.toString(),/^GIMP Palette/);
  await button('Cancel',editor).click();
  assert.deepEqual(await snapshot(),recoloured);
  await open();
  await upload({...gpl,buffer:Buffer.from('bad palette')});
  await editor.getByRole('alert').waitFor();
  await upload(gpl);
  await swatches.nth(255).waitFor();
  await apply();
  const doom=await snapshot();
  assert.equal(doom.palette.length,257);
  for(let i=0;i<256;i++)assert.equal(doom.palette[i+1].toLowerCase(),'#'+lmp.buffer.toString('hex',3*i,3*i+3));
  await command('colour 256');
  await command('tool add');
  await command('voxel add 1 2 3');
  await command('palette set 256 #ABCDEF Final shade');
  const last=await snapshot();
  assert.deepEqual(last.edits,[[1,2,3,256]]);
  assert.equal(last.palette[256],'#ABCDEF');
  assert.equal(last.names[256],'Final shade');

  const png={name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=3;c.height=1;
    const ctx=c.getContext('2d');ctx.fillStyle='#102030';ctx.fillRect(0,0,1,1);
    ctx.fillStyle='#FEDCBA';ctx.fillRect(1,0,1,1);
    return c.toDataURL().split(',')[1];
  }),'base64')};
  await file('Import Reference Image');
  await dialog.locator('input[type=file]').setInputFiles(png);
  await dialog.waitFor({state:'hidden'});
  const guided=await snapshot();
  const pixels=Buffer.from([16,32,48,255,254,220,186,255,0,0,0,0]);
  assert.deepEqual(Buffer.from(guided.refs[0].rgba,'base64'),pixels);
  await open();await source.selectOption('front');await apply();
  const extracted=await snapshot();
  assert.deepEqual(extracted.palette,['#00000000','#102030','#FEDCBA']);
  assert.deepEqual(extracted.refs[0].slots,[1,2,0]);
  assert.equal(extracted.refs[0].rgba,guided.refs[0].rgba);
  assert.equal(extracted.cells.length,guided.cells.length);
  await button('Undo').click();assert.deepEqual(await snapshot(),guided);
  await open();
  await upload([png,{...png,name:'second-frame.png'}]);
  await editor.getByText('2 PNGs',{exact:true}).waitFor();
  await editor.getByText('2 colours',{exact:true}).waitFor();
  await apply();assert.deepEqual(await snapshot(),extracted);
  await button('Undo').click();
  await command('colour 256');
  await showPanel(page,'Alignment');
  await button('Edit mask').click();
  const canvas=dialog.getByLabel('Mask pixels');
  const bounds=await canvas.boundingBox();
  await canvas.click({position:{x:bounds.width*5/6,y:bounds.height/2}});
  await button('Apply mask').click();
  const edited=await snapshot();
  assert.equal(edited.refs[0].slots[2],256);
  pixels.set([171,205,239,255],8);
  assert.deepEqual(Buffer.from(edited.refs[0].rgba,'base64'),pixels);
  await file(/^Save As/);
  await dialog.getByLabel('Project name').fill('Palette test');
  const saved=await download(()=>button('Save',dialog).click());
  await file(/^New…/);await button('Create').click();
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),file(/^Open…/)]);
  await picker.setFiles(saved);
  await page.getByText('Palette test',{exact:true}).first().waitFor();
  const reopened=await snapshot();
  assert.deepEqual(reopened.refs,edited.refs);
  assert.deepEqual(reopened.palette,edited.palette);
  assert.deepEqual(reopened.cells,edited.cells);
  await command('palette extract front');
  assert.equal((await snapshot()).palette.length,4);
  await button('Undo').click();
  await file('Examples','Kestrel');
  await page.getByTestId('count').filter({hasText:'8,321'}).waitFor();
  await dialog.waitFor({state:'hidden'});
  await command('palette');
  await source.selectOption('doom');
  assert(await button('Apply',editor).isDisabled());
  await editor.getByRole('checkbox').check();await apply();
  assert.equal((await snapshot()).example,null);
  await button('Undo').click();assert.equal((await snapshot()).example,'kestrel');
  await page.setViewportSize({width:390,height:760});
  await button('Menu').tap();
  await page.getByRole('menuitem',{name:/Project Palette/}).tap();
  await source.selectOption('doom');
  await swatches.last().tap();
  assert.equal(await swatches.last().getAttribute('aria-pressed'),'true');
  assert(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth));
  await button('Cancel',editor).tap();
  assert.deepEqual(errors,[]);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Palette editing, PLAYPAL, PNG extraction, guide masks, save/load and touch passed in',browser.version());
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
