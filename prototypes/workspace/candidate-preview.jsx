import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Minus,Plus} from 'lucide-react';
import {maxSpriteSide,renderSprite} from './viewport.js';
import './candidate-preview.css';

const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));
const fit={zoom:1,x:0,y:0};
const home={view:'Orbit',...fit};
const views={Orbit:'Orbit',Front:'Front',Right:'Side',Top:'Top'};

// renderSprite fits the occupied corners and only uses the supplied cells,
// palette and camera. Keep buried voxels out of repeated projection passes.
function boundary(cells,size){
  const packed=cells instanceof Uint8Array;
  if(!cells?.length||(!packed&&cells.length<65536))return cells;
  const row=size[0]+2,plane=row*(size[1]+2);
  const occupied=new Uint8Array(plane*(size[2]+2));
  const address=(x,y,z)=>x+1+(y+1)*row+(z+1)*plane;
  const exposed=i=>!(occupied[i-1]&&occupied[i+1]&&occupied[i-row]&&occupied[i+row]&&occupied[i-plane]&&occupied[i+plane]);
  if(!packed){
    for(const c of cells)occupied[address(c[0],c[1],c[2])]=1;
    return cells.filter(c=>exposed(address(c[0],c[1],c[2])));
  }
  // The worker packs opaque slots as 0..255. Decode only exposed cells,
  // leaving the full byte buffer intact for project creation.
  for(let i=0;i<cells.length;i+=4)occupied[address(cells[i],cells[i+1],cells[i+2])]=1;
  const result=[];
  for(let i=0;i<cells.length;i+=4){
    const x=cells[i],y=cells[i+1],z=cells[i+2];
    if(exposed(address(x,y,z)))result.push([x,y,z,cells[i+3]+1]);
  }
  return result;
}

function draw(canvas,cells,palette,camera,size){
  const {clientWidth:w,clientHeight:h}=canvas;
  if(!w||!h)return;
  const factor=.9*camera.zoom;
  // At least one sample inside an isolated projected voxel, even when the
  // camera is zoomed out. Preserve the model aspect ratio in small panels.
  const detail=size?Math.ceil(Math.SQRT2*Math.hypot(...size))+1:1;
  const ratio=Math.min(maxSpriteSide/(factor*Math.max(w,h)),
    Math.max(Math.min(window.devicePixelRatio||1,2),detail/(factor*Math.min(w,h))));
  const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio));
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,width,height);
  if(!cells?.length)return;
  const pw=Math.max(detail,Math.round(w*ratio*factor)),ph=Math.max(detail,Math.round(h*ratio*factor));
  const rgba=renderSprite(cells,palette,camera,pw,ph,true);
  ctx.putImageData(new ImageData(rgba,pw,ph),
    Math.round((width-pw)/2+width*camera.x),Math.round((height-ph)/2+height*camera.y));
}

// Zoom about a point in viewport fractions, optionally panning the pinch
// centre. At 100% the complete candidate is centred again.
function zoomAt(c,factor,x=0,y=0,dx=0,dy=0){
  const zoom=clamp(c.zoom*factor,.5,4),k=zoom/c.zoom,limit=Math.max(0,.45*(zoom-1));
  return {...c,zoom,x:clamp((c.x-x)*k+x+dx,-limit,limit),y:clamp((c.y-y)*k+y+dy,-limit,limit)};
}

export function CandidatePreview({candidate}){
  const [camera,set]=useState(home);
  const canvas=useRef(),points=useRef(new Map()),paint=useRef(),request=useRef();
  const {cells,size,palette}=candidate||{};
  const surface=useMemo(()=>boundary(cells,size),[cells,size]);
  const ready=!!surface?.length;
  useLayoutEffect(()=>{
    const node=canvas.current;
    let frame=0;
    request.current=()=>{
      if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint.current();});
    };
    const observer=new ResizeObserver(request.current);
    observer.observe(node);
    function wheel(e){
      if(node.getAttribute('aria-disabled')==='true')return;
      e.preventDefault();
      const r=node.getBoundingClientRect();
      const factor=Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-250,250)*.002);
      set(c=>zoomAt(c,factor,(e.clientX-r.left)/r.width-.5,(e.clientY-r.top)/r.height-.5));
    }
    node.addEventListener('wheel',wheel,{passive:false});
    return ()=>{
      node.removeEventListener('wheel',wheel);
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  },[]);
  useLayoutEffect(()=>{
    paint.current=()=>draw(canvas.current,surface,palette,camera,size);
    request.current();
  },[surface,palette,camera,size]);

  function start(e){
    if(!ready||e.button>1||points.current.size>=2)return;
    e.currentTarget.setPointerCapture(e.pointerId);
    points.current.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button===1||e.shiftKey});
  }
  function end(e){points.current.delete(e.pointerId);}
  function move(e){
    const p=points.current.get(e.pointerId);
    if(!p)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(points.current.size===2||p.pan){
      const other=[...points.current.values()].find(q=>q!==p);
      const r=e.currentTarget.getBoundingClientRect();
      const dist=(x,y)=>Math.max(1,Math.hypot(x-other.x,y-other.y));
      const factor=other?dist(e.clientX,e.clientY)/dist(p.x,p.y):1;
      const x=(other?(p.x+other.x)/2:p.x)-r.left,y=(other?(p.y+other.y)/2:p.y)-r.top;
      const n=other?2:1;
      set(c=>zoomAt(c,factor,x/r.width-.5,y/r.height-.5,dx/n/r.width,dy/n/r.height));
    }else{
      set(c=>{
        const yaw=c.yaw??(c.view==='Side'?Math.PI/2:c.view==='Orbit'?27*Math.PI/180:0);
        const pitch=c.pitch??(c.view==='Top'?Math.PI/2:c.view==='Orbit'?16*Math.PI/180:0);
        return {...c,view:'Orbit',yaw:yaw-dx*.009,pitch:clamp(pitch+dy*.007,-Math.PI/2,Math.PI/2)};
      });
    }
    p.x=e.clientX;p.y=e.clientY;
  }
  return <div className="candidate-preview">
    <div className="candidate-tools" role="group" aria-label="Preview camera">
      {Object.entries(views).map(([name,view])=>
        <button type="button" key={name} disabled={!ready} aria-pressed={camera.view===view}
          aria-label={'Preview '+name.toLowerCase()} onClick={()=>set({view,...fit})}>{name}</button>)}
      <button type="button" disabled={!ready||camera.zoom<=.5} aria-label="Preview zoom out"
        onClick={()=>set(c=>zoomAt(c,.8))}><Minus/></button>
      <button type="button" disabled={!ready} aria-label="Fit preview" title="Fit preview"
        onClick={()=>set(c=>({...c,...fit}))}>{Math.round(camera.zoom*100)}%</button>
      <button type="button" disabled={!ready||camera.zoom>=4} aria-label="Preview zoom in"
        onClick={()=>set(c=>zoomAt(c,1.25))}><Plus/></button>
    </div>
    <div className="candidate-picture">
      <canvas ref={canvas} aria-label="Voxel candidate" aria-disabled={!ready} title="Drag to orbit · Scroll or pinch to zoom · Shift-drag to pan"
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>
      {!ready&&<span>{candidate?'No voxels to preview':'3D preview'}</span>}
    </div>
  </div>;
}
