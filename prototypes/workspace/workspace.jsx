import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {DockviewReact} from 'dockview';
import {
  Undo2,Redo2,Download,GripVertical,Ellipsis,X,Maximize2,Minimize2,
  Upload,ChevronDown,Check,PanelsTopLeft,Columns2,Rows2,PanelTop,Plus,
  RotateCcw,BookOpen,Box,LayoutGrid,FileText,Save,FolderOpen,MousePointer2,Menu
} from 'lucide-react';
import {launch,Logo,IconButton,Dialog,save} from './studio.jsx';
import {notices} from './generated.js';
import {size} from './model.js';
import {useEditing,actions} from './editing.jsx';
import {Session,components,icons} from './panels.jsx';
import {createLayout,isView,kind,kinds,title} from './layout.js';
import 'dockview/dist/styles/dockview.css';
import './workspace.css';

const theme={name:'Kestrel',className:'dockview-theme-dark',gap:4};
const small=matchMedia('(max-width: 800px), (max-height: 455px)');
const toggle=api=>api.isMaximized()?api.exitMaximized():api.maximize();

function PanelTab({api}){
  const Icon=icons[kind(api.id)];
  return <button className="panel-title" data-tab={api.id} title={title(api.id)+' · Drag to dock · Double-click to maximize'}
    onDoubleClick={()=>toggle(api)} onClick={()=>api.setActive()}>
    <GripVertical className="handle"/><Icon/><span>{title(api.id)}</span>
  </button>;
}

function Actions({activePanel:panel,group}){
  const {desk,popup}=useContext(Session);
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
        ['New view below',Rows2,()=>desk.newView(panel,'below')]);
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
  const {desk}=useContext(Session);
  return <div className="empty"><Box/><h2>Kestrel is still open</h2>
    <p>Open panels from Window or restore the default layout.</p>
    <button className="secondary" onClick={()=>desk.restore()}><RotateCcw/>Reset workspace</button>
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
      <h3>Move or combine panels</h3>
      <p>Drag a title to an edge to split the space, or drop it in the centre to group panels as tabs. Drag dividers to resize. The three-dot menu also offers these actions.</p>
      <h3>Make room to work</h3>
      <p>Double-click a title to maximize it. Press Escape to restore. Close a panel with × and reopen it from Window. Closing panels leaves the model intact.</p>
      <h3>One tool, multiple angles</h3>
      <p>Open Four views or use Window → New 3D Viewport. Select, Add, Erase and Paint (1–4) apply in every viewport. The ghost previews the same cells everywhere. Dashes indicate hidden cells or an invalid target.</p>
      <h3>Place the 3D cursor</h3>
      <p>Shift-click a voxel, choose 3D Cursor (C) or enter XYZ in Tools. The orange ring stays put as the ghost follows your pointer. Select a voxel to mark it in cyan. Escape clears the selection.</p>
      <h3>Navigate each view</h3>
      <p>Drag to orbit, Shift-drag to pan and scroll to zoom at the pointer. Lock rotation to pan with a normal drag. Press F to focus the hovered cell or the cursor. Home frames the model.</p>
      <h3>Keep your layout</h3>
      <p>The browser remembers your desktop layout when local storage is available. Save a named workspace before trying another layout. Export JSON to keep a copy of your model before reloading or closing the page.</p>
    </div>
    <footer><button className="primary" onClick={dismiss}>Done</button></footer>
  </Dialog>;
}

function AppBar(){
  const {stack,busy,doc,show,historyStep,loadExample,exportModel,desk,popup,compact,dialog}=useContext(Session);
  const undo=()=>historyStep('undo'),redo=()=>historyStep('redo');
  const noUndo=busy||!stack.past.length,noRedo=busy||!stack.future.length,noExport=busy||doc.blocked;
  const file=[
    ['Import PNG',Upload,()=>show('import'),busy],['Export JSON',Download,exportModel,noExport],null,
    ['Restore clean example',RotateCcw,()=>loadExample(false),busy],['Try shifted side',Box,()=>loadExample(true),busy]
  ];
  const edit=[['Undo',Undo2,undo,noUndo,'⌘ / Ctrl Z'],['Redo',Redo2,redo,noRedo,'⇧ ⌘ / Ctrl Z']];
  const help=[
    ...(!compact?[['Arrange panels',MousePointer2,()=>dialog('guide')]]:[]),
    ['Reconstruction guide',BookOpen,()=>show('help'),false,'?'],
    ['Notices',FileText,()=>save('NOTICES.txt',notices,'text/plain')]
  ];
  function windowMenu(e){
    const views=desk.api.panels.filter(p=>isView(p.id)).map(p=>p.id);
    const ids=[...(views.length?views:['viewport']),...kinds.slice(1)];
    popup(e,[...ids.map(id=>[title(id),icons[kind(id)],()=>desk.open(id),false,desk.api.getPanel(id)?<Check/>:null]),null,
      ['New 3D Viewport',Plus,()=>desk.newView()],['Reset workspace',RotateCcw,()=>desk.restore()]]);
  }
  function layouts(e){
    const saved=desk.saved;
    popup(e,[
      ['Reconstruction',PanelsTopLeft,()=>desk.restore()],
      ['Four views',LayoutGrid,()=>desk.restore(null,true)],null,
      ['Save workspace…',Save,()=>dialog('name')],
      [saved?'Load '+saved.name:'Load saved workspace',FolderOpen,()=>desk.restore(saved),!saved]
    ]);
  }
  return <header className="appbar">
    <div className="brand"><Logo/><span>SpriteJank</span></div>
    {compact?<IconButton icon={Menu} label="Menu" onClick={e=>popup(e,[...file,null,...help])}/>:
      <nav>{[['File',e=>popup(e,file)],['Edit',e=>popup(e,edit)],['Window',windowMenu],['Help',e=>popup(e,help)]]
        .map(([name,click])=><button key={name} aria-haspopup="menu" onClick={click}>{name}</button>)}</nav>}
    <div className="project"><Box size={16}/>Kestrel</div>
    {!compact&&<button className="layout-picker" aria-label="Workspace" aria-haspopup="menu" onClick={layouts}>
      <PanelsTopLeft/><span>{desk.name}</span><ChevronDown/></button>}
    <span className="sep"/>
    <IconButton icon={Undo2} label="Undo" disabled={noUndo} onClick={undo}/>
    <IconButton icon={Redo2} label="Redo" disabled={noRedo} onClick={redo}/>
    <button className="primary" disabled={noExport} onClick={exportModel} aria-label="Export JSON">
      <Download/>{compact?'Export':'Export JSON'}</button>
  </header>;
}

