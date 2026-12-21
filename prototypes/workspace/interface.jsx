import React,{useContext} from 'react';
import {
  Undo2,Redo2,Download,Maximize2,Minimize2,Check,Upload,Plus,RotateCcw,BookOpen,FileImage,Scissors,
  Box,FileText,MousePointer2,Menu,Search,Settings2,Minimize,SlidersHorizontal,SquareTerminal,PanelsTopLeft,
  PanelBottom,History,Fullscreen,Shrink,Axis3D,FilePlus2,FolderOpen,Save,SaveAll,Trash2,Grid3X3,FlaskConical,Crosshair,Palette as Swatches,Archive
} from 'lucide-react';
import {Logo} from './brand.jsx';
import {IconButton,save} from './studio.jsx';
import {notices} from './generated.js';
import {Session,components,icons} from './panels.jsx';
import {isView,kind,kinds,title} from './layout.js';

const visibility=[
  ['status','Status bar',PanelBottom],
  ['exportButton','Export button',Download],
  ['searchButton','Search button',Search],
  ['historyButtons','Undo and redo buttons',History]
];

function windowItems({compact,desk,run,screen}){
  const views=compact?[]:desk.api.panels.filter(p=>isView(p.id)).map(p=>p.id);
  const ids=views.length?[...views,...kinds.slice(1)]:kinds;
  const items=[];
  for(const id of ids){
    if(['references','history','console','sheets'].includes(id))items.push(null);
    const open=compact?screen===id:desk.api.getPanel(id);
    items.push([title(id),icons[kind(id)],()=>!compact&&isView(id)?desk.open(id):run('panel.'+id),
      false,open?<Check/>:null]);
  }
  if(!compact)items.push(null,['New 3D Viewport',Plus,()=>run('view.new')],
    ['Reset workspace',RotateCcw,()=>run('workspace.reset')]);
  return items;
}

