import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Layers,RotateCcw,Undo2,Redo2,Image} from 'lucide-react';
import {Dialog,IconButton} from './studio.jsx';
import {KEEP,SOLID,EMPTY,LOCK_SOLID,LOCK_EMPTY,defaults} from './fusion-options.js';
import './fusion-controls.css';

function Slider({title,value,max=1,step=.01,disabled,change}){
  const display=max===1?Math.round(value*100)+'%':value.toFixed(1)+' vx';
  return <label><span>{title}</span>
    <input type="range" min="0" max={max} step={step} aria-label={title} aria-valuetext={display}
      disabled={disabled} value={value} onChange={e=>change(e.target.valueAsNumber)}/>
    <output>{display}</output>
  </label>;
}

export function FusionControls({settings,change,candidate,busy,single}){
  const [edit,setEdit]=useState(false);
  const {mix,softness,relief,strength,stack,blend}=settings;
  const layers=stack?.layers.length||0;
  return <div className="fusion">
    <div className="fusion-sliders">
      <Slider title="Inflation" value={single?1:mix} disabled={single} change={mix=>change({mix})}/>
      <Slider title="Softness" value={softness} disabled={single} max={4} step={.1} change={softness=>change({softness})}/>
      <Slider title="Relief" value={relief} max={3} step={.1} change={relief=>change({relief})}/>
      <Slider title="Slice mix" value={strength} disabled={!stack} change={strength=>change({strength})}/>
    </div>
    <div className="fusion-row">
      <select aria-label="Surface colour" value={blend?'blend':'crisp'} onChange={e=>change({blend:e.target.value==='blend'})}>
        <option value="crisp">Crisp colours</option><option value="blend">Blend colours</option>
      </select>
      <button disabled={!candidate||busy} onClick={()=>setEdit(true)} aria-label="Edit slices">
        <Layers/>Edit slices{layers?' ('+layers+')':''}</button>
      <IconButton label="Reset fusion sliders" icon={RotateCcw} onClick={()=>change({...defaults,stack})}/>
    </div>
    <small>{single?'One view uses full inflation. ':''}
      {candidate&&candidate.unseen>0?candidate.unseen.toLocaleString('en-US')+' of '+candidate.surface.toLocaleString('en-US')+' surface voxels use fallback colours. ':''}
      {candidate?.clipped&&mix>0?'Inflation may be clipped at the grid edge.':''}</small>
    {stack&&!candidate&&!busy&&<button onClick={()=>change({stack:null})}>Discard incompatible slices</button>}
    {edit&&candidate&&<SliceEditor candidate={candidate} stack={stack} dismiss={()=>setEdit(false)}
      apply={stack=>{change({stack});setEdit(false);}}/>}
  </div>;
}

const overlay=['','#61e3c1','#fb7981','#64baff','#ffbd63'];
const tools=[[SOLID,'Fill'],[EMPTY,'Cut'],[KEEP,'Inherit']];

