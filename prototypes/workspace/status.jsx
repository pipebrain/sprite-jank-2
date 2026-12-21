import React,{useContext,useEffect,useState} from 'react';
import {HardDrive,TriangleAlert} from 'lucide-react';
import {Session} from './panels.jsx';
import {actions} from './editing.jsx';
import {size} from './model.js';
import {names,palette} from './generated.js';
import './status.css';

// Measure the browser's animation cadence. The voxel image is cached and
// redraws on demand, so counting scene rebuilds would show zero while idle.
function FrameRate(){
  const [fps,setFps]=useState(null);
  useEffect(()=>{
    let start,count=0,frame;
    function tick(now){
      if(start===undefined)start=now;
      else count++;
      if(now-start>=1000){
        setFps(Math.round(count*1000/(now-start)));
        start=now;
        count=0;
      }
      frame=requestAnimationFrame(tick);
    }
    function reset(){
      cancelAnimationFrame(frame);
      start=undefined;
      count=0;
      if(!document.hidden)frame=requestAnimationFrame(tick);
    }
    reset();
    document.addEventListener('visibilitychange',reset);
    return ()=>{
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange',reset);
    };
  },[]);
  return <span data-field="fps" title="Browser animation frames per second">{fps??'—'} FPS</span>;
}

export function StatusBar(){
  const {prefs,doc,busy,cells,markers,tool,slot,desk,dialog,temporary,controls}=useContext(Session);
  const [warn,setWarn]=useState(false);
  const unsaved=desk.temporary||temporary||controls.temporary;
  useEffect(()=>{
    if(prefs.status||!unsaved){setWarn(false);return;}
    setWarn(true);
    const timer=setTimeout(()=>setWarn(false),4800);
    return ()=>clearTimeout(timer);
  },[unsaved,prefs.status]);
  if(!prefs.status)return warn||doc.blocked?<div role="alert" className="command-notice">
    {doc.blocked&&'Check alignment. '}{warn&&'Local storage unavailable. Some settings will be lost on reload.'}
  </div>:null;
  const label=desk.temporary?'Session layouts only':unsaved?'Session settings only':'Layouts saved locally';
  return <footer className="status" aria-label="Status bar">
    {doc.blocked&&<span role="alert" className="problem"><i/>Check alignment</span>}
    <div className="status-fields">
      {prefs.statusEngine&&!doc.blocked&&<span data-field="engine"><i/>{busy?'Rebuilding…':'WASM ready'}</span>}
      {prefs.statusDimensions&&<span className="grid-size" data-field="dimensions">{size.join(' × ')}</span>}
      {prefs.statusVoxels&&<span data-testid="count" data-field="voxels">{cells.length.toLocaleString('en-US')} {cells.length===1?'voxel':'voxels'}</span>}
      {prefs.statusEdits&&<span className="edits" data-field="edits">{doc.edits.size} edited</span>}
      {prefs.statusTool&&<span className="workspace-tool" data-field="tool">{actions.find(a=>a[0]===tool)?.[2]}</span>}
      {prefs.statusColour&&<span data-field="colour" title={palette[slot]}>
        <i style={{background:palette[slot]}}/>{names[slot]}</span>}
      {prefs.statusGhost&&<span data-field="ghost">Ghost {markers.ghost?.point.join(' · ')??'—'}</span>}
      {prefs.statusCursor&&<span data-field="cursor">Cursor {markers.cursor.join(' · ')}</span>}
      {prefs.statusFps&&<FrameRate/>}
    </div>
    {(prefs.statusStorage||unsaved)&&<button data-field="storage" className={'storage-state'+(unsaved?' warning':'')}
      aria-label={label} onClick={()=>dialog('storage')} title={label+' · Open storage settings'}>
      {unsaved?<TriangleAlert/>:<HardDrive/>}<span>{label}</span>
    </button>}
  </footer>;
}
