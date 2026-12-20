import React,{createContext,useContext,useEffect,useRef,useState} from 'react';
import {
  Box,Layers,History,SlidersHorizontal,Palette as Swatches,Upload,Pin,PinOff,
  Grid3X3,Focus,Minus,Plus,TriangleAlert,Mouse,ChevronDown,Check,Undo2,Redo2
} from 'lucide-react';
import {Inspect,ReferenceList,Palette,IconButton,tools,toolHelp} from './studio.jsx';
import {palette,names} from './generated.js';
import {createViewport} from './viewport.js';
import {views} from './model.js';
import {title} from './layout.js';

export const Session=createContext(null);
export const icons={viewport:Box,references:Layers,properties:SlidersHorizontal,palette:Swatches,history:History};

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

function Viewport({api:{id}}){
  const {cells,edit,doc,slot,desk,toolFor,setTool}=useContext(Session);
  const tool=doc.blocked?'orbit':toolFor(id);
  const canvas=useRef(),renderer=useRef(),coords=useRef(),apply=useRef();
  const [camera,readCamera]=useState(()=>desk.cameras[id]||{});
  apply.current=(point,s)=>edit(point,s,tool);
  useEffect(()=>{
    const instance=createViewport(canvas.current,(...args)=>apply.current(...args),xyz=>{
      if(coords.current)coords.current.textContent=xyz?'X '+xyz[0]+'   Y '+xyz[1]+'   Z '+xyz[2]:'';
    },{
      compact:true,camera:desk.cameras[id],
      onCamera:next=>{
        desk.cameras[id]=next;
        readCamera(next);
        desk.queue();
      }
    });
    renderer.current=instance;
    readCamera(instance.getCamera());
    return ()=>instance.destroy();
  },[id,desk]);
  useEffect(()=>renderer.current.setCells(cells,palette),[cells]);
  useEffect(()=>renderer.current.setTool(tool,slot),[tool,slot]);
  return <section className="viewport" data-view={id} aria-label={title(id)} onPointerDownCapture={()=>{desk.last=id;}}>
    <div className="view-tools">
      {tools.map(([t,Icon,name,num])=><button key={t} aria-label={name} title={name+' ('+num+')'}
        aria-pressed={tool===t} disabled={doc.blocked&&t!=='orbit'} onClick={()=>setTool(id,t)}><Icon/><span>{name}</span></button>)}
      <div className="view-selector">
        <select aria-label="Camera angle" value={camera.view||'Orbit'} onChange={e=>renderer.current.setView(e.target.value)}>
          <option value="Orbit">Orbit</option><option>Front</option><option>Side</option><option>Top</option>
        </select><ChevronDown size={13}/>
      </div>
      <IconButton label="Toggle grid" icon={Grid3X3} active={camera.grid} aria-pressed={camera.grid}
        onClick={()=>renderer.current.setGrid(!camera.grid)}/>
      <IconButton label="Reset camera" icon={Focus} onClick={()=>renderer.current.reset()}/>
    </div>
    <div className="world">
      <canvas className="space" aria-label="Kestrel voxel model" ref={canvas} tabIndex="0"/>
      {doc.blocked&&<div className="stale"><TriangleAlert/>No intersection · Previous model</div>}
      <div className="position" ref={coords}/>
    </div>
    <div className="view-footer">
      <span><Mouse size={14}/>{toolHelp[tool]}</span>
      <IconButton icon={Minus} label="Zoom out" onClick={()=>renderer.current.zoom(-1)}/>
      <output aria-label="Zoom">{Math.round((camera.scale||1)*100)}%</output>
      <IconButton icon={Plus} label="Zoom in" onClick={()=>renderer.current.zoom(1)}/>
    </div>
  </section>;
}

export const components={viewport:Viewport,references:References,properties:Properties,palette:Colours,history:Steps};
