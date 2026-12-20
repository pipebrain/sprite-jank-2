import React,{useContext,useEffect,useState} from 'react';
import {
  Undo2,Redo2,Download,Maximize2,Minimize2,Check,Upload,Plus,RotateCcw,BookOpen,
  Box,FileText,MousePointer2,Menu,Search,Settings2,HardDrive,TriangleAlert,PanelsTopLeft,
  PanelBottom,History,Fullscreen,Shrink
} from 'lucide-react';
import {Logo} from './brand.jsx';
import {IconButton,save} from './studio.jsx';
import {notices} from './generated.js';
import {size} from './model.js';
import {Session,components,icons} from './panels.jsx';
import {actions} from './editing.jsx';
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
    if(['references','history','console'].includes(id))items.push(null);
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
  const noUndo=busy||!stack.past.length,noRedo=busy||!stack.future.length,noExport=busy||doc.blocked;
  const file=[
    ['Import PNG',Upload,()=>run('file.import'),busy],['Export JSON',Download,()=>run('file.export'),noExport],null,
    ['Restore clean example',RotateCcw,()=>run('file.clean'),busy],['Try shifted side',Box,()=>run('file.shift'),busy]
  ];
  const preferences=['Settings…',Settings2,()=>run('settings.open')];
  const edit=[['Undo',Undo2,undo,noUndo,shortcut('history.undo')],['Redo',Redo2,redo,noRedo,shortcut('history.redo')],null,preferences];
  const search=['Search commands…',Search,()=>run('commands.open'),false,shortcut('commands.open')];
  const help=[
    ['Arrange panels',MousePointer2,()=>run('help.layout')],
    ['Reconstruction guide',BookOpen,()=>run('help.open'),false,shortcut('help.open')],
    ['Notices',FileText,()=>save('NOTICES.txt',notices,'text/plain')]
  ];
  function viewMenu(e){
    const max=desk.api?.hasMaximizedGroup(),full=!!document.fullscreenElement;
    const items=visibility.map(([key,label,Icon])=>[label,Icon,()=>run('interface.'+key),false,null,prefs[key]]);
    items.push(null,search);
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
      onClick={e=>popup(e,[search,null,...edit,null,...file,null,...help])}/>}
    <nav>{menus.map(([name,click])=>
      <button key={name} aria-haspopup="menu" onClick={click}>{name}</button>)}</nav>
    <div className="project"><Box size={16}/>Kestrel</div>
    {prefs.searchButton&&<button className="search-launch" aria-label="Search commands" title="Open omnibar"
      onClick={()=>run('commands.open')}>
      <Search/><span>Search commands</span>{shortcut('commands.open')&&<kbd>{shortcut('commands.open')}</kbd>}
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

const quick={viewport:'Model',tools:'Tools',settings:'Tool Settings',palette:'Colour'};
export function Compact(){
  const s=useContext(Session);
  const {screen,run,popup}=s;
  const Panel=components[screen],Model=components.viewport;
  // Commands and markers need a live camera even on a single-screen device.
  const paired=['cursor','ghost','console','commandHistory','macros'].includes(screen);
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

export function StatusBar(){
  const {prefs,doc,busy,cells,markers,tool,desk,compact,dialog,temporary,controls}=useContext(Session);
  const [warn,setWarn]=useState(false);
  const unsaved=desk.temporary||temporary||controls.temporary;
  useEffect(()=>{
    if(prefs.status||!unsaved){setWarn(false);return;}
    setWarn(true);
    const timer=setTimeout(()=>setWarn(false),4800);
    return ()=>clearTimeout(timer);
  },[unsaved,prefs.status]);
  if(!prefs.status)return warn?<div role="alert" className="command-notice">
    Local storage unavailable. Some settings will be lost on reload.</div>:null;
  const label=desk.temporary?'Session layouts only':unsaved?'Session settings only':'Layouts saved locally';
  return <footer className="status">
    <span className={doc.blocked?'problem':''}><i/>{busy?'Rebuilding…':doc.blocked?'Check alignment':'WASM ready'}</span>
    <span className="grid-size">{size.join(' × ')}</span>
    <span data-testid="count">{cells.length.toLocaleString('en-US')} voxels</span>
    <span className="edits">{doc.edits.size} edited</span>
    {!compact&&<span className="workspace-tool">{actions.find(a=>a[0]===tool)[2]}
      <b>{markers.ghost?'Ghost':'Cursor'} {(markers.ghost?.point||markers.cursor).join(' · ')}</b></span>}
    <button className={'storage-state'+(unsaved?' warning':'')} aria-label={label} onClick={()=>dialog('storage')}
      title={label+' · Open storage settings'}>
      {unsaved?<TriangleAlert/>:<HardDrive/>}<span>{label}</span>
    </button>
  </footer>;
}
