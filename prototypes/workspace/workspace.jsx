import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {DockviewReact} from 'dockview';
import {
  Undo2,Redo2,Download,GripVertical,Ellipsis,X,Maximize2,Minimize2,
  Upload,ChevronDown,Check,Columns2,Rows2,PanelTop,Plus,Axis3D,
  RotateCcw,BookOpen,Box,FileText,MousePointer2,Menu,Search,Settings2
} from 'lucide-react';
import {Omnibar} from './omnibar.jsx';
import {Controls} from './controls.jsx';
import {useCommands} from './use-commands.js';
import {launch,Logo,IconButton,Dialog,save} from './studio.jsx';
import {notices} from './generated.js';
import {size} from './model.js';
import {useEditing,actions} from './editing.jsx';
import {Session,components,icons} from './panels.jsx';
import {WorkspaceTabs,WorkspaceDialog} from './tabs.jsx';
import {createLayout,isView,kind,kinds,title} from './layout.js';
import 'dockview/dist/styles/dockview.css';
import './workspace.css';

const theme={name:'Kestrel',className:'dockview-theme-dark',gap:4};
const small=matchMedia('(max-width: 800px), (max-height: 455px)');
const toggle=api=>api.isMaximized()?api.exitMaximized():api.maximize();

function PanelTab({api}){
  const {desk,popup}=useContext(Session);
  const current=kind(api.id),Icon=icons[current];
  function types(e){
    const items=kinds.map(type=>{
      const used=type!=='viewport'&&desk.api.getPanel(type);
      return [title(type),icons[type],()=>desk.changeType(api.id,type),type===current,
        type===current?<Check/>:used?'Swap':null];
    });
    popup(e,items);
  }
  return <div className="panel-header">
    <button className="panel-type" aria-label={'Change '+title(api.id)+' panel type'}
      title="Change panel type" aria-haspopup="menu" onClick={types} onDoubleClick={e=>e.stopPropagation()}>
      <Icon/><ChevronDown/>
    </button>
    <button className="panel-title" data-tab={api.id} title={title(api.id)+' · Drag to dock · Double-click to maximize'}
      onDoubleClick={()=>toggle(api)} onClick={()=>api.setActive()}>
      <span>{title(api.id)}</span><GripVertical className="handle"/>
    </button>
  </div>;
}

function Actions({activePanel:panel,group}){
  const {desk,popup,runAt}=useContext(Session);
  if(!panel)return null;
  const {id,api}=panel;
  const max=api.isMaximized();
  function move(target,position){
    if(max)api.exitMaximized();
    api.moveTo({group:target,position});
  }
  function options(e){
    const items=[];
    if(isView(id)){
      items.push(['New view to right',Columns2,()=>desk.newView(panel)],
        ['New view below',Rows2,()=>desk.newView(panel,'below')],
        ['Toggle axes',Axis3D,()=>runAt(id,'view.axes'),false,desk.current.hiddenAxes.includes(id)?null:<Check/>]);
    }
    if(group.size>1){
      items.push(['Split right',Columns2,()=>move(group,'right')],['Split below',Rows2,()=>move(group,'bottom')]);
    }
    const others=desk.api.groups.filter(g=>g!==group&&g.activePanel);
    if(others.length){
      if(items.length)items.push(null);
      for(const g of others)items.push(['Combine with '+title(g.activePanel.id),PanelTop,()=>move(g,'center')]);
    }
    if(items.length)items.push(null);
    items.push([max?'Restore panel':'Maximize panel',max?Minimize2:Maximize2,()=>toggle(api)],
      ['Close panel',X,()=>api.close()]);
    popup(e,items);
  }
  return <div className="panel-actions">
    <IconButton icon={Ellipsis} label={title(id)+' options'} aria-haspopup="menu" onClick={options}/>
    <IconButton icon={max?Minimize2:Maximize2} label={(max?'Restore ':'Maximize ')+title(id)} onClick={()=>toggle(api)}/>
    <IconButton icon={X} label={'Close '+title(id)} onClick={()=>api.close()}/>
  </div>;
}

