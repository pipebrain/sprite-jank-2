import React,{useEffect,useRef,useState} from 'react';
import './transform-handles.css';

const axes=[0,1,2],letters='xyz',colours=['#ff687b','#8ad761','#68aaff'];
const verb={select:'Adjust',move:'Move',rotate:'Rotate',extrude:'Extrude',scale:'Scale'};
const centre=({lo,hi})=>lo.map((v,i)=>(v+hi[i]+1)/2);
const nameOf=(i,sign)=>letters[i]+(sign>0?'+':'-');
const cross=([x,y],[u,v])=>x*v-y*u;
const length=([x,y])=>Math.hypot(x,y);
const mul=([x,y],s)=>[x*s,y*s];
const sum=([x,y],[u,v])=>[x+u,y+v];
const direction=([x,y])=>Math.atan2(y,x)*180/Math.PI;
const snap=(n,step)=>Math.sign(n)*Math.round(Math.abs(n)/step)*step;

function origin(p,view){
  const point=p.kind==='rotate'&&p.pivotPoint?p.pivotPoint.map(v=>v+.5):centre(p.nextBounds??p.bounds);
  return view.project(...point);
}

// Solve in the camera's projected basis. Using the world axes directly
// keeps rolls, opposite faces, orbit angles and linked zoom consistent.
function inPlane(point,first,second){
  const det=cross(first,second);
  return [cross(point,second)/det,cross(first,point)/det];
}
function turnRadians(view,axis,point){
  const [x,y]=inPlane(point,view.axes[(axis+1)%3],view.axes[(axis+2)%3]);
  return Math.atan2(y,x);
}

function draft(start,event,tap){
  const {view,kind,handle,base,step,bounds}=start;
  const axis=letters.indexOf(handle[0]),other=letters.indexOf(handle[1]);
  const amount=[event.clientX-start.x,event.clientY-start.y];
  const a=view.axes[axis],unit=length(a);
  const along=(amount[0]*a[0]+amount[1]*a[1])/(unit*unit);
  if(kind==='rotate'){
    const from=turnRadians(view,axis,start.offset);
    const to=turnRadians(view,axis,sum(start.offset,amount));
    const angle=(base?.axis===axis?base.angle:0)+(tap?90:snap((to-from)*180/Math.PI,90));
    return {kind,axis,angle:((angle%360)+450)%360-90};
  }
  if(kind==='move'){
    const delta=base?.delta?.slice()??[0,0,0];
    if(other<0)delta[axis]+=tap?step:snap(along,step);
    else{
      const [u,v]=inPlane(amount,a,view.axes[other]);
      delta[axis]+=tap?step:snap(u,step);
      delta[other]+=tap?step:snap(v,step);
    }
    return {kind,delta};
  }
  if(kind==='scale'){
    const factors=base?.factors?.slice()??[1,1,1];
    const extent=bounds.hi[axis]-bounds.lo[axis]+1;
    factors[axis]=Math.max(1,Math.min(4,factors[axis]+(tap?1:snap(along/extent,1))));
    return {kind,factors};
  }
  const sign=handle[1]==='+'?1:-1;
  const change=tap?step:snap(along*sign,step);
  if(kind==='select'&&base&&!(base.kind==='face'&&base.axis===axis&&base.sign===sign)){
    const lo=bounds.lo.slice(),hi=bounds.hi.slice();
    if(sign>0)hi[axis]+=change;
    else lo[axis]-=change;
    return {kind:'bounds',lo,hi};
  }
  const previous=base?.axis===axis&&base?.sign===sign?base.amount:0;
  return {kind:kind==='select'?'face':'extrude',axis,sign,amount:previous+change};
}

function Handle({p,axis,name,children,style,...props}){
  const label=verb[p.kind]+' '+name.toUpperCase();
  return <g {...props} style={{'--axis':colours[axis],...style}} role="button" tabIndex="-1"
      aria-label={label+' handle'} aria-pressed={name===p.handle} data-handle={name}>
    <title>{label}{p.kind==='rotate'?' · Click for +90° or drag to turn':' · Click for one step or drag'}</title>
    {children}
  </g>;
}

function Arrows({p,view,radius,slice}){
  const move=p.kind==='move';
  const visible=i=>slice?.axis!==i&&length(view.axes[i])>.16*view.unit;
  const unit=i=>mul(view.axes[i],1/length(view.axes[i]));
  const planes=[];
  if(move)for(const normal of axes){
    const [i,j]=axes.filter(d=>d!==normal);
    if(!visible(i)||!visible(j)||Math.abs(view.facing[normal])<.23)continue;
    // On an oblique camera the remaining axis can fall directly across
    // the pad. Put the pad in its opposite quadrant to keep both usable.
    const u=unit(i),v=unit(j);
    const [x,y]=inPlane(view.axes[normal],u,v);
    const r=x>1e-6&&y>1e-6?-radius:radius;
    const point=(a,b)=>sum(mul(u,a*r),mul(v,b*r)).join();
    const corners=[[.26,.26],[.55,.26],[.55,.55],[.26,.55]];
    planes.push(<Handle key={normal} p={p} axis={normal} name={letters[i]+letters[j]}>
      <polygon className="plane-pad" points={corners.map(pair=>point(...pair)).join(' ')}/>
    </Handle>);
  }
  return <>
    {axes.filter(visible).map(i=><Handle key={i} p={p} axis={i} name={letters[i]}
        transform={'rotate('+direction(view.axes[i])+')'}>
      <line className="shaft-back" x1="5" x2={radius}/>
      <line className="shaft" x1="5" x2={radius}/>
      <line className="grab" x1="10" x2={radius+7}/>
      {move?<path className="tip" d={'M'+(radius+9)+' 0 l-17 -7 v14 Z'}/>:
        <rect className="tip" x={radius-7} y="-7" width="14" height="14" rx="2"/>}
    </Handle>)}
    {planes}
    <circle r="5" fill="#182532" stroke="#fff" strokeWidth="1.6"/>
  </>;
}