function Compact({screen,go}){
  const Panel=components[screen];
  return <>
    <div className="single"><Panel api={{id:screen}}/></div>
    <nav className="switcher">{kinds.map(id=>{
      const Icon=icons[id];
      return <button key={id} aria-pressed={screen===id} onClick={()=>go(id)}><Icon/>
        {id==='viewport'?'Model':id==='references'?'Refs':title(id)}
      </button>;
    })}</nav>
  </>;
}

function Workspace(state){
  const {doc,cells,busy,historyStep,modal,show}=state;
  const [desk]=useState(createLayout);
  const [compact,narrow]=useState(small.matches),[screen,go]=useState('viewport');
  const [menu,setMenu]=useState(null),[popupType,dialog]=useState(null);
  const [pinned,pin]=useState(null);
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
        if(desk.api?.hasMaximizedGroup())desk.api.exitMaximizedGroup();
        desk.persist();
        desk.detach();
      }
      narrow(small.matches);
    };
    const flush=()=>{
      if(desk.api?.hasMaximizedGroup())desk.api.exitMaximizedGroup();
      desk.persist();
    };
    small.addEventListener('change',resize);
    window.addEventListener('pagehide',flush);
    return ()=>{
      small.removeEventListener('change',resize);
      window.removeEventListener('pagehide',flush);
      desk.detach();
    };
  },[desk]);
  useEffect(()=>{
    function key(e){
      if(menu||popupType||modal||e.target.closest('input,select,textarea'))return;
      const id=compact?screen:desk.hovered||desk.api?.activePanel?.id;
      if(e.key==='Escape'){
        if(desk.api?.hasMaximizedGroup())desk.api.exitMaximizedGroup();
        else editing.deselect();
        return;
      }
      if(e.metaKey||e.ctrlKey){
        if(['z','y'].includes(e.key.toLowerCase())){
          e.preventDefault();
          historyStep(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo');
        }
        return;
      }
      if(e.altKey)return;
      const action=actions.find(([, , ,key])=>key===e.key.toUpperCase());
      if(action)editing.activate(action[0]);
      if(isView(id)&&(e.key==='Home'||e.key.toLowerCase()==='f')){
        e.preventDefault();
        const view=desk.renderers.get(id);
        if(e.key==='Home')view?.frameAll();
        else view?.focus();
      }
      if(e.key==='?')show('help');
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  });
  const dismiss=()=>dialog(null);
  function saveWorkspace(event){
    event.preventDefault();
    if(!desk.api)return dismiss();
    if(desk.api.hasMaximizedGroup())desk.api.exitMaximizedGroup();
    desk.name=event.target.elements.layoutName.value.trim()||'My workspace';
    desk.persist(true);
    dismiss();
  }
  return <Session.Provider value={{...state,...editing,pinned,pin,desk,popup,compact,screen,go,dialog}}>
    <div className={'workbench'+(compact?' compact':'')} aria-busy={busy}>
      <AppBar/>
      {compact?<Compact screen={screen} go={go}/>:<div className="desktop">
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
      {popupType==='name'&&<Dialog title="Save workspace" dismiss={dismiss}>
        <form onSubmit={saveWorkspace}>
          <div className="bodytext">
            <label>Workspace name<input name="layoutName" autoFocus maxLength="24" required
              defaultValue={desk.saved?.name||'My workspace'}/></label>
            <p>{desk.saved?'Replaces the previous saved layout. ':''}Stores the panels and cameras in this browser. Export your model separately.</p>
          </div>
          <footer><button type="button" onClick={dismiss}>Cancel</button><button className="primary" type="submit">Save layout</button></footer>
        </form>
      </Dialog>}
    </div>
  </Session.Provider>;
}

launch(Workspace);
