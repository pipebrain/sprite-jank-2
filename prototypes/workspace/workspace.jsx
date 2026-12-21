import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {DockviewReact} from 'dockview';
import {
  GripVertical,Ellipsis,X,Maximize2,Minimize2,ChevronDown,Check,Columns2,Rows2,
  PanelTop,Axis3D,RotateCcw,Box,Settings2,ChevronLeft,ChevronRight
} from 'lucide-react';
import {CommandLine} from './omnibar.jsx';
import {Settings,usePreferences,interfaceDefaults,Options,viewportOptions} from './settings.jsx';
import {AppBar,Compact} from './interface.jsx';
import {StatusBar} from './status.jsx';
import {useCommands} from './use-commands.js';
import {launch,IconButton,Dialog} from './studio.jsx';
import {useEditing,actions} from './editing.jsx';
import {NumberPad} from './precision-input.jsx';
import {Session,components,icons} from './panels.jsx';
import {WorkspaceTabs,WorkspaceDialog} from './tabs.jsx';
import {createLayout,isView,kind,kinds,title} from './layout.js';
import 'dockview/dist/styles/dockview.css';
import './workspace.css';
import {useProjects,starter} from './projects.jsx';
import {GridSettings} from './grid-settings.jsx';
import {SpriteExport} from './sprite-export.jsx';
import {ReferenceImport} from './reference-import.jsx';
import {ProjectPalette} from './palette-editor.jsx';
import {useSheets} from './use-sheets.js';
import {SheetGuide} from './sheet-panels.jsx';
import {GameImport} from './game-import.jsx';
import {Reconstruction} from './reconstruction.jsx';

const theme={name:'Kestrel',className:'dockview-theme-dark',gap:4};
const small=matchMedia('(max-width: 800px), (max-height: 455px)');
const toggle=api=>api.isMaximized()?api.exitMaximized():api.maximize();

function PanelTab({api}){
  const {desk,popup,target}=useContext(Session);
  const current=kind(api.id),Icon=icons[current];
  function types(e){
    const items=kinds.map(type=>{
      const used=type!=='viewport'&&desk.api.getPanel(type);
      return [title(type),icons[type],()=>desk.changeType(api.id,type),type===current,
        type===current?<Check/>:used?'Swap':null];
    });
    popup(e,items);
  }
  return <div className="panel-header" data-command-target={target===api.id}>
    <button className="panel-type" aria-label={'Change '+title(api.id)+' panel type'}
      title="Change panel type" aria-haspopup="menu" onClick={types} onDoubleClick={e=>e.stopPropagation()}>
      <Icon/><ChevronDown/>
    </button>
    <button className="panel-title" data-tab={api.id} title={title(api.id)+' · Drag to dock · Double-click to maximize'}
      onDoubleClick={()=>toggle(api)} onClick={()=>{api.setActive();if(isView(api.id))desk.selectView(api.id);}}>
      <span>{title(api.id)}</span><GripVertical className="handle"/>
    </button>
  </div>;
}

function Actions({activePanel:panel,group}){
  const {desk,popup,runAt,prefs,dialog}=useContext(Session);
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
      desk.selectView(id);
      items.push(['New view to right',Columns2,()=>desk.newView(panel)],
        ['New view below',Rows2,()=>desk.newView(panel,'below')],
        ['Toggle navigation gizmo',Axis3D,()=>runAt(id,'view.axes'),false,
          (desk.getGizmo(id).gizmoVisible??prefs.gizmoVisible)?<Check/>:null],
        ['Navigation gizmo settings…',Settings2,()=>dialog({gizmo:id})]);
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
  const {dialog,projectName}=useContext(Session);
  return <div className="empty"><Box/><h2>{projectName} is still open</h2>
    <p>Open panels from Window or restore the default layout.</p>
    <button className="secondary" onClick={()=>dialog('reset')}><RotateCcw/>Reset workspace</button>
  </div>;
}