export function AppBar(){
  const s=useContext(Session);
  const {stack,busy,doc,desk,popup,compact,run,shortcut,prefs}=s;
  const undo=()=>run('history.undo'),redo=()=>run('history.redo');
  const noUndo=desk.editingSheet?!s.sheets.undo:busy||!stack.past.length;
  const noRedo=desk.editingSheet?!s.sheets.redo:busy||!stack.future.length;
  const noExport=busy||doc.blocked;
  const operation=(label,Icon,id)=>[label,Icon,()=>run(id),busy,shortcut(id)];
  const file=[
    operation('New…',FilePlus2,'file.new'),operation('Open…',FolderOpen,'file.open'),
    operation('Open Recent…',History,'file.recent'),null,
    operation('Save',Save,'file.save'),operation('Save As…',SaveAll,'file.saveAs'),null,
    operation('Import Reference Image (PNG)…',Upload,'file.import'),
    operation('Sprite Processor…',Scissors,'file.processor'),
    operation('Import game sprites…',Archive,'file.games'),
    ['Reconstruct voxels…',Box,()=>run('sheet.reconstruct'),busy||!s.sheets.frame||s.sheets.processing],
    ['Export Sprite (PNG)…',FileImage,()=>run('file.sprite'),noExport||!s.cells.length,shortcut('file.sprite')],
    ['Export JSON',Download,()=>run('file.export'),noExport],null,
    ['Examples',Box,[operation('SJ2 Cube',Box,'file.cube'),operation('Kestrel',FlaskConical,'file.clean')],busy]
  ];
  const preferences=['Settings…',Settings2,()=>run('settings.open')];
  const edit=[['Undo',Undo2,undo,noUndo,shortcut('history.undo')],['Redo',Redo2,redo,noRedo,shortcut('history.redo')],null,
    ...[...s.flips,...s.rotations].map(({id,icon,label,disabled})=>[label,icon,()=>run(id),!!disabled,shortcut(id)]),
    ['Rotation pivot',Crosshair,s.pivots.map(({id,icon,label,disabled,value})=>
      [label,icon,()=>run(id),!!disabled,shortcut(id),s.pivot===value]),s.pivots.every(p=>p.disabled)],
    null,operation('Project Palette…',Swatches,'palette.open'),operation('Clear Scene…',Trash2,'edit.clear'),null,preferences];
  const search=['Search commands…',Search,()=>run('panel.commandList'),false,shortcut('panel.commandList')];
  const line=['Enter command…',SquareTerminal,()=>run('commands.open'),false,shortcut('commands.open')];
  const help=[
    ['Tutorials',BookOpen,[operation('Reference Alignment',FlaskConical,'file.shift')]],
    ['Arrange panels',MousePointer2,()=>run('help.layout')],
    ['Reconstruction guide',BookOpen,()=>run('help.open'),false,shortcut('help.open')],
    ['Notices',FileText,()=>save('NOTICES.txt',notices,'text/plain')]
  ];
  function viewMenu(e){
    const max=desk.api?.hasMaximizedGroup(),full=!!document.fullscreenElement;
    const items=visibility.map(([key,label,Icon])=>[label,Icon,()=>run('interface.'+key),false,null,prefs[key]]);
    items.splice(1,0,['Customize status bar…',SlidersHorizontal,()=>run('interface.statusSettings')],null);
    items.push(['Compact interface',Minimize,()=>run('interface.density'),false,null,prefs.density==='compact'],
      null,['Grid and snap…',Grid3X3,()=>run('grid.settings')],line,search,['Command Line settings…',Settings2,()=>run('interface.commandSettings')]);
    if(compact&&s.target)items.push(['Navigation gizmo settings…',Axis3D,()=>s.dialog({gizmo:s.target})]);
    if(!compact)items.push([max?'Restore active window':'Maximize active window',max?Minimize2:Maximize2,
      ()=>run('window.maximize'),!desk.api?.activePanel]);
    items.push([full?'Exit fullscreen':'Fullscreen',full?Shrink:Fullscreen,()=>run('interface.fullscreen'),!document.fullscreenEnabled],
      null,['Restore interface defaults',RotateCcw,()=>run('interface.reset')]);
    popup(e,items);
  }
  const menus=compact?[['View',viewMenu]]:[
    ['File',e=>popup(e,file)],['Edit',e=>popup(e,edit)],['View',viewMenu],
    ['Window',e=>popup(e,windowItems(s))],['Help',e=>popup(e,help)]
  ];
  return <header className="appbar">
    <div className="brand"><Logo/><span>SpriteJank</span></div>
    {compact&&<IconButton icon={Menu} label="Menu" aria-haspopup="menu"
      onClick={e=>popup(e,[line,search,null,...edit,null,...file,null,...help])}/>}
    <nav>{menus.map(([name,click])=>
      <button key={name} aria-haspopup="menu" onClick={click}>{name}</button>)}</nav>
    <div className="project" title={s.projectName+(s.dirty?' · Unsaved changes':'')}>
      <Box size={16}/><span>{s.projectName}</span>{s.dirty&&<b aria-label="Unsaved changes">*</b>}
    </div>
    {prefs.searchButton&&<button className="search-launch" aria-label="Search commands" title="Open Command List"
      onClick={()=>run('panel.commandList')}>
      <Search/><span>Search commands</span>{shortcut('panel.commandList')&&<kbd>{shortcut('panel.commandList')}</kbd>}
    </button>}
    {prefs.historyButtons&&<>
      {prefs.searchButton&&<span className="sep"/>}
      <IconButton icon={Undo2} label="Undo" disabled={noUndo} onClick={undo}/>
      <IconButton icon={Redo2} label="Redo" disabled={noRedo} onClick={redo}/>
    </>}
    {prefs.exportButton&&<button className="primary" disabled={noExport} onClick={()=>run('file.export')} aria-label="Export JSON">
      <Download/>{compact?'Export':'Export JSON'}</button>}
  </header>;
}

const editorQuick={viewport:'Model',tools:'Tools',settings:'Tool Settings',palette:'Colour'};
const sheetQuick={sheets:'Sheets',slicing:'Slice',sheet:'Preview',frames:'Frames',frame:'Frame',sheetOutput:'Output'};
export function Compact(){
  const s=useContext(Session);
  const {screen,run,popup}=s;
  const quick=s.desk.current.template==='processor'?sheetQuick:editorQuick;
  const Panel=components[screen],Model=components.viewport;
  // Commands and markers need a live camera even on a single-screen device.
  const paired=['cursor','ghost','console','commandList','commandHistory','macros'].includes(screen);
  const marker=screen==='cursor'||screen==='ghost';
  return <>
    <div className={'single'+(paired?' paired':'')+(marker?' marker-pair':'')} data-screen={screen}>
      {(screen==='viewport'||paired)&&<Model api={{id:'viewport'}}/>}
      {screen!=='viewport'&&<Panel/>}
    </div>
    <nav className="switcher" aria-label="Windows">
      {Object.entries(quick).map(([id,name])=>{
        const Icon=icons[id];
        return <button key={id} aria-pressed={screen===id} onClick={()=>run('panel.'+id)}><Icon/>{name}</button>;
      })}
      <button aria-label="Windows" aria-haspopup="menu" aria-pressed={!quick[screen]}
        onClick={e=>popup(e,windowItems(s))}><PanelsTopLeft/><span>{quick[screen]?'Windows':title(screen)}</span></button>
    </nav>
  </>;
}
