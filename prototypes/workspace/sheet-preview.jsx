import React,{useLayoutEffect,useRef,useState} from 'react';
import {Scissors,FileImage,Plus,Minus,Scan,Undo2,Redo2,MousePointer2,Crosshair,Hand,FolderOpen,ChevronLeft,ChevronRight} from 'lucide-react';
import {IconButton} from './studio.jsx';
import {Thumb} from './sheet-panels.jsx';
import {clamp,resizeFrame} from './use-sheets.js';

export function SheetPreview({session:{sheets:p}}){
  return <div className="sp-stage" onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect='copy';}}
    onDrop={e=>{e.preventDefault();p.add(e.dataTransfer.files);}}>
    {p.sheet?<Review key={p.current.id} p={p}/>:<div className="sp-start">
      <div className="sp-emblem"><FileImage/><Scissors/></div>
      <h2>{p.current?.error?'Cannot open sheet':p.processing?'Reading '+p.current.name:'Slice a sprite sheet'}</h2>
      {p.current?.error?<p role="alert">{p.current.error}</p>:<p>Drop PNG sheets here to detect frames automatically.<br/>
        Fine-tune the cuts, label each pose and export the sprites.</p>}
      <button className="primary" onClick={()=>p.picker.current.click()}><FolderOpen/>Open sheets</button>
      <button className="secondary" onClick={()=>p.openGames()}>Browse game sprites</button>
      <small>8,192 px per side · 16 MP total per sheet</small>
    </div>}
  </div>;
}

function Review({p}){
  const [atlas,showAtlas]=useState(false);
  if(!p.sheet.origin)return <Canvas p={p}/>;
  const grouped=!atlas&&!!p.frame?.pose;
  return <>
    <div className="game-mode">
      <button aria-pressed={grouped} disabled={!p.frame?.pose} onClick={()=>showAtlas(false)}>Pose views</button>
      <button aria-pressed={!grouped} onClick={()=>showAtlas(true)}>Edit sheet</button>
      <small>{p.sheet.origin.label}</small>
    </div>
    {grouped?<Pose p={p}/>:<Canvas p={p}/>}
  </>;
}

function Pose({p}){
  const {sheet,frame,selected}=p;
  const poses=[...new Set(sheet.frames.map(f=>f.pose).filter(Boolean))];
  const position=poses.indexOf(frame.pose);
  const group=sheet.frames.map((f,i)=>({...f,i})).filter(f=>f.pose===frame.pose);
  // A common pivot and scale expose offset errors and show equipment placement.
  const left=Math.min(...group.map(f=>-f.pivotX)),top=Math.min(...group.map(f=>-f.pivotY));
  const width=Math.max(...group.map(f=>f.width-f.pivotX))-left;
  const height=Math.max(...group.map(f=>f.height-f.pivotY))-top;
  function step(by){
    const pose=poses[position+by];
    const index=sheet.frames.findIndex(f=>f.pose===pose&&(frame.angle?f.angle===frame.angle:
      f.source?.direction===frame.source?.direction));
    p.select(index===-1?sheet.frames.findIndex(f=>f.pose===pose):index);
  }
  return <>
    <div className="sp-bar">
      <IconButton icon={ChevronLeft} label="Previous pose" disabled={!position} onClick={()=>step(-1)}/>
      <b>{frame.pose}</b>
      <IconButton icon={ChevronRight} label="Next pose" disabled={position===poses.length-1} onClick={()=>step(1)}/>
      <small>{position+1} / {poses.length}</small><span/>
      <IconButton icon={Undo2} label="Undo sheet edit" onClick={()=>p.step()} disabled={!p.undo}/>
      <IconButton icon={Redo2} label="Redo sheet edit" onClick={()=>p.step('future')} disabled={!p.redo}/>
    </div>
    <div className={'game-grid'+(group.length<3?' few':'')} style={{'--columns':Math.min(4,group.length)}}>
      {group.map(f=><button key={f.i} className="sp-checker" aria-pressed={f.i===selected}
        aria-label={'Inspect '+f.name} onClick={()=>p.select(f.i)}>
        <div className="pose-art"><div style={{width:'min(100cqw, '+(100*width/height)+'cqh)',aspectRatio:width/height}}>
          <div style={{left:100*(-f.pivotX-left)/width+'%',top:100*(-f.pivotY-top)/height+'%',
            width:100*f.width/width+'%',height:100*f.height/height+'%'}}>
            <Thumb sheet={sheet} frame={f} large/>
          </div>
        </div></div>
        <span>{f.angle||('Slot '+(f.source?.direction??f.i+1))}
          {f.source?.mirrored?' · Mirror':f.source?.reused?' · Reused':''}</span>
      </button>)}
    </div>
    <div className="sp-caption"><span>{frame.name}</span>
      <small>{frame.width} × {frame.height} px</small></div>
  </>;
}

