// Exercise the public command language and compare the resulting file data.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {enableButtons,showPanel}=require('./ui.cjs');

async function check(browser){
  const errors=[];
  const a=[2,2,2,1],b=[3,2,2,4],c=[2,3,2,6],d=[2,2,3,8],e=[5,2,2,10],f=[6,4,4,2];
  const base=[a,b,c,d,e,f];
  const first='select box 2 2 2 2 2 2',second='select box 3 2 2 3 2 2';
  const cube='select cube 2 2 2 2 2 1';
  let page;
  const button=name=>page.getByRole('button',{name,exact:true});
  const input=()=>page.getByRole('combobox',{name:'Command input'});
  const notice=pattern=>page.locator('.command-notice').filter({hasText:pattern}).waitFor();
  const views=()=>page.locator('[data-view]');
  async function shared(field,value){
    // Undo restores the selection after the new document is visible.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    const values=await views().evaluateAll((views,name)=>views.map(v=>v.dataset[name]),field);
    assert.deepEqual(values,Array(4).fill(String(value)),'Shared '+field);
  }
  async function command(...lines){
    for(const line of lines){
      await page.keyboard.press('/');
      await input().fill(line);
      await input().press('Enter');
      await input().waitFor({state:'hidden'});
    }
  }
  async function snapshot(){
    const [file]=await Promise.all([page.waitForEvent('download'),button('Export JSON').click()]);
    return JSON.parse(await fs.readFile(await file.path(),'utf8'));
  }
  async function expectCells(expected){
    assert.deepEqual((await snapshot()).cells.sort(),[...expected].sort());
  }
  async function start(){
    await page?.close();
    page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{window.showSaveFilePicker=window.showOpenFilePicker=undefined;});
    await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href);
    await enableButtons(page);
    const {palette,names}=await snapshot();
    const project={format:'spritejank-project',version:2,type:'voxel',name:'Transform',size:[12,10,9],
      palette,names,refs:[],blocked:false,example:null,label:'Open transform',base,edits:[]};
    await button('File').click();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('menuitem',{name:/^Open…/}).click()]);
    await chooser.setFiles({name:'transform.spritejank.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
    await page.locator('.workbench[aria-busy=false]').waitFor();
    await page.getByRole('tab',{name:'Four views'}).click();
    await views().nth(3).locator('canvas.space').waitFor();
  }
  async function undo(){
    await button('Undo').click();
    assert(await button('Undo').isDisabled(),'One Apply must make exactly one undo step');
    await expectCells(base);
  }
  async function reject(text,pattern){
    await command(text);
    const message=await views().first().getAttribute('data-invalid');
    assert.match(message,pattern);
    await shared('invalid',message);
    await page.keyboard.press('/');
    await input().fill('transform apply');
    await input().press('Enter');
    await page.locator('.completions').getByRole('alert').filter({hasText:pattern}).waitFor();
    await input().press('Escape');
    await command('transform cancel');
    await shared('transform','');
    assert(await button('Undo').isDisabled());
    await expectCells(base);
  }

  // Inclusive endpoints and origin + dimensions have distinct syntax.
  await start();
  await command(cube,'selection info');
  await notice(/3 selected.*2 × 2 × 1/);
  await command('selection expand z+ 1');
  await shared('selection',3);
  await shared('transform','face');
  await command('transform apply','selection count');
  await notice(/4 selected/);
  await shared('selection',4);
  await command('selection shrink y- 1','transform apply','selection bounds');
  await notice(/XYZ 2, 3, 2 to 3, 3, 3/);
  await shared('selection',1);
  await command(cube,'selection move x 2','transform apply');
  await shared('selection',1);
  await command('selection resize 3 3 3','transform apply');
  await shared('selection',2);
  await command('selection operation add','select box 2 2 2 2 2 3');
  await shared('selection',4);
  await command('selection operation subtract',first);
  await shared('selection',3);
  await command('selection operation intersect','select box 2 2 2 5 2 3');
  await shared('selection',2);
  await command('selection operation replace',first);
  await shared('selection',1);
  assert(await button('Undo').isDisabled(),'Selection changes should leave the document untouched');
  await expectCells(base);

  // Preview is shared across cameras and does not change exported geometry.
  await command('move x 2','transform preview');
  await notice(/Move 2, 0, 0/);
  await shared('transform','move');
  await shared('transformTarget','voxels');
  await expectCells(base);
  await views().first().locator('canvas.space').focus();
  await page.keyboard.press('Escape');
  await shared('transform','');
  await shared('selection',1);
  await page.keyboard.press('Escape');
  await shared('selection',0);
  await command(first,'move 2 0 -1','transform apply');
  const moved=[[4,2,1,1],b,c,d,e,f];
  await expectCells(moved);
  await undo();
  await button('Redo').click();
  await expectCells(moved);
  await undo();
  await reject('move x 3',/unselected voxel/);
  await reject('move x -3',/outside the grid/);
  await command('slice z 2',first);
  await reject('move z 1',/slice/);

  await start();
  await command(cube,'rotate z 90','transform apply');
  await expectCells([[3,2,2,1],[3,3,2,4],[2,2,2,6],d,e,f]);
  await undo();
  await command(second,'extrude z+ 2','transform apply');
  const pull=[...base,[3,2,3,4],[3,2,4,4]];
  await expectCells(pull);
  await shared('selection',3);
  await command('extrude z+ -1','transform apply');
  await expectCells(pull.slice(0,-1));
  await shared('selection',2);
  await button('Undo').click();
  await shared('selection',3);
  await undo();
  await shared('selection',1);
  await command('scale x 2','transform apply');
  await expectCells([...base,[4,2,2,4]]);
  await undo();
  await command('scale 2','transform apply');
  const scaled=[a,c,d,e,f];
  for(const x of [3,4])for(const y of [2,3])for(const z of [2,3])scaled.push([x,y,z,4]);
  await expectCells(scaled);
  await undo();

  // Scale works on material only. The midpoint of the two-colour source
  // resolves to the higher X cell for both the 3-wide and 1-wide result.
  await start();
  const pair='select cube 2 2 2 2 1 1';
  await command(pair,'scale by x 1','transform preview');
  await notice(/Scale to 3 × 1 × 1/);
  await shared('transformTarget','voxels');
  await shared('transform','scale');
  await expectCells(base);
  await page.keyboard.press('/');
  await input().fill('transform target selection');await input().press('Enter');
  await page.locator('.completions').getByRole('alert').filter({hasText:/Cube Select/}).waitFor();
  await input().press('Escape');
  await shared('transformTarget','voxels');
  await page.keyboard.press('/');
  await input().fill('selection scale 2');
  await page.locator('.completions').getByRole('alert').filter({hasText:/No matching command/}).waitFor();
  await input().press('Escape');
  await command('transform apply');
  await expectCells([...base,[4,2,2,4]]);
  await undo();
  await command('scale size 1 1 1','transform apply');
  await expectCells([[2,2,2,4],c,d,e,f]);
  await undo();
  await reject('scale by x 2',/unselected voxel/);
  await command('selection resize 1 1 1','transform apply');
  await shared('selection',1);
  await expectCells(base);

  // History records the equivalent world-space vector for an axis move.
  await start();
  await command(first,'move x 2','transform apply');
  await undo();
  await showPanel(page,'Command History');
  const history=page.getByRole('region',{name:'Command History'});
  for(const label of [first,'move 2 0 0','transform apply'])
    await history.getByLabel('Record '+label,{exact:true}).check();
  await history.getByLabel('Macro name').fill('Translate');
  await history.getByRole('button',{name:'Save as macro'}).click();
  await button('Close Command History').click();
  await command('selection clear','@Translate');
  await notice(/Ran Translate/);
  await expectCells([[4,2,2,1],b,c,d,e,f]);
  await undo();
  assert.deepEqual(errors,[]);
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    await check(browser);
    console.log('Precision command previews, geometry, selection operations, undo and macro replay passed in Chromium',browser.version());
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
