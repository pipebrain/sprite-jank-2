import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {
  Box,Layers,History,SlidersHorizontal,Palette as Swatches,Upload,Pin,PinOff,
  Grid3X3,Focus,Minus,Plus,TriangleAlert,Mouse,ChevronDown,Check,Undo2,Redo2,
  PencilRuler,Lock,LockOpen,Scan,RotateCcw,Link2
} from 'lucide-react';
import {Inspect,ReferenceList,Palette,IconButton} from './studio.jsx';
import {palette,names} from './generated.js';
import {createViewport} from './viewport.js';
import {views} from './model.js';
import {drawOverlays} from './markers.js';
import {ToolPanel,actions} from './editing.jsx';
import {title} from './layout.js';
import {fitLinkedViews,navigate,toggleNavigation} from './navigation.js';

export const Session=createContext(null);
export const icons={tools:PencilRuler,viewport:Box,references:Layers,properties:SlidersHorizontal,palette:Swatches,history:History};

function References(){
  const state=useContext(Session);
  return <aside className="refs">
    <ReferenceList {...state}/>
    <button className="secondary import" onClick={()=>state.show('import')} disabled={state.busy}><Upload/>Import PNG</button>
  </aside>;
}

function Properties(){
  const {doc,pinned,pin,active,report,update,show,openMask}=useContext(Session);
  const index=pinned??active;
  return <aside className="inspector">
    <div className="inspecting">
      <Layers size={15}/>{views[index].label} reference
      <IconButton icon={pinned===null?Pin:PinOff} label={pinned===null?'Pin reference':'Unpin reference'}
        active={pinned!==null} aria-pressed={pinned!==null} onClick={()=>pin(pinned===null?active:null)}/>
    </div>
    <Inspect report={report} source={doc.refs[index]} active={index} update={changes=>update(changes,index)}
      show={action=>action==='mask'?openMask(index):show(action)} blocked={doc.blocked}/>
  </aside>;
}

function Colours(){
  const {slot,choose}=useContext(Session);
  return <div className="swatches">
    <Palette slot={slot} choose={choose}/>
    <div className="pigment">
      <i style={{background:palette[slot]}}/>
      <div>{names[slot]}<small>{palette[slot]}</small></div>
    </div>
  </div>;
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

function Tools(){
  return <ToolPanel session={useContext(Session)}/>;
}

function Viewport({api:{id}}){
  const {cells,doc,slot,desk,tool,preview,apply,markers,compact}=useContext(Session);
  // A workspace switch can reuse the same panel ID and DOM node. configure()
  // supplies a new camera map even when the model and tools are unchanged.
  const {cameras}=desk;
  const canvas=useRef(),renderer=useRef(),commit=useRef();
  const [camera,readCamera]=useState(()=>cameras[id]||{});
  const linked=!!desk.linked?.includes(id);
  commit.current=apply;
  useEffect(()=>{
    const instance=createViewport(canvas.current,(...args)=>commit.current(...args),(xyz,action)=>{
      if(!xyz||desk.hovered===id)preview(id,xyz,action);
    },{
      compact:true,camera:cameras[id],drawOverlays,
      onCamera:readCamera,
      onResize:()=>{if(desk.linked.includes(id))fitLinkedViews(desk);},
      onNavigate:(next,command)=>navigate(desk,id,next,command)
    });
    desk.renderers.set(id,{...instance,syncCamera(next){
      instance.setCamera(next,false);
      readCamera(instance.getCamera());
    }});
    renderer.current=instance;
    cameras[id]={...cameras[id],...instance.getCamera()};
    if(desk.linked.includes(id))fitLinkedViews(desk);
    readCamera(instance.getCamera());
    return ()=>{
      if(desk.hovered===id)desk.hovered=null;
      preview(id,null);
      desk.renderers.delete(id);
      instance.destroy();
      if(desk.linked.includes(id))fitLinkedViews(desk);
    };
  },[id,desk,cameras,preview]);
  useEffect(()=>{renderer.current.setCells(cells,palette);},[id,cameras,cells]);
  useEffect(()=>{renderer.current.setTool(tool,slot);},[id,cameras,tool,slot]);
  useEffect(()=>{renderer.current.setMarkers(markers);},[id,cameras,markers]);
  const {ghost,cursor}=markers;
  const [,,name]=actions.find(a=>a[0]===tool);
  return <section className="viewport" data-view={id} aria-label={title(id)}
    data-tool={tool} data-cursor={cursor.join()} data-ghost={ghost?.point.join()||''}
    onPointerDownCapture={()=>{desk.last=id;}}>
    <div className="view-tools" role="group" aria-label="View controls">
      <div className="view-selector">
        <select aria-label="Camera angle" value={camera.view||'Orbit'} onChange={e=>{renderer.current.setView(e.target.value);e.target.blur();}}>
          <option value="Orbit">Orbit</option><option>Front</option><option>Back</option>
          <option value="Side">Side (+X)</option><option>Left</option><option>Top</option><option>Bottom</option>
        </select><ChevronDown size={13}/>
      </div>
      {!compact&&<IconButton label={linked?'Unlink navigation':'Link navigation'} icon={Link2}
        title={linked?'Unlink navigation':desk.linked.length?'Join linked views for pan, zoom and focus':'Link navigation, then select the chain in another view'}
        active={linked} aria-pressed={linked} onClick={()=>toggleNavigation(desk,id)}/>}
      <IconButton label={camera.locked?'Unlock rotation':'Lock rotation'} icon={camera.locked?Lock:LockOpen}
        active={camera.locked} aria-pressed={!!camera.locked} onClick={()=>renderer.current.setCamera({locked:!camera.locked})}/>
      <IconButton label="Toggle grid" icon={Grid3X3} active={camera.grid} aria-pressed={camera.grid}
        onClick={()=>renderer.current.setGrid(!camera.grid)}/>
      <IconButton label="Focus on 3D cursor" icon={Focus} onClick={()=>renderer.current.focus(cursor)}/>
      <IconButton label="Frame all" icon={Scan} onClick={()=>renderer.current.frameAll()}/>
      <IconButton label="Reset camera" icon={RotateCcw} onClick={()=>renderer.current.reset()}/>
    </div>
    <div className="world">
      <canvas className="space" aria-label="Kestrel voxel model" ref={canvas} tabIndex="0"
        onPointerEnter={()=>{desk.hovered=id;}} onPointerMove={()=>{desk.hovered=id;}}
        onPointerLeave={()=>{if(desk.hovered===id)desk.hovered=null;}}/>
      {doc.blocked&&<div className="stale"><TriangleAlert/>No intersection · Previous model</div>}
    </div>
    <div className="view-footer">
      <span className={ghost?.invalid?'invalid':''}>{ghost?<><Box size={13}/>{ghost.point.map((n,i)=>'XYZ'[i]+' '+n).join('  ')}</>:
        <><Mouse size={14}/>{name} · Drag to {camera.locked?'pan':'orbit'}</>}</span>
      <IconButton icon={Minus} label="Zoom out" onClick={()=>renderer.current.zoom(-1)}/>
      <output aria-label="Zoom">{Math.round((camera.scale||1)*100)}%</output>
      <IconButton icon={Plus} label="Zoom in" onClick={()=>renderer.current.zoom(1)}/>
    </div>
  </section>;
}

export const components={tools:Tools,viewport:Viewport,references:References,properties:Properties,palette:Colours,history:Steps};