function Empty(){
  const {dialog}=useContext(Session);
  return <div className="empty"><Box/><h2>Kestrel is still open</h2>
    <p>Open panels from Window or restore the default layout.</p>
    <button className="secondary" onClick={()=>dialog('reset')}><RotateCcw/>Reset workspace</button>
  </div>;
}

function MenuList({menu,close}){
  const list=useRef();
  useLayoutEffect(()=>{
    const el=list.current;
    const bounds=el.getBoundingClientRect();
    el.style.left=Math.max(6,Math.min(innerWidth-bounds.width-6,menu.anchor.left))+'px';
    el.style.top=Math.max(6,Math.min(innerHeight-bounds.height-6,menu.anchor.bottom+5))+'px';
    el.querySelector('button:enabled')?.focus({preventScroll:true});
    const outside=e=>{if(!el.contains(e.target)&&!menu.trigger.contains(e.target))close();};
    document.addEventListener('pointerdown',outside,true);
    window.addEventListener('resize',close);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      window.removeEventListener('resize',close);
    };
  },[menu]);
  function keys(e){
    const buttons=[...list.current.querySelectorAll('button:enabled')];
    const i=buttons.indexOf(document.activeElement);
    if(e.key==='Escape'||e.key==='Tab'){close();menu.trigger.focus();return;}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
    }
  }
  return <div role="menu" ref={list} className="popup" onKeyDown={keys}>
    {menu.items.map((item,i)=>{
      if(!item)return <hr key={i}/>;
      const [label,Icon,run,disabled,hint]=item;
      return <button key={i} role="menuitem" disabled={disabled} onClick={()=>{close();run();}}>
        <Icon/>{label}{hint&&<small>{hint}</small>}
      </button>;
    })}
  </div>;
}

function LayoutHelp({dismiss}){
  return <Dialog title="Arrange your workspace" dismiss={dismiss}>
    <div className="bodytext">
      <h3>Workspaces</h3>
      <p>Switch tabs to change your layout. Each tab keeps its own panels, cameras and links. Add a workspace with + or duplicate the current one from its menu. Double-click a tab to rename it or drag to reorder.</p>
      <h3>Find a command</h3>
      <p>Open Search commands in the header. Try “brush size 3”, “cursor 16 10 24” or “zoom 150”. A view command uses the camera named at the top. Open History to save a sequence of editing commands as a macro.</p>
      <h3>Choose your controls</h3>
      <p>Use Edit → Controls to choose a profile or combine devices. In the default profile, arrows move the ghost, Page Up and Page Down change depth, Enter applies the tool and P places the cursor. Press V to switch views.</p>
      <h3>Move or combine panels</h3>
      <p>Drag a title to an edge to split the space, or drop it in the centre to group panels as tabs. Drag dividers to resize. Click the icon beside a title to change the panel type. Swap trades places with an existing panel.</p>
      <h3>Make room to work</h3>
      <p>Double-click a title to maximize it. Press Escape to restore. Close a panel with × and reopen it from Window. Closing panels leaves the model intact.</p>
      <h3>One tool, multiple angles</h3>
      <p>Open Four views or use Window → New 3D Viewport. Select, Add, Erase and Paint (1–4) apply in every viewport. The ghost previews the same cells everywhere. Dashes indicate hidden cells or an invalid target.</p>
      <h3>Place the 3D cursor</h3>
      <p>Shift-click a voxel, choose 3D Cursor (C) or enter XYZ in Tools. The orange ring stays put as the ghost follows your pointer. Select a voxel to mark it in cyan. Escape clears the selection.</p>
      <h3>Navigate each view</h3>
      <p>Drag with Select or the middle mouse button to orbit. Shift-drag to pan and scroll to zoom at the pointer. Lock rotation to pan with a normal drag. Press F to focus the hovered cell or the cursor. Home frames the model. In axis views the image button shows the corresponding reference.</p>
      <h3>Link views</h3>
      <p>Enable the chain button in two or more viewports to share zoom and pan while keeping their angles and grids independent.</p>
      <p>Layouts are stored in this browser when available. Export JSON to keep a snapshot of your model before reloading or closing the page.</p>
    </div>
    <footer><button className="primary" onClick={dismiss}>Done</button></footer>
  </Dialog>;
}