function MenuList({menu,close}){
  const list=useRef();
  const [submenu,open]=useState(null);
  const items=submenu?[['Back',ChevronLeft,()=>open(null)],null,...submenu]:menu.items;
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
  },[menu,submenu]);
  function keys(e){
    const buttons=[...list.current.querySelectorAll('button:enabled')];
    const i=buttons.indexOf(document.activeElement);
    if(submenu&&(e.key==='ArrowLeft'||e.key==='Escape')){e.preventDefault();open(null);return;}
    if(e.key==='ArrowRight'&&buttons[i]?.hasAttribute('aria-haspopup')){buttons[i].click();return;}
    if(e.key==='Escape'||e.key==='Tab'){close();menu.trigger.focus();return;}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();
    }
  }
  return <div role="menu" ref={list} className="popup" onKeyDown={keys}>
    {items.map((item,i)=>{
      if(!item)return <hr key={i}/>;
      const [label,Icon,run,disabled,hint,checked]=item;
      const checkable=typeof checked==='boolean';
      return <button key={i} role={checkable?'menuitemcheckbox':'menuitem'} aria-checked={checked}
        aria-haspopup={Array.isArray(run)?'menu':undefined} disabled={disabled} onClick={()=>{
          if(Array.isArray(run))return open(run);
          if(!submenu||i!==0)close();
          run();
        }}>
        <Icon/>{label}{Array.isArray(run)&&<small><ChevronRight/></small>}{checked&&<small><Check/></small>}{hint&&<small>{hint}</small>}
      </button>;
    })}
  </div>;
}

function LayoutHelp({dismiss}){
  return <Dialog title="Arrange your workspace" dismiss={dismiss}>
    <div className="bodytext">
      <h3>Start a project</h3>
      <p>File → New creates an empty grid or a starter cube. Select Add and click on the grid to place the first voxel. In Orbit the grid crosses the 3D cursor at its Z height. Front and Back use its Y depth, Right and Left its X position. Change the plane, spacing or snapping in View → Grid and snap.</p>
      <p>File → Save keeps the project, palette, references and edits. Open Recent includes local recovery copies. Export JSON makes a portable snapshot. Kestrel is in File → Examples, with the alignment exercise under Help → Tutorials.</p>
      <p>File → Export Sprite (PNG) renders the whole model on transparency. Choose an angle, pixel dimensions and either viewport shading or exact palette colours. The selected viewport supplies the starting angle.</p>
      <p>File → Sprite Processor opens a workspace for PNG sheets. Drop one or more images onto Sheet Preview, check the detected frames and export a ZIP. Save a recipe for each edited sheet before closing. A voxel project includes only guides you explicitly send to it.</p>
      <p>File → Import game sprites opens a Doom, Freedoom or Chex WAD, DUKE3D.GRP or a FLARE mods folder. Pose views groups the directions for one pose. Step through poses with the arrows, or switch to Edit sheet to adjust rectangles and pivots. The Frames filter changes only what you see.</p>
      <p>File → Import Reference Image (PNG) accepts guides up to 512 × 512 pixels and 4 MiB. If a guide exceeds its plane, review the new dimensions before growing the grid or starting a new project. One Undo reverses a grid expansion and its import together.</p>
      <p>Edit → Project Palette lets you edit up to 256 swatches, choose Doom PLAYPAL or Kestrel, import a palette file or pull colours from a PNG. Editing a swatch recolours all voxels that use it. The PNG guide keeps its own colours. Type “palette” to open the editor.</p>
      <h3>Workspaces</h3>
      <p>Switch tabs to change your layout. Each tab keeps its own panels, cameras and links. Add a workspace with + or duplicate the current one from its menu. Double-click a tab to rename it or drag to reorder.</p>
      <h3>Find a command</h3>
      <p>Press / to enter a command. Try “brush size 3”, “cursor 8 8 8” or “zoom 150”. Choose a camera by clicking its window or using the target selector. Hovering previews a voxel without changing the command target. Ctrl/Cmd + K opens the Command List. Use Window → Command History to save editing commands as a macro. Run saved macros from Window → Macros.</p>
      <h3>Choose your controls</h3>
      <p>Use Edit → Settings → Controls to choose a profile or combine devices. In the default profile, arrows move the ghost, Page Up and Page Down change depth, Enter applies the tool and P places the cursor. Press V to switch views.</p>
      <h3>Move or combine panels</h3>
      <p>Drag a title to an edge to split the space, or drop it in the centre to group panels as tabs. Drag dividers to resize. Click the icon beside a title to change the panel type. Swap trades places with an existing panel.</p>
      <h3>Make room to work</h3>
      <p>Double-click a title to maximize it. Press Escape to restore. Close a panel with × and reopen it from Window. Closing panels leaves the model intact.</p>
      <h3>One tool, multiple angles</h3>
      <p>Open Four views or use Window → New 3D Viewport. Select, Add, Erase and Paint (1–4) apply in every viewport. The ghost previews the same cells everywhere. Dashes indicate hidden cells or an invalid target.</p>
      <h3>Place the 3D cursor</h3>
      <p>Shift-click a voxel, choose 3D Cursor (C) or enter XYZ in Window → 3D Cursor. The orange ring stays put as the ghost follows your pointer. Select a voxel to mark it in cyan. Escape clears the selection.</p>
      <h3>Navigate each view</h3>
      <p>Drag with Select or the middle mouse button to orbit. With rotation locked, these drags pan and drawing tools still edit. Shift-drag to pan and scroll to zoom at the pointer. Press F to focus the hovered cell or the cursor. Home frames the model. In axis views the image button shows the corresponding reference.</p>
      <h3>Use the navigation gizmo</h3>
      <p>Drag to orbit or choose a face, edge, corner or axis. Choose the current face again to flip. Use the arrows to roll and the home button to reset. Set defaults in Settings → Viewport or override them in a viewport’s options.</p>
      <h3>Link views</h3>
      <p>Enable the chain button in two or more viewports to share zoom and pan while keeping their angles and grids independent.</p>
      <p>Layouts are stored in this browser when available.</p>
    </div>
    <footer><button className="primary" onClick={dismiss}>Done</button></footer>
  </Dialog>;
}

