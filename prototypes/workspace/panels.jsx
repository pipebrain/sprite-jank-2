import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {
  Box,Layers,History,SlidersHorizontal,Palette as Swatches,Upload,Crosshair,BoxSelect,Boxes,Clock3,Workflow,ScanLine,Search,ListChecks,
  Grid3X3,Focus,Minus,Plus,TriangleAlert,Mouse,ChevronDown,Check,Undo2,Redo2,
  PencilRuler,Lock,LockOpen,Scan,RotateCcw,Link2,SquareTerminal,Settings2,Image,Images,Scissors,Film,Archive,Crop
} from 'lucide-react';
import {ReferenceList,IconButton} from './studio.jsx';
import {createViewport,isStrokeTool} from './viewport.js';
import {Alignment,Silhouettes,Occupancy} from './inspectors.jsx';
import {drawOverlays} from './markers.js';
import {ToolPanel,ToolSettings,Colours,CursorPanel,GhostPanel} from './editing.jsx';
import {CommandLine,CommandList,CommandHistory,Macros} from './omnibar.jsx';
import {AxisGuide} from './axes.jsx';
import {drawReference} from './reference-overlay.js';
import {title} from './layout.js';
import {cameraLabels,flipAxes} from './commands.js';
import {fitLinkedViews,navigate} from './navigation.js';
import {TransformHandles} from './transform-handles.jsx';
import {describe} from './precision.js';
import {Sources,SliceSettings,FrameList,FrameDetails,SheetOutput} from './sheet-panels.jsx';
import {SheetPreview} from './sheet-preview.jsx';

export const Session=createContext(null);
export const icons={tools:PencilRuler,viewport:Box,references:Layers,properties:SlidersHorizontal,palette:Swatches,history:History,
  settings:Settings2,console:SquareTerminal,cursor:Crosshair,ghost:BoxSelect,silhouettes:ScanLine,
  occupancy:Boxes,commandList:ListChecks,commandHistory:Clock3,macros:Workflow,
  sheets:Images,slicing:Scissors,sheet:Image,frames:Film,frame:Crop,sheetOutput:Archive};

function References(){
  const state=useContext(Session);
  return <aside className="refs">
    {state.doc.refs.length?<ReferenceList {...state}/>:<p className="project-empty">No reference images. Import a PNG to use as a guide.</p>}
    <button className="secondary import" onClick={()=>state.run('file.import')} disabled={state.busy}><Upload/>Import PNG</button>
  </aside>;
}

function Steps(){
  const {stack,busy,historyStep}=useContext(Session);
  const now=stack.past.length;
  const selected=useRef(null);
  useEffect(()=>{
    // scrollIntoView can return a Promise. React expects a cleanup function or nothing.
    selected.current?.scrollIntoView({block:'nearest'});
  },[stack]);
  const jump=to=>{
    for(let i=0;i<Math.abs(now-to);i++)historyStep(to>now?'redo':'undo');
  };
  return <div className="steps">
    <div className="step-controls">
      <IconButton icon={Undo2} label="Previous step" disabled={busy||!now} onClick={()=>historyStep('undo')}/>
      <IconButton icon={Redo2} label="Next step" disabled={busy||!stack.future.length} onClick={()=>historyStep('redo')}/>
      <small>{now+1} / {now+stack.future.length+1}</small>
    </div>
    <div className="step-list">{[...stack.past,stack.present,...stack.future].map((state,i)=>
      <button key={i} aria-current={i===now?'step':undefined} ref={i===now?selected:null}
        className={i>now?'future':''} disabled={busy} onClick={()=>jump(i)}>
        <small>{String(i+1).padStart(2,'0')}</small>{state.label||'Open Kestrel'}{i===now&&<Check/>}
      </button>
    )}</div>
  </div>;
}

const windowFor=Panel=>function Window(){return <Panel session={useContext(Session)}/>;};
function Console(){return <CommandLine session={useContext(Session)} mode="docked"/>;}
const refAxes={Front:0,Back:0,Side:1,Left:1,Top:2,Bottom:2};

function overlays(ctx,view,model,ids,ratio,markers){
  if(markers.reference)drawReference(ctx,view,markers.reference,markers.camera);
  drawOverlays(ctx,view,model,ids,ratio,markers);
}

function Viewport(props){
  const {documentId,doc}=useContext(Session);
  return <SceneViewport key={documentId+':'+doc.size.join()} {...props}/>;
}