const modes=[['select','Select or resize',MousePointer2],['add','Draw frame',Plus],['pivot','Place pivot',Crosshair],['pan','Pan sheet',Hand]];
function Canvas({p}){
  const {sheet,frame,selected}=p;
  const canvas=useRef(),area=useRef(),drag=useRef();
  const [mode,setMode]=useState('select'),[zoom,setZoom]=useState(null);
  const [size,measure]=useState({w:1,h:1});
  const [pending,update]=useState(null);
  useLayoutEffect(()=>{
    const node=area.current;
    const resize=new ResizeObserver(()=>measure({w:node.clientWidth,h:node.clientHeight}));
    resize.observe(node);
    return ()=>resize.disconnect();
  },[]);
  useLayoutEffect(()=>{
    const c=canvas.current;
    c.width=sheet.width;c.height=sheet.height;
    c.getContext('2d').putImageData(new ImageData(sheet.rgba,sheet.width,sheet.height),0,0);
    drag.current=null;update(null);
  },[sheet.rgba]);
  const fit=Math.max(.001,Math.min((size.w-44)/sheet.width,(size.h-44)/sheet.height));
  const scale=zoom??fit;
  const {width:w,height:h}=sheet;
  function focus(factor,at){
    const node=area.current,box=node.getBoundingClientRect();
    const point=at||{x:box.width/2,y:box.height/2};
    const pos=canvas.current.getBoundingClientRect();
    const u=(box.left+point.x-pos.left)/scale,v=(box.top+point.y-pos.top)/scale;
    const next=clamp(scale*factor,Math.min(fit,.05),Math.max(32,fit));
    setZoom(next);
    requestAnimationFrame(()=>{
      if(!canvas.current)return;
      const rect=canvas.current.getBoundingClientRect();
      node.scrollBy(rect.left-box.left+u*next-point.x,rect.top-box.top+v*next-point.y);
    });
  }
  function point(e){
    const box=canvas.current.getBoundingClientRect();
    return [Math.round((e.clientX-box.left)/scale),Math.round((e.clientY-box.top)/scale)];
  }
  function start(e){
    if(e.button>1||drag.current||p.processing)return;
    // Pointer capture prevents the usual focus change. Commit inspector text
    // before switching crops so a click cannot discard an unfinished label.
    if(document.activeElement?.matches('.sp input'))document.activeElement.blur();
    const [x,y]=point(e);
    const index=e.target.closest('[data-crop]')?.dataset.crop;
    const action=e.button===1?'pan':mode;
    if(action==='select'){
      if(index==null)return;
      p.select(+index);
    }
    if(action==='pivot'&&!frame)return;
    e.preventDefault();
    const node=area.current;
    node.setPointerCapture(e.pointerId);
    drag.current={action,id:e.pointerId,index:index==null?selected:+index,corner:e.target.dataset.corner,
      x:action==='add'?clamp(x,0,w):x,y:action==='add'?clamp(y,0,h):y,
      screenX:e.clientX,screenY:e.clientY,left:node.scrollLeft,top:node.scrollTop};
  }
  function change(e){
    const d=drag.current;
    if(!d||d.id!==e.pointerId)return;
    if(d.action==='pan'){
      area.current.scrollTo(d.left+d.screenX-e.clientX,d.top+d.screenY-e.clientY);
      return;
    }
    const [x,y]=point(e);
    if(d.action==='add'){
      const x2=clamp(x,0,w),y2=clamp(y,0,h);
      return {x:Math.min(d.x,x2),y:Math.min(d.y,y2),width:Math.abs(x2-d.x),height:Math.abs(y2-d.y)};
    }
    if(d.action==='pivot')return {...frame,pivotX:clamp(x-frame.x,-8192,8192),pivotY:clamp(y-frame.y,-8192,8192)};
    const f=sheet.frames[d.index];
    if(!f)return;
    const dx=x-d.x,dy=y-d.y;
    if(!d.corner)return {...f,x:clamp(f.x+dx,0,w-f.width),y:clamp(f.y+dy,0,h-f.height)};
    let left=f.x,top=f.y,right=f.x+f.width,bottom=f.y+f.height;
    if(d.corner.includes('w'))left=clamp(left+dx,0,right-1);
    else right=clamp(right+dx,left+1,w);
    if(d.corner.includes('n'))top=clamp(top+dy,0,bottom-1);
    else bottom=clamp(bottom+dy,top+1,h);
    return resizeFrame(f,{x:left,y:top,width:right-left,height:bottom-top});
  }
  function finish(e){
    const d=drag.current;
    if(!d||d.id!==e.pointerId)return;
    const next=change(e);
    cancel();
    if(!next||!next.width||!next.height)return;
    if(d.action==='add'){p.addFrame(next);setMode('select');return;}
    const original=sheet.frames[d.index];
    if(['x','y','width','height','pivotX','pivotY'].some(key=>original[key]!==next[key]))
      p.change({frames:sheet.frames.map((f,i)=>i===d.index?next:f)},d.index);
  }
  function cancel(){drag.current=null;update(null);}
  function crop(f,i){
    const active=i===selected;
    const visible=active&&mode!=='add'&&pending?pending:f;
    const {x,y,width,height,pivotX,pivotY}=visible;
    return <div key={i} className={'sp-crop'+(active||i===-1?' chosen':'')+(f.enabled===false?' skipped':'')}
      data-crop={i} style={{left:x*scale,top:y*scale,width:width*scale,height:height*scale}}>
      {i>=0&&<b>{i+1}</b>}
      {active&&<><i className="sp-pivot" style={{left:pivotX*scale,top:pivotY*scale}}/>
        {mode==='select'&&['nw','sw','ne','se'].map(c=><i key={c} data-corner={c}/>)}</>}
    </div>;
  }
  return <>
    <div className="sp-bar">
      <IconButton icon={FolderOpen} label="Open sheets" onClick={()=>p.picker.current.click()}/>
      {modes.map(([id,name,icon])=><IconButton key={id} label={name} icon={icon} active={mode===id}
        aria-pressed={mode===id} onClick={()=>setMode(id)}/>)}
      <span/>
      <IconButton icon={Undo2} label="Undo sheet edit" onClick={()=>p.step()} disabled={!p.undo}/>
      <IconButton icon={Redo2} label="Redo sheet edit" onClick={()=>p.step('future')} disabled={!p.redo}/>
      <span/>
      <IconButton icon={Minus} label="Zoom sheet out" onClick={()=>focus(1/1.5)}/>
      <button className="sp-ratio" title="Actual pixels" onClick={()=>setZoom(1)}>{Math.round(100*scale)}%</button>
      <IconButton icon={Plus} label="Zoom sheet in" onClick={()=>focus(1.5)}/>
      <IconButton icon={Scan} label="Fit sheet" onClick={()=>setZoom(null)}/>
    </div>
    {p.current.error&&<div className="sp-alert" role="alert">{p.current.error}</div>}
    <div ref={area} className="sp-board" data-mode={mode} onPointerDown={start}
      onPointerMove={e=>{if(drag.current?.id===e.pointerId)update(change(e));}}
      onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}
      onWheel={e=>{if(e.ctrlKey||e.metaKey||!e.deltaY)return;
        const b=area.current.getBoundingClientRect();focus(e.deltaY<0?1.25:.8,{x:e.clientX-b.left,y:e.clientY-b.top});}}>
      <div className="sp-surface"><div className="sp-paper sp-checker" style={{width:w*scale,height:h*scale}}>
        <canvas ref={canvas} aria-label="Processed sprite sheet"/>
        {sheet.frames.map(crop)}{mode==='add'&&pending&&crop(pending,-1)}
      </div></div>
    </div>
    <div className="sp-caption"><span>{p.processing?'Slicing…':mode==='add'?'Drag a rectangle around a sprite':
      mode==='pivot'?'Click to set the selected pivot':mode==='pan'?'Drag to pan':sheet.name}</span>
      <small>{w} × {h} · {sheet.frames.length} frames</small></div>
  </>;
}
