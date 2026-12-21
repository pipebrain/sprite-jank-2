// Exercise the standalone editor with a fresh browser profile for each storage case.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=pathToFileURL(path.resolve(__dirname,'../dist/Workspace.html')).href;
const key='spritejank.kestrel.workspaces.v2',legacy='spritejank.kestrel.layout.v1';
const defaults=['Layout','Reconstruction','Four views'];
const errors=[];

async function open(browser,init,data){
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  page.setDefaultTimeout(5000);
  if(init)await page.addInitScript(init,data);
  await page.goto((url)+'#kestrel');
  const ready=()=>page.locator('.workbench[aria-busy=false]').waitFor();
  await ready();
  const tabs=page.getByRole('tablist',{name:'Workspaces'});
  const tab=name=>tabs.getByRole('tab',{name,exact:true});
  const button=name=>page.getByRole('button',{name,exact:true});
  const panel=id=>page.locator('[data-tab="'+id+'"]');
  const angle=page.locator('[data-view="viewport"] select');
  const menu=async(name,item)=>{
    await button(name).click();
    await page.getByRole('menuitem',{name:item,exact:true}).click();
  };
  return {page,ready,tab,button,panel,angle,menu,
    options:item=>menu('Workspace options',item),
    order:()=>tabs.getByRole('tab').allTextContents(),
    active:()=>tabs.getByRole('tab',{selected:true}).innerText()};
}

async function exercise(browser){
  const {page,ready,tab,button,panel,angle,menu,options,order,active}=await open(browser);
  const name=page.getByLabel('Workspace name');
  assert.deepEqual(await order(),defaults);
  assert.equal(await active(),'Reconstruction');
  await tab('Reconstruction').press('ArrowLeft');
  assert.equal(await active(),'Layout');
  await tab('Layout').press('End');
  assert.equal(await active(),'Four views');
  await tab('Four views').press('ArrowLeft');
  assert.equal(await active(),'Reconstruction');

  // Swap a singleton with an active tab in a different group. Both slots survive.
  await panel('history').click();
  const group=id=>page.locator('.dv-groupview').filter({has:panel(id)});
  const left=await group('tools').boundingBox(),right=await group('history').boundingBox();
  await menu('Change Undo History panel type',/^Tools\s*Swap$/);
  await button('Close Tools').waitFor();
  assert.equal(await group('tools').locator('[data-tab=properties]').count(),1);
  for(const [id,slot] of [['tools',right],['history',left]]){
    const box=await group(id).boundingBox();
    assert.ok(Math.abs(box.x-slot.x)<2&&Math.abs(box.y-slot.y)<2,id+' should occupy the swapped slot');
  }
  await button('New workspace').click();
  assert.ok(await name.evaluate(input=>input===document.activeElement&&input.selectionEnd===input.value.length));
  await page.getByRole('radio',{name:/Single viewport/}).check();
  await name.fill('layout');
  assert.ok(await button('Create').isDisabled());
  await name.fill('Bench');
  await button('Create').click();
  assert.equal(await active(),'Bench');
  assert.equal(await page.locator('[data-tab]').count(),1);
  await angle.selectOption('Side');
  await menu('Window','Tools');
  await options('Duplicate workspace');
  await name.fill('Copy');
  await button('Duplicate').click();
  assert.equal(await angle.inputValue(),'Side');
  await menu('Change Tools panel type','References');
  await panel('references').waitFor();
  assert.equal(await panel('tools').count(),0);
  await angle.selectOption('Top');
  await tab('Copy').dblclick();
  await name.fill('Detail');
  await button('Rename').click();
  await tab('Detail').dragTo(tab('Layout'));
  assert.equal((await order())[0],'Detail');
  await options('Move right');
  await page.reload();
  await ready();
  assert.deepEqual(await order(),['Layout','Detail','Reconstruction','Bench','Four views']);
  assert.equal(await active(),'Detail');
  assert.equal(await angle.inputValue(),'Top');
  await panel('references').waitFor();
  await tab('Bench').click();
  assert.equal(await angle.inputValue(),'Side');
  await panel('tools').waitFor();
  assert.equal(await panel('references').count(),0);
  await tab('Reconstruction').click();
  await button('Close Tools').waitFor();
  assert.equal(await group('tools').locator('[data-tab=properties]').count(),1);
  const {items}=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);

  await tab('Detail').click();
  await options('Reset to template');
  await button('Reset').click();
  assert.equal(await active(),'Detail');
  assert.equal(await angle.inputValue(),'Orbit');
  assert.equal(await page.locator('[data-tab]').count(),1);
  // Change a maximized panel into a new viewport, then leave and return.
  await menu('Window','Tools');
  await button('Maximize Tools').click();
  await menu('Change Tools panel type','3D Viewport');
  await button('Restore 3D Viewport 2').waitFor();
  await tab('Layout').click();
  await tab('Detail').click();
  await button('Restore 3D Viewport 2').click();
  assert.equal(await page.locator('[data-view]').count(),2);
  for(let n=items.length-1;n>0;n--){
    await options('Delete workspace');
    await button('Delete').click();
    assert.equal((await order()).length,n);
  }
  await button('Workspace options').click();
  assert.ok(await page.getByRole('menuitem',{name:'Delete workspace'}).isDisabled());
  await page.close();
  return items;
}

async function migration(browser,items){
  // Use real saved grid shapes, with the same name for the old active and saved slots.
  function slot(name){
    const {tree,cameras}=items.find(t=>t.name===name);
    return JSON.stringify({name:'Studio',tree,cameras,toolsVersion:1});
  }
  const records={[legacy]:slot('Bench'),[legacy+'.saved']:slot('Detail')};
  const {page,tab,angle,panel,order,active,ready}=await open(browser,entries=>{
    if(sessionStorage.getItem('seeded'))return;
    for(const [k,v] of Object.entries(entries))localStorage.setItem(k,v);
    sessionStorage.setItem('seeded','1');
  },records);
  assert.equal(await active(),'Studio');
  assert.equal(await angle.inputValue(),'Side');
  await panel('tools').waitFor();
  await tab('Studio 2').click();
  await page.reload();
  await ready();
  assert.deepEqual(await order(),[...defaults,'Studio','Studio 2']);
  assert.equal(await active(),'Studio 2');
  assert.equal(await angle.inputValue(),'Top');
  await panel('references').waitFor();
  for(const [k,v] of Object.entries(records))assert.equal(await page.evaluate(k=>localStorage.getItem(k),k),v);
  await page.close();
}

async function blockedStorage(browser){
  const {page,tab,button,panel}=await open(browser,()=>{
    Storage.prototype.setItem=()=>{throw new DOMException('Blocked','QuotaExceededError');};
  });
  await page.getByText('Session layouts only').waitFor();
  await button('Close Colour').click();
  await tab('Layout').click();
  await tab('Reconstruction').click();
  await panel('references').waitFor();
  assert.equal(await panel('palette').count(),0);
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    const items=await exercise(browser);
    await migration(browser,items);
    await blockedStorage(browser);
    assert.deepEqual(errors,[]);
    console.log('Workspace tabs, panel types, migration and session fallback passed.');
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