function SceneViewport({api:{id}}){
  const session=useContext(Session);
  const {cells,doc,slot,desk,tool,gesture,operation,toolName,preview,markers,compact,slice}=session;
  const run=(key,...args)=>session.runAt(id,key,...args);
  const gizmo={...session.prefs,...desk.getGizmo(id)};
  // A workspace switch can reuse the same panel ID and DOM node. configure()
  // supplies a new camera map even when the model and tools are unchanged.
  const {cameras}=desk;
  const canvas=useRef(),renderer=useRef(),commit=useRef();
  const [camera,readCamera]=useState(()=>cameras[id]||{});
  const refIndex=refAxes[camera.view],opacity=desk.current.overlays[compact?'compact':id];
  const ref=doc.refs[refIndex];
  const source=doc.example||ref?.enabled?ref:null;
  const linked=!!desk.linked?.includes(id);
  commit.current=session;
  useEffect(()=>{
    const instance=createViewport(canvas.current,(...args)=>commit.current.applyAt(id,...args),(xyz,action)=>{
      if(!xyz||(!desk.keyboardTarget&&desk.hovered===id))preview(id,xyz,action);
    },{
      compact:true,camera:cameras[id],drawOverlays:overlays,
      resolveInput:gesture=>commit.current.controls.resolve(gesture),
      onInput:key=>commit.current.runAt(id,key),
      onStroke:(...args)=>commit.current.strokeAt(id,...args),
      onMarquee:(...args)=>commit.current.onMarquee(...args),
      onCamera:readCamera,
      onResize:()=>{if(desk.linked.includes(id))fitLinkedViews(desk);},
      onNavigate:(next,command)=>{
        const previous=desk.cameras[id];
        const changed=previous?.view!==next.view||flipAxes(previous).join()!==flipAxes(next).join();
        navigate(desk,id,next,command);
        if(changed)desk.publish();
      }
    });
    desk.renderers.set(id,{...instance,syncCamera(next){
      instance.setCamera(next,false);
      readCamera(instance.getCamera());
    }});
    renderer.current=instance;
    cameras[id]={...cameras[id],...instance.getCamera()};
    // Refresh the target selector after the canvas has acquired its dimensions.
    desk.publish();
    if(desk.linked.includes(id))fitLinkedViews(desk);
    readCamera(instance.getCamera());
    return ()=>{
      if(desk.hovered===id)desk.hovered=null;
      preview(id,null);
      desk.renderers.delete(id);
      desk.publish();
      instance.destroy();
      if(desk.linked.includes(id))fitLinkedViews(desk);
    };
  },[id,desk,cameras,preview]);
  useEffect(()=>{renderer.current.setCells(cells,doc.palette);},[id,cameras,cells,doc.palette]);
  useEffect(()=>{renderer.current.setConstruction(session.construction);},[id,cameras,session.construction]);
  useEffect(()=>{renderer.current.setSlice(slice);},[id,cameras,slice]);
  const p=session.precision;
  useEffect(()=>{renderer.current.setTool(gesture,slot,operation,p.through);},[id,cameras,gesture,slot,operation,p.through]);
  useEffect(()=>{
    const reference=source&&opacity?{source,index:refIndex,opacity:opacity/100,palette:doc.palette}:null;
    renderer.current.setMarkers(reference?{...markers,reference,camera}:markers);
  },[id,cameras,markers,camera,source,refIndex,opacity,doc.palette]);
  function contextMenu(e){
    if(!session.prefs.contextMenus||e.defaultPrevented||session.controls.resolve('Mouse3')||
       e.altKey||e.shiftKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    desk.selectView(id);
    session.popup(e,[
      ['Enter command…',SquareTerminal,()=>run('commands.open')],
      ['Search commands…',Search,()=>run('panel.commandList')],null,
      ['Frame all',Scan,()=>run('view.frame')],['Focus on 3D cursor',Focus,()=>run('view.cursor')],
      ['Toggle grid',Grid3X3,()=>run('view.grid')],['Reset camera',RotateCcw,()=>run('view.reset')]
    ]);
  }
  const {ghost,cursor}=markers;
  const dragHint=isStrokeTool(gesture)?'Drag to edit':camera.locked?'Drag to pan':'Drag to orbit';
  const affected=['erase','paint','add'].includes(ghost?.operation)?ghost.points.length:null;
  return <section className="viewport" data-view={id} aria-label={title(id)}
    data-tool={tool} data-cursor={cursor.join()} data-ghost={ghost?.point.join()||''}
    data-operation={operation} data-affected={affected}
    data-selection={session.selectedPoints.length} data-select-mode={p.selectMode}
    data-handle-focus={p.handle} data-transform-target={p.target}
    data-transform={p.spec?.kind??''} data-invalid={p.invalid}
    data-command-target={session.target===id}
    onPointerDownCapture={()=>{desk.selectView(id);desk.keyboardTarget=false;}}
    onFocusCapture={()=>desk.selectView(id)}>
    <div className="view-tools" role="group" aria-label="View controls">
      <div className="view-selector">
        <select aria-label="Camera angle" value={camera.view||'Orbit'} onChange={e=>{run('view.'+e.target.value.toLowerCase());e.target.blur();}}>
          <option value="Orbit">Orbit</option>
          {Object.entries(cameraLabels).filter(([name])=>name!=='Orbit').map(([name,label])=>
            <option key={name} value={name}>{label}</option>)}
        </select><ChevronDown size={13}/>
      </div>
      {source&&<IconButton label={opacity?'Hide reference overlay':'Show reference overlay'} icon={Image}
        active={!!opacity} aria-pressed={!!opacity} onClick={()=>run('view.reference')}/>}
      {!compact&&<IconButton label={linked?'Unlink navigation':'Link navigation'} icon={Link2}
        title={linked?'Unlink navigation':desk.linked.length?'Join linked views for pan, zoom and focus':'Link navigation, then select the chain in another view'}
        active={linked} aria-pressed={linked} onClick={()=>run('view.link')}/>}
      <IconButton label={camera.locked?'Unlock rotation':'Lock rotation'} icon={camera.locked?Lock:LockOpen}
        active={camera.locked} aria-pressed={!!camera.locked} onClick={()=>run('view.lock')}/>
      <IconButton label="Toggle grid" icon={Grid3X3} active={camera.grid} aria-pressed={camera.grid}
        onClick={()=>run('view.grid')}/>
      <IconButton label="Focus on 3D cursor" icon={Focus} onClick={()=>run('view.cursor')}/>
      <IconButton label="Frame all" icon={Scan} onClick={()=>run('view.frame')}/>
      <IconButton label="Reset camera" icon={RotateCcw} onClick={()=>run('view.reset')}/>
    </div>
    <div className="world">
      <canvas className="space" aria-label={session.projectName+' voxel model'} ref={canvas} tabIndex="0" onContextMenu={contextMenu}
        onPointerEnter={()=>{desk.hovered=id;}} onPointerMove={()=>{desk.hovered=id;desk.keyboardTarget=false;}}
        onPointerLeave={()=>{if(desk.hovered===id)desk.hovered=null;}}/>
      <TransformHandles session={session} renderer={renderer} id={id} camera={camera}/>
      {gizmo.gizmoVisible&&<AxisGuide camera={camera} renderer={renderer} run={run} prefs={gizmo}/>}
      {source&&!!opacity&&<label className="reference-opacity">
        <Image size={14}/><input type="range" min="5" max="100" aria-label="Reference opacity" value={opacity}
          onChange={e=>session.runAt(id,'view.reference',+e.target.value)}/>{opacity}%
      </label>}
      {doc.blocked&&<div className="stale"><TriangleAlert/>No intersection · Previous model</div>}
    </div>
    <div className="view-footer">
      {p.spec?<div className={'transform-preview'+(p.invalid?' problem':'')}>
        <b title={p.invalid||describe(p.spec)}>{p.invalid||describe(p.spec)+' · '+p.affected+
          (p.target==='selection'?' selected':' changed')}</b>
        {session.target===id&&<>
          <button aria-label="Cancel preview" onClick={p.cancel}>Cancel</button>
          <button aria-label="Apply preview" disabled={!!p.invalid} onClick={p.apply}>Apply</button>
        </>}
      </div>:<span className={ghost?.invalid||ghost?.operation==='erase'?'invalid':''}>{ghost?<><Box size={13}/>
        {affected!==null&&<strong>{operation[0].toUpperCase()+operation.slice(1)} · {affected} {affected===1?'voxel':'voxels'}</strong>}
        <span className="ghost-position">{ghost.point.map((n,i)=>'XYZ'[i]+' '+n).join('  ')}</span></>:
        <><Mouse size={14}/>{toolName} · {p.kind&&p.bounds?
          (p.kind==='select'?session.selectedPoints.length+' selected':p.handle.toUpperCase()+' · '+p.target):
          slice?'XYZ'[slice.axis]+' '+slice.index:dragHint}</>}</span>}
      <IconButton icon={Minus} label="Zoom out" onClick={()=>run('view.zoomOut')}/>
      <output aria-label="Zoom">{Math.round((camera.scale||1)*100)}%</output>
      <IconButton icon={Plus} label="Zoom in" onClick={()=>run('view.zoomIn')}/>
    </div>
  </section>;
}

export const components={
  sheets:windowFor(Sources),slicing:windowFor(SliceSettings),sheet:windowFor(SheetPreview),
  frames:windowFor(FrameList),frame:windowFor(FrameDetails),sheetOutput:windowFor(SheetOutput),
  viewport:Viewport,tools:windowFor(ToolPanel),settings:windowFor(ToolSettings),palette:windowFor(Colours),
  cursor:windowFor(CursorPanel),ghost:windowFor(GhostPanel),references:References,properties:windowFor(Alignment),
  silhouettes:windowFor(Silhouettes),occupancy:windowFor(Occupancy),history:Steps,console:Console,
  commandList:windowFor(CommandList),commandHistory:windowFor(CommandHistory),macros:windowFor(Macros)
};