function AppBar(){
  const {stack,busy,doc,desk,popup,compact,run,shortcut}=useContext(Session);
  const undo=()=>run('history.undo'),redo=()=>run('history.redo');
  const noUndo=busy||!stack.past.length,noRedo=busy||!stack.future.length,noExport=busy||doc.blocked;
  const file=[
    ['Import PNG',Upload,()=>run('file.import'),busy],['Export JSON',Download,()=>run('file.export'),noExport],null,
    ['Restore clean example',RotateCcw,()=>run('file.clean'),busy],['Try shifted side',Box,()=>run('file.shift'),busy]
  ];
  const edit=[['Undo',Undo2,undo,noUndo,shortcut('history.undo')],['Redo',Redo2,redo,noRedo,shortcut('history.redo')]];
  const preferences=['Controls',Settings2,()=>run('controls.open'),false,shortcut('controls.open')];
  edit.push(null,preferences);
  const help=[
    ['Search commands',Search,()=>run('commands.open'),false,shortcut('commands.open')],
    ...(!compact?[['Arrange panels',MousePointer2,()=>run('help.layout')]]:[]),
    ['Reconstruction guide',BookOpen,()=>run('help.open'),false,shortcut('help.open')],
    ['Notices',FileText,()=>save('NOTICES.txt',notices,'text/plain')]
  ];
  function windowMenu(e){
    const views=desk.api.panels.filter(p=>isView(p.id)).map(p=>p.id);
    const ids=[...(views.length?views:['viewport']),...kinds.slice(1)];
    popup(e,[...ids.map(id=>[title(id),icons[kind(id)],()=>isView(id)?desk.open(id):run('panel.'+id),false,desk.api.getPanel(id)?<Check/>:null]),null,
      ['New 3D Viewport',Plus,()=>run('view.new')],['Reset workspace',RotateCcw,()=>run('workspace.reset')]]);
  }
  return <header className="appbar">
    <div className="brand"><Logo/><span>SpriteJank</span></div>
    {compact?<IconButton icon={Menu} label="Menu" onClick={e=>popup(e,[...file,null,preferences,null,...help])}/>:
      <nav>{[['File',e=>popup(e,file)],['Edit',e=>popup(e,edit)],['Window',windowMenu],['Help',e=>popup(e,help)]]
        .map(([name,click])=><button key={name} aria-haspopup="menu" onClick={click}>{name}</button>)}</nav>}
    <div className="project"><Box size={16}/>Kestrel</div>
    <button className="search-launch" aria-label="Search commands" title="Open omnibar" onClick={()=>run('commands.open')}>
      <Search/><span>Search commands</span>{shortcut('commands.open')&&<kbd>{shortcut('commands.open')}</kbd>}
    </button>
    <span className="sep"/>
    <IconButton icon={Undo2} label="Undo" disabled={noUndo} onClick={undo}/>
    <IconButton icon={Redo2} label="Redo" disabled={noRedo} onClick={redo}/>
    <button className="primary" disabled={noExport} onClick={()=>run('file.export')} aria-label="Export JSON">
      <Download/>{compact?'Export':'Export JSON'}</button>
  </header>;
}

function Compact({screen,go}){
  const Panel=components[screen];
  return <>
    <div className="single"><Panel api={{id:screen}}/></div>
    <nav className="switcher">{kinds.filter(id=>!['console','settings'].includes(id)).map(id=>{
      const Icon=icons[id];
      return <button key={id} aria-pressed={screen===id} onClick={()=>go(id)}><Icon/>
        {id==='viewport'?'Model':id==='references'?'Refs':title(id)}
      </button>;
    })}</nav>
  </>;
}