function LocalGizmo({id,dismiss}){
  const {desk,prefs}=useContext(Session);
  const [overrides,setOverrides]=useState(()=>desk.getGizmo(id));
  return <Dialog title="Navigation gizmo" dismiss={dismiss}>
    <div className="gizmo-preferences">
      <Options title={title(id)} rows={viewportOptions} prefs={{...prefs,...overrides}} reset={{}}
        change={patch=>setOverrides(previous=>Object.keys(patch).length?{...previous,...patch}:{})}>
        <p className="settings-note">Changes apply to this viewport. Restore defaults to follow Settings → Viewport.</p>
      </Options>
    </div>
    <footer>
      <button onClick={dismiss}>Cancel</button>
      <button className="primary" onClick={()=>{desk.setGizmo(id,overrides);dismiss();}}>Apply</button>
    </footer>
  </Dialog>;
}

function Workspace(state){
  const {busy,modal}=state;
  const {prefs,updatePrefs,temporary}=usePreferences();
  const [warning,warn]=useState('');
  useEffect(()=>{
    if(!warning)return;
    const timeout=setTimeout(()=>warn(''),3400);
    return ()=>clearTimeout(timeout);
  },[warning]);
  async function toggleFullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    }catch{warn('The browser blocked the fullscreen request.');}
  }
  const [desk]=useState(()=>createLayout(state.doc.example?'reconstruction':'layout'));
  const dimensions=useRef(state.doc.size);
  useLayoutEffect(()=>{
    if(dimensions.current!==state.doc.size)desk.frameDocument();
    dimensions.current=state.doc.size;
  },[desk,state.doc.size]);
  const [compact,narrow]=useState(small.matches);
  const {screen,pinned}=desk;
  function go(next){desk.current.screen=next;desk.queue();desk.publish();}
  function pin(index){desk.current.pinned=index;desk.queue();desk.publish();}
  const [menu,setMenu]=useState(null),[popupType,dialog]=useState(null);
  const sheets=useSheets(warn,files=>dialog({gameImport:true,files}));
  const projects=useProjects({...state,showReconstruction:()=>{
    dialog(null);
    const layout=desk.items.find(tab=>tab.template==='layout');
    if(layout)desk.switchTo(layout.id);
    else desk.create('Model','layout');
    if(compact)go('viewport');
    else if(!desk.api.panels.some(panel=>isView(panel.id)&&panel.api.isVisible))desk.open('viewport');
    warn('Voxel project created. Save to keep the editable model.');
  },replaceDocument:doc=>{
    state.replaceDocument(doc);
    if(doc.example==='shifted'){
      const tutorial=desk.items.find(tab=>tab.template==='reconstruction');
      if(tutorial)desk.switchTo(tutorial.id);
      else desk.create('Reference Alignment','reconstruction');
      desk.current.pinned=null;
      if(compact)go('properties');
    }
  }},warn);
  const model={...state,...projects,busy:busy||projects.working};
  const editing=useEditing(model,compact,go);
  const [,refresh]=useState(0);
  desk.publish=()=>refresh(n=>n+1);
  const popup=(e,items)=>setMenu(menu?.trigger===e.currentTarget?null:{
    trigger:e.currentTarget,anchor:e.type==='contextmenu'?{left:e.clientX,bottom:e.clientY}:e.currentTarget.getBoundingClientRect(),items
  });
  useEffect(()=>{
    const resize=()=>{
      if(small.matches){
        dialog(current=>current?.reconstruct?current:null);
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
  const base={...model,...editing,pinned,pin,desk,popup,compact,screen,go,dialog,sheets,
    prefs,updatePrefs,temporary,resetInterface:()=>updatePrefs(interfaceDefaults),toggleFullscreen};
  const system=useCommands(base,actions,!!(menu||popupType||modal||projects.prompt||projects.working));
  const session={...base,...system};
  return <Session.Provider value={session}>
    <div className={'workbench'+(compact?' compact':'')+(prefs.status?'':' no-status')}
      data-density={prefs.density} data-line-mode={system.lineMode} aria-busy={model.busy}>
      <AppBar/>
      <WorkspaceTabs/>
      {!modal&&<input hidden multiple type="file" accept="image/png" aria-label="Open sprite sheets" ref={sheets.picker}
        onChange={e=>{sheets.add(e.target.files);e.target.value='';}}/>}
      {compact?<Compact key={desk.active}/>:<div className="desktop">
        <DockviewReact theme={theme} components={components} defaultTabComponent={PanelTab}
          singleTabMode="fullwidth" rightHeaderActionsComponent={Actions} watermarkComponent={Empty}
          disableFloatingGroups onReady={({api})=>desk.attach(api)}/>
      </div>}
      <div className="line-slot">
        {system.lineMode==='anchored'&&<CommandLine session={session} mode="anchored"/>}
        {system.quickOpen&&<div className="quick-entry"><CommandLine session={session} mode="quick"/></div>}
      </div>
      <StatusBar/>
      <NumberPad pad={system.precisionInput.pad}/>
      {projects.dialogContent}
      {modal==='import'&&<ReferenceImport session={session}/>}
      {popupType==='grid'&&<GridSettings session={session} dismiss={dismiss}/>}
      {popupType==='palette'&&<ProjectPalette session={session} dismiss={dismiss}/>}
      {popupType?.sheetGuide&&<SheetGuide session={session} {...popupType.sheetGuide} dismiss={dismiss}/>}
      {popupType?.gameImport&&<GameImport session={session} initial={popupType.files} dismiss={dismiss}/>}
      {popupType?.reconstruct&&<Reconstruction session={session} initial={popupType.method} dismiss={dismiss}/>}
      {popupType?.sprite&&<SpriteExport session={session} source={popupType.sprite} dismiss={dismiss}/>}
      {menu&&<MenuList menu={menu} close={()=>setMenu(null)}/>}
      {popupType==='guide'&&<LayoutHelp dismiss={dismiss}/>}
      {popupType?.gizmo&&<LocalGizmo id={popupType.gizmo} dismiss={dismiss}/>}
      {['preferences','controls','storage','status','commands','viewport'].includes(popupType)&&
        <Settings controls={system.controls} commands={system.commands} prefs={prefs} updatePrefs={updatePrefs}
          commandMode={system.lineMode} setCommandMode={system.setLineMode}
          temporary={temporary||desk.temporary} initial={popupType==='preferences'?'interface':popupType} dismiss={dismiss}/>}
      {(warning||system.message||system.playing)&&<div className="command-notice" role="status">
        {system.playing?<button onClick={system.stop}>Stop macro</button>:warning||system.message}
      </div>}
      {['rename','create','duplicate','delete','reset'].includes(popupType)&&<WorkspaceDialog action={popupType} dismiss={dismiss}/>}
    </div>
  </Session.Provider>;
}

launch(Workspace,()=>location.hash==='#kestrel'?null:starter('cube'));