function Rings({p,view,radius,slice}){
  return axes.filter(i=>Math.abs(view.facing[i])>.13&&(!slice||slice.axis===i)).map(i=>{
    const a=(i+1)%3,b=(i+2)%3;
    // Start on the horizon of this ring. The front semicircle is solid,
    // the part that would pass behind the pivot is dashed.
    const offset=Math.atan2(-view.facing[a],view.facing[b]);
    function arc(phase){
      const points=[];
      for(let j=0;j<=48;j++){
        const t=offset+phase+Math.PI*j/48;
        points.push(sum(mul(view.axes[a],Math.cos(t)*radius/view.unit),
          mul(view.axes[b],Math.sin(t)*radius/view.unit)).join());
      }
      return 'M'+points.join('L');
    }
    const front=arc(0),rear=arc(Math.PI);
    return <Handle key={i} p={p} axis={i} name={letters[i]}>
      <path d={front+rear} className="grab"/>
      <path d={rear} className="ring rear"/>
      <path d={front} className="ring-back"/>
      <path d={front} className="ring"/>
    </Handle>;
  });
}

function Faces({p,view,slice}){
  const box=p.nextBounds??p.bounds;
  const middle=centre(box),edges=[],handles=[];
  for(const i of axes){
    const [j,k]=axes.filter(axis=>axis!==i);
    for(const u of [box.lo[j],box.hi[j]+1])for(const v of [box.lo[k],box.hi[k]+1]){
      const point=box.lo.slice();
      point[j]=u;point[k]=v;
      const a=view.project(...point);
      point[i]=box.hi[i]+1;
      edges.push('M'+a.join()+'L'+view.project(...point).join());
    }
    const unit=length(view.axes[i]);
    if(unit<.16*view.unit||i===slice?.axis)continue;
    const distance=Math.max(22,(box.hi[i]-box.lo[i]+1)*unit/2+11);
    for(const sign of [-1,1]){
      const vector=mul(view.axes[i],sign/unit);
      const point=sum(view.project(...middle),mul(vector,distance));
      const name=nameOf(i,sign);
      handles.push(<Handle key={name} p={p} name={name} axis={i}
          transform={'translate('+point.join()+') rotate('+direction(vector)+')'}>
        <circle className="contact" r="13"/>
        <rect className="face-tab" x="-7" y="-8" width="14" height="16" rx="3"/>
        <path className="face-symbol" d={p.kind==='extrude'?'M-3 -4 L2 0 L-3 4':'M-2 -4 V4 M2 -4 V4'}/>
      </Handle>);
    }
  }
  return <>
    <path className="handle-bounds" stroke={p.invalid?'#ff4864':p.spec?'#ff964d':'#53ebff'} d={edges.join('')}/>
    {handles}
  </>;
}

export function TransformHandles({session,renderer,id}){
  const p=session.precision;
  const {kind}=p;
  const visible=!!(!session.blocked&&kind&&(p.bounds||p.nextBounds)&&(kind!=='select'||p.selectMode==='cube'));
  const [view,setView]=useState(null),start=useRef(null);
  const current=useRef(null);
  current.current=(phase,handle,event)=>{
    if(!visible||!view)return;
    if(phase==='begin'){
      const rect=event.target.closest('svg').getBoundingClientRect();
      const offset=sum([event.clientX-rect.left,event.clientY-rect.top],mul(origin(p,view),-1));
      const bounds=kind==='select'?p.nextBounds??p.bounds:p.bounds;
      start.current={x:event.clientX,y:event.clientY,view,kind,handle,bounds,offset,step:p.step,base:p.spec};
      p.setHandle(handle);
      return;
    }
    const initial=start.current;
    if(!initial||initial.kind!==kind)return;
    if(phase==='cancel')p.cancel();
    else if(phase==='update'||!initial.dragged){
      if(phase==='update')initial.dragged=true;
      p.preview(draft(initial,event,!initial.dragged));
    }
    if(phase!=='update')start.current=null;
  };
  useEffect(()=>{
    if(!visible)return;
    // Child effects precede the viewport's renderer setup in SceneViewport.
    let alive=true,detach;
    queueMicrotask(()=>{
      if(alive)detach=renderer.current?.watchProjection(setView,(...args)=>current.current(...args));
    });
    return ()=>{alive=false;detach?.();start.current=null;};
  },[visible,renderer,id,session.desk.cameras]);
  if(!visible||!view)return null;
  const radius=Math.max(30,Math.min(66,view.w*.23,view.h*.23));
  const settings={view,p,radius,slice:session.slice};
  function activate(e){
    // Keyboard and assistive activation can dispatch a click without pointer input.
    if(e.detail||e.nativeEvent.pointerType)return;
    const handle=e.target.closest('[data-handle]')?.dataset.handle;
    if(!handle)return;
    renderer.current?.focusCanvas();
    current.current('begin',handle,e);
    current.current('end',handle,e);
  }
  return <svg className="transform-handles" role="group" aria-label="Transform handles"
      data-kind={kind} onClick={activate} viewBox={'0 0 '+view.w+' '+view.h}>
    {kind==='select'||kind==='extrude'?<Faces {...settings}/>:
      <g transform={'translate('+origin(p,view).join()+')'}>
        {kind==='rotate'?<Rings {...settings}/>:<Arrows {...settings}/>}
      </g>}
  </svg>;
}