function SliceEditor({candidate,stack,dismiss,apply}){
  const {cells,palette,size}=candidate;
  const [w,h,d]=size;
  const canvas=useRef(),file=useRef(),stroke=useRef(null);
  const [z,layer]=useState(stack?.layers[0]?.z??Math.floor(d/2));
  const [tool,choose]=useState(EMPTY),[pin,protect]=useState(false),[brush,radius]=useState(1);
  const [problem,report]=useState(''),[loading,wait]=useState(false);
  const [history,record]=useState(()=>({past:[],future:[],now:new Map(stack?.layers.map(l=>[l.z,l.mask]))}));
  const {now,past,future}=history;
  const mask=now.get(z);
  const [hover,point]=useState(null);
  const plane=useMemo(()=>{
    const slots=new Uint16Array(w*h);
    for(let i=0;i<cells.length;i+=4)if(cells[i+2]===z)slots[cells[i]+cells[i+1]*w]=cells[i+3]+1;
    return slots;
  },[cells,w,h,z]);
  function draw(values){
    const node=canvas.current,ctx=node.getContext('2d'),s=Math.ceil(560/Math.max(w,h));
    node.width=w*s;node.height=h*s;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=x+y*w,u=x*s,v=(h-1-y)*s,mark=values?.[i];
      ctx.fillStyle=plane[i]?palette[plane[i]]:(x+y)%2?'#232b35':'#1a212a';
      ctx.fillRect(u,v,s,s);
      if(mark){
        ctx.fillStyle=overlay[mark];
        ctx.fillRect(u,v,s,s);
        if(mark===EMPTY||mark===LOCK_EMPTY){
          ctx.fillStyle='#341e26';
          ctx.fillRect(u+s*.22,v+s*.22,s*.56,s*.56);
        }
      }
      if(s>8){ctx.strokeStyle='#0004';ctx.strokeRect(u+.5,v+.5,s-1,s-1);}
    }
  }
  useLayoutEffect(()=>{draw(mask);},[mask,plane]);
  function commit(next){
    record({past:[...past.slice(-31),{now,z}],future:[],now:next});
    report('');
  }
  function saveLayer(values){
    const next=new Map(now);
    if(values?.some(Boolean))next.set(z,values);
    else next.delete(z);
    commit(next);
  }
  function undo(redo){
    const stack=redo?future:past;
    if(!stack.length)return;
    const state=stack.at(-1);
    layer(state.z);
    record({now:state.now,past:redo?[...past,{now,z}]:past.slice(0,-1),future:redo?future.slice(0,-1):[...future,{now,z}]});
  }
  const mark=tool===KEEP?KEEP:tool+(pin?2:0);
  function paint(e){
    const r=e.currentTarget.getBoundingClientRect();
    const x=Math.min(w-1,Math.max(0,Math.floor((e.clientX-r.left)*w/r.width)));
    const y=h-1-Math.min(h-1,Math.max(0,Math.floor((e.clientY-r.top)*h/r.height)));
    point([x,y]);
    const line=stroke.current;
    if(!line||line.id!==e.pointerId)return;
    const dx=x-(line.x??x),dy=y-(line.y??y),n=Math.max(1,Math.abs(dx),Math.abs(dy)),b=(brush-1)/2;
    for(let t=0;t<=n;t++){
      const cx=Math.round(x-dx*t/n),cy=Math.round(y-dy*t/n);
      for(let j=Math.max(0,cy-b);j<=Math.min(h-1,cy+b);j++)
        for(let i=Math.max(0,cx-b);i<=Math.min(w-1,cx+b);i++)line.values[i+w*j]=mark;
    }
    line.x=x;line.y=y;draw(line.values);
  }
  function finish(e){
    if(stroke.current?.id!==e.pointerId)return;
    const {values}=stroke.current;
    stroke.current=null;
    if(e.type==='pointercancel')draw(mask);
    else saveLayer(values);
  }
  async function importMask(f){
    if(!f)return;
    wait(true);report('');
    let image;
    try{
      if(f.size>4*1024*1024)throw Error('Choose a slice PNG smaller than 4 MiB.');
      const head=new DataView(await f.slice(0,24).arrayBuffer());
      if(head.byteLength<24||head.getUint32(0)!==0x89504e47||head.getUint32(4)!==0x0d0a1a0a||
        head.getUint32(16)!==w||head.getUint32(20)!==h)throw Error('Choose a '+w+' × '+h+' PNG with transparency.');
      image=await createImageBitmap(f);
      if(image.width!==w||image.height!==h)throw Error('PNG dimensions do not match this slice.');
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
      const rgba=ctx.getImageData(0,0,w,h).data,values=new Uint8Array(w*h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const solid=rgba[4*(x+(h-1-y)*w)+3]>=128;
        values[x+y*w]=(pin?2:0)+(solid?SOLID:EMPTY);
      }
      saveLayer(values);
    }catch(e){report(e.message);}finally{image?.close();wait(false);}
  }
  return <Dialog title="Edit fusion slices" dismiss={dismiss}>
    <fieldset className="section-editor" disabled={loading} onKeyDown={e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();undo(e.shiftKey);}
    }}>
      <div className="fusion-row">
        <IconButton label="Previous slice" icon={ArrowLeft} disabled={!z} onClick={()=>layer(z-1)}/>
        <input aria-label="Slice Z" type="range" min="0" max={d-1} value={z} onChange={e=>layer(+e.target.value)}/>
        <IconButton label="Next slice" icon={ArrowRight} disabled={z===d-1} onClick={()=>layer(z+1)}/>
        <output>Z {z} / {d-1}</output>
      </div>
      <div className="fusion-row">
        {tools.map(([i,name])=><button key={i} aria-pressed={tool===i} onClick={()=>choose(i)}>{name}</button>)}
        <select aria-label="Slice brush size" value={brush} onChange={e=>radius(+e.target.value)}>
          {[1,3,5,9].map(n=><option value={n} key={n}>{n} × {n}</option>)}
        </select>
        <label><input type="checkbox" checked={pin} onChange={e=>protect(e.target.checked)}/>Pin</label>
        <IconButton label="Undo slice edit" icon={Undo2} disabled={!past.length} onClick={()=>undo(false)}/>
        <IconButton label="Redo slice edit" icon={Redo2} disabled={!future.length} onClick={()=>undo(true)}/>
      </div>
      <div className="section-board">
        <canvas ref={canvas} aria-label="XY slice" onPointerDown={e=>{
          if(loading||stroke.current||e.button!==0)return;
          e.currentTarget.setPointerCapture(e.pointerId);
          stroke.current={id:e.pointerId,values:mask?.slice()||new Uint8Array(w*h)};
          paint(e);
        }} onPointerMove={paint} onPointerLeave={()=>point(null)}
          onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}/>
      </div>
      <div className="fusion-row">
        <small>{w} × {h} · Top (+Z) {hover?' · X '+hover[0]+' Y '+hover[1]:''}</small>
        <select aria-label="Edited slices" value={mask?z:''} disabled={!now.size} onChange={e=>layer(+e.target.value)}>
          <option value="" disabled>{now.size} edited slices</option>
          {[...now.keys()].sort((a,b)=>a-b).map(i=><option key={i} value={i}>Z {i}</option>)}
        </select>
      </div>
      <p><b>Fill</b> adds solid cells. <em>Cut</em> forces holes. Inherit removes a mark. Pinned fills (blue) and cuts (gold) apply even at 0% slice mix.</p>
      <div className="fusion-row">
        <button onClick={()=>file.current.click()}><Image/>Import mask</button>
        <input hidden type="file" ref={file} accept="image/png" aria-label="Open slice mask" onChange={e=>{importMask(e.target.files[0]);e.target.value='';}}/>
        <button onClick={()=>saveLayer(null)} disabled={!mask}>Clear layer</button>
        <button onClick={()=>commit(new Map())} disabled={!now.size}>Clear all</button>
      </div>
      <small>Import replaces this layer. PNG alpha below 128 cuts a hole. Opaque pixels fill it.</small>
      {problem&&<p className="rc-warning" role="alert">{problem}</p>}
    </fieldset>
    <footer>
      <button onClick={dismiss}>Cancel</button>
      <button className="primary" disabled={loading} onClick={()=>apply(now.size?{size,layers:[...now].map(([z,mask])=>({z,mask}))}:null)}>Apply slices</button>
    </footer>
  </Dialog>;
}
