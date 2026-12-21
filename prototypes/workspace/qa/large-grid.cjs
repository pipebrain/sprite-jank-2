// Exercise the maximum custom grid through the offline workspace, including
// the last address in the file and a full-size, uncompressed Top guide.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {crc32,deflateSync}=require('node:zlib');
const {chromium}=require('playwright');

function topGuide(){
  function word(n){
    const bytes=Buffer.alloc(4);
    bytes.writeUInt32BE(n);
    return bytes;
  }
  function chunk(type,bytes){
    const data=Buffer.concat([Buffer.from(type),bytes]);
    return Buffer.concat([word(bytes.length),data,word(crc32(data))]);
  }
  const header=Buffer.concat([word(512),word(512),Buffer.from([8,6,0,0,0])]);
  const stride=1+512*4,pixels=Buffer.alloc(stride*512);
  // Top projects X rightwards and Y upwards. Transparent elsewhere.
  pixels.writeUInt32BE(0xff7426ff,1+4*511);
  pixels.writeUInt32BE(0xff7426ff,1+stride*511);
  const buffer=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',header),chunk('IDAT',deflateSync(pixels,{level:0})),chunk('IEND',Buffer.alloc(0))]);
  assert(buffer.length>1024*1024,'Exercise an image above the previous 1 MiB file limit');
  return {name:'corners.png',mimeType:'image/png',buffer};
}

async function check(browser){
  const page=await browser.newPage({offline:true,acceptDownloads:true,viewport:{width:1440,height:900}});
  const errors=[];
  page.setDefaultTimeout(7000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
  const button=name=>page.getByRole('button',{name,exact:true});
  const dialog=page.getByRole('dialog');
  async function file(name){
    await button('File').click();
    await page.getByRole('menuitem',{name}).click();
  }
  async function count(n){
    await page.getByTestId('count').filter({hasText:new RegExp('^'+n+' voxel')}).waitFor();
  }
  async function command(line){
    await page.keyboard.press('/');
    const input=page.getByRole('combobox',{name:'Command input'});
    await input.fill(line);
    await input.press('Enter');
    await input.waitFor({state:'hidden'});
  }
  async function download(action){
    const [result]=await Promise.all([page.waitForEvent('download'),action()]);
    return {name:result.suggestedFilename(),mimeType:'application/json',buffer:await fs.readFile(await result.path())};
  }
  const dimensions=[512,512,8],corners=[[0,0,0,8],[511,511,7,8]];
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
  await page.locator('.workbench[aria-busy=false]').waitFor();
  await file(/^New…/);
  await button('Custom').click();
  const size=axis=>dialog.getByLabel('Size '+axis);
  const create=button('Create');
  await size('X').fill('513');
  assert(await create.isDisabled());
  assert.match(await dialog.getByRole('alert').innerText(),/1 to 512/);
  await size('X').fill('512');
  await size('Y').fill('512');
  await size('Z').fill('9');
  assert(await create.isDisabled());
  assert.match(await dialog.getByRole('alert').innerText(),/2,097,152/);
  await size('Z').fill('8');
  await create.click();
  await count(0);
  await command('voxel add 0 0 0');
  await command('voxel add 511 511 7');
  await count(2);

  await file('Import Reference Image');
  const assign=dialog.getByLabel('Assign view');
  await assign.selectOption({label:'Top · 512 × 512 px'});
  await dialog.locator('input[type=file]').setInputFiles(topGuide());
  await dialog.waitFor({state:'hidden'});
  await count(2);
  await file(/^Save As/);
  await dialog.getByLabel('Project name').fill('Wide grid');
  const project=await download(()=>button('Save').click());
  const saved=JSON.parse(project.buffer);
  assert.equal(project.name,'Wide grid.spritejank.json');
  assert.deepEqual(saved.size,dimensions);
  assert.deepEqual(saved.edits,corners);
  const guide=saved.refs[2];
  assert.deepEqual([guide.filename,guide.width,guide.height],['corners.png',512,512]);
  assert.equal(guide.slots.length,512*512);
  assert.equal(guide.slots[511],8);
  assert.equal(guide.slots[511*512],8);
  assert.equal(guide.slots.filter(Boolean).length,2);

  // Replace the active grid first so loading cannot reuse the old dimensions.
  await file(/^New…/);
  await button('Create').click();
  await count(0);
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),file(/^Open…/)]);
  await chooser.setFiles(project);
  await count(2);
  await command('tool erase');
  await command('voxel erase 511 511 7');
  await count(1);
  await command('history undo');
  await count(2);
  const snapshot=JSON.parse((await download(()=>file('Export JSON'))).buffer);
  assert.deepEqual(snapshot.size,dimensions);
  assert.deepEqual(snapshot.cells,corners);
  assert.deepEqual(snapshot.refs,saved.refs);
  const top=snapshot.metrics.masks.find(m=>m.view==='top');
  assert.deepEqual([top.hit,top.excess,top.missing],[2,0,0]);
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('512 × 512 × 8 grid, corner edits, PNG guide and file round trip passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