function Workspace(state){
  const {doc,cells,busy,modal}=state;
  const [desk]=useState(createLayout);
  const [compact,narrow]=useState(small.matches);
  const {screen,pinned}=desk;
  function go(next){desk.current.screen=next;desk.queue();desk.publish();}
  function pin(index){desk.current.pinned=index;desk.queue();desk.publish();}
  const [menu,setMenu]=useState(null),[popupType,dialog]=useState(null);
  const editing=useEditing(state,compact,go);
  const [,refresh]=useState(0);
  desk.publish=()=>refresh(n=>n+1);
  const popup=(e,items)=>setMenu(menu?.trigger===e.currentTarget?null:{
    trigger:e.currentTarget,anchor:e.currentTarget.getBoundingClientRect(),items
  });
  useEffect(()=>{
    const resize=()=>{
      if(small.matches){
        dialog(null);
        desk.persist();
        desk.detach();
      }else desk.persist();
      narrow(small.matches);
    };
    const flush=()=>desk.persist();
    if(small.matches)desk.queue();
    small.addEventListener('change',resize);
    window.addEventListener('pagehide',flush);
    return ()=>{
      small.removeEventListener('change',resize);
      window.removeEventListener('pagehide',flush);
      desk.detach();
    };
  },[desk]);
  const dismiss=()=>dialog(null);
  const base={...state,...editing,pinned,pin,desk,popup,compact,screen,go,dialog,
    settingsOpen:!!desk.api?.getPanel('settings')?.api.isVisible};
  const system=useCommands(base,actions,!!(menu||popupType||modal));
  const session={...base,...system};
  return <Session.Provider value={session}>
    <div className={'workbench'+(compact?' compact':'')} aria-busy={busy}>
      <AppBar/>
      <WorkspaceTabs/>
      {compact?<Compact key={desk.active} screen={screen} go={go}/>:<div className="desktop">
        <DockviewReact theme={theme} components={components} defaultTabComponent={PanelTab}
          singleTabMode="fullwidth" rightHeaderActionsComponent={Actions} watermarkComponent={Empty}
          disableFloatingGroups onReady={({api})=>desk.attach(api)}/>
      </div>}
      <footer className="status">
        <span className={doc.blocked?'problem':''}><i/>{busy?'Rebuilding…':doc.blocked?'Check alignment':'WASM ready'}</span>
        <span>{size.join(' × ')}</span><span data-testid="count">{cells.length.toLocaleString('en-US')} voxels</span>
        <span className="edits">{doc.edits.size} edited</span>
        {!compact&&<span className="workspace-tool">{actions.find(a=>a[0]===editing.tool)[2]}
          <b>{editing.markers.ghost?'Ghost':'Cursor'} {(editing.markers.ghost?.point||editing.markers.cursor).join(' · ')}</b></span>}
        {!compact&&<button onClick={()=>dialog('guide')}><MousePointer2/>{desk.temporary?'Session layout only':'Drag titles to arrange panels'}</button>}
      </footer>
      {menu&&<MenuList menu={menu} close={()=>setMenu(null)}/>}
      {popupType==='guide'&&<LayoutHelp dismiss={dismiss}/>}
      {popupType==='commands'&&<Omnibar session={session}/>}
      {popupType==='controls'&&<Controls controls={system.controls} commands={system.commands} dismiss={dismiss}/>}
      {(system.message||system.playing)&&<div className="command-notice" role="status">
        {system.playing?<button onClick={system.stop}>Stop macro</button>:system.message}
      </div>}
      {['rename','create','duplicate','delete','reset'].includes(popupType)&&<WorkspaceDialog action={popupType} dismiss={dismiss}/>}
    </div>
  </Session.Provider>;
}

launch(Workspace);
