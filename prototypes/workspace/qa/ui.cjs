// Work through the public menus so older workflows explicitly opt into their toolbars.
const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
async function enableButtons(page){
  await page.locator('.workbench[aria-busy=false]').waitFor();
  await button(page,await page.locator('.compact').count()?'Menu':'Edit').click();
  await page.getByRole('menuitem',{name:/^Settings/}).click();
  const settings=page.getByRole('dialog',{name:'Settings'});
  for(const name of ['Export button','Search button','Undo and redo buttons'])
    await settings.getByRole('checkbox',{name,exact:true}).check();
  await button(settings,'Apply').click();
  await settings.waitFor({state:'hidden'});
  await button(page,'Export JSON').waitFor();
}
async function showPanel(page,title){
  await button(page,await page.locator('.compact').count()?'Windows':'Window').click();
  await page.getByRole('menuitem',{name:title,exact:true}).click();
}
module.exports={enableButtons,showPanel};
