import React,{memo,useRef} from 'react';
import {ArrowLeftRight,House,RotateCcw,RotateCw} from 'lucide-react';
import {cameraPlane} from './viewport.js';
import './axes.css';

const colors=['#ff858b','#90e3a2','#7dbcff'];
const faces=[['Left','Right'],['Front','Back'],['Bottom','Top']];
const nameOf=(i,sign)=>faces[i][Number(sign>0)];
const normal=(axis,sign)=>[0,1,2].map(i=>i===axis?sign:0);
const controls=[
  ['reset','Home view',House],['flip','Flip view',ArrowLeftRight],
  ['rollLeft','Roll left',RotateCcw],['rollRight','Roll right',RotateCw]
];

function Snap({direction,label,children,first=false,className}){
  return <g role="button" aria-label={label} tabIndex={first?0:-1} data-snap={direction.join()} className={className}>
    <title>{label}</title>{children}
  </g>;
}

// Subdivide the *projected* visible faces into a 3×3 grid. Adjacent faces
// share a single edge or corner target, including when the camera is rolled.
function Cube({plane,facing}){
  const {right,down}=plane;
  const targets=new Map();
  const cuts=[-26,-17,17,26];
  const front=facing.map(Math.abs).indexOf(Math.max(...facing.map(Math.abs)));
  facing.forEach((depth,i)=>{
    if(Math.abs(depth)<1e-6)return;
    const sign=Math.sign(depth),face=nameOf(i,sign);
    const a=i===0?1:0,b=i===2?1:2;
    const point=(u,v)=>[right,down].map(axis=>26*sign*axis[i]+u*axis[a]+v*axis[b]);
    for(let col=0;col<3;col++)for(let row=0;row<3;row++){
      const direction=normal(i,sign);
      direction[a]=col-1;
      direction[b]=row-1;
      const key=direction.join();
      if(!targets.has(key))targets.set(key,{direction,parts:[]});
      const target=targets.get(key);
      const left=cuts[col],rightEdge=cuts[col+1],top=cuts[row],bottom=cuts[row+1];
      const points=[point(left,top),point(rightEdge,top),point(rightEdge,bottom),point(left,bottom)];
      target.parts.push(<polygon key={i} points={points.join(' ')} fill={'hsl(215 17% '+(26+25*Math.abs(depth))+'%)'}/>);
      if(col!==1||row!==1)continue;
      target.first=i===front;
      // Face text has its own local right/down vectors. This keeps the far
      // side upright when viewed head-on and rotates the lettering on roll.
      const x=[sign,-sign,1][i],y=i===2?-sign:-1;
      const matrix=[right[a]*x,down[a]*x,right[b]*y,down[b]*y,...point(0,0)];
      target.text=<text transform={'matrix('+matrix.join(' ')+')'} dy=".35em"
        textLength={Math.min(33,face.length*6.6)} lengthAdjust="spacingAndGlyphs">{face.toUpperCase()}</text>;
    }
  });
  return <g className="view-cube">
    {[...targets].map(([key,{direction,parts,text,first}])=>{
      const names=direction.flatMap((sign,i)=>sign?[nameOf(i,sign)]:[]);
      const type=['','face','edge','corner'][names.length];
      return <Snap key={key} direction={direction} first={first} className={'cube-'+type}
        label={names.join(' ')+' '+type}>{parts}{text}</Snap>;
    })}
  </g>;
}

function Axes({plane,facing,hybrid}){
  // The pole points straight at the viewer. In hybrid mode that is the
  // central cube face. In axes mode it becomes a signed target in the hub.
  const pole=facing.findIndex(n=>Math.abs(n)>.984);
  const arms=[];
  for(const i of [0,1,2].sort((a,b)=>Math.abs(facing[a])-Math.abs(facing[b]))){
    if(i===pole)continue;
    const x=plane.right[i],y=plane.down[i],length=Math.hypot(x,y);
    const r=hybrid?54:46*length;
    const tip=[x*r/length,y*r/length];
    // Near-parallel projections can otherwise place two labels on one tip.
    if(arms.some(a=>[1,-1].some(s=>Math.hypot(tip[0]+s*a.x,tip[1]+s*a.y)<20))){
      if(hybrid)continue;
      tip[0]=x*18/length;tip[1]=y*18/length;
    }
    arms.push({i,x:tip[0],y:tip[1]});
  }
  function tip(i,sign,x,y,first){
    const label=(sign>0?'+':'−')+'XYZ'[i];
    return <Snap key={label} first={first} direction={normal(i,sign)} className="axis-tip"
      label={label+' axis · '+nameOf(i,sign)}>
      <circle cx={x} cy={y} r={hybrid?9:11} fill={sign>0?colors[i]:'#1b2530'} stroke={colors[i]}/>
      <text x={x} y={y} dy=".35em" fill={sign>0?'#101820':colors[i]}>{sign>0?'XYZ'[i]:label}</text>
    </Snap>;
  }
  return <g className="axis-arms">
    {arms.map(({i,x,y})=><g key={i} stroke={colors[i]} strokeWidth="2">
      <line x2={-x} y2={-y} opacity=".48"/><line x2={x} y2={y}/>
    </g>)}
    {arms.map(({i,x,y},k)=><React.Fragment key={i}>
      {tip(i,1,x,y,!hybrid&&k===0)}{tip(i,-1,-x,-y,false)}
    </React.Fragment>)}
    {!hybrid&&pole!==-1&&tip(pole,Math.sign(facing[pole]),0,0,false)}
  </g>;
}

const Compass=memo(function Compass({camera,style}){
  const plane=cameraPlane(camera);
  const {s,c,t,u}=plane;
  const facing=[s*u,-c*u,t];
  return <>
    {style!=='cube'&&<Axes plane={plane} facing={facing} hybrid={style==='hybrid'}/>}
    {style!=='axes'&&<Cube plane={plane} facing={facing}/>}
  </>;
});

export function AxisGuide({camera={},run,renderer,prefs={}}){
  const drag=useRef(null);
  const {gizmoVisible=true,gizmoStyle='hybrid',gizmoSize='M',gizmoCorner='top-right',gizmoOpacity=.85}=prefs;
  if(!gizmoVisible)return null;
  function snap(value){
    if(!value)return;
    const direction=value.split(',').map(Number);
    const i=direction.findIndex(Boolean);
    if(direction.filter(Boolean).length!==1)return run('view.orient',direction);
    const face=nameOf(i,direction[i]);
    const view=face==='Right'?'Side':face;
    run(camera.view===view?'view.flip':'view.'+view.toLowerCase());
  }
  function start(e){
    if(!e.isPrimary||e.button!==0)return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,snap:e.target.closest('[data-snap]')?.dataset.snap};
  }
  function move(e){
    const d=drag.current;
    if(!d||d.id!==e.pointerId)return;
    const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(!d.moving&&Math.hypot(dx,dy)<4)return;
    d.moving=true;
    if(!camera.locked)renderer.current?.orbitBy(-dx*.65,dy*.65);
    d.x=e.clientX;
    d.y=e.clientY;
  }
  function end(e){
    if(e.pointerId!==drag.current?.id)return;
    move(e);
    const d=drag.current;
    drag.current=null;
    if(!d.moving)snap(d.snap);
  }
  function key(e){
    const current=e.target.closest('[data-snap]');
    if(!current)return;
    const step={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];
    if(!step&&e.key!=='Enter'&&e.key!==' ')return;
    e.preventDefault();
    e.stopPropagation();
    if(!step)return snap(current.dataset.snap);
    const items=[...e.currentTarget.querySelectorAll('[data-snap]')];
    items[(items.indexOf(current)+step+items.length)%items.length].focus();
  }
  return <div className="axis-guide-layer" data-corner={gizmoCorner}>
    <div className="axis-guide" role="group" aria-label="Navigation gizmo"
      data-size={gizmoSize} data-style={gizmoStyle} data-roll={camera.roll||0}
      style={{'--gizmo-opacity':gizmoOpacity}}>
      <svg viewBox="-66 -66 132 132" className={'compass'+(camera.locked?' locked':'')}
        onPointerDown={start} onPointerMove={move} onPointerUp={end} onKeyDown={key}
        onPointerCancel={()=>drag.current=null} onLostPointerCapture={()=>drag.current=null}
        onClick={e=>{
          // Assistive activation may dispatch only a click. A touch click
          // can also have detail=0, but pointerup already handled it.
          if(!e.detail&&!e.nativeEvent.pointerType)snap(e.target.closest('[data-snap]')?.dataset.snap);
        }}>
        <Compass camera={camera} style={gizmoStyle}/>
      </svg>
      {controls.map(([id,label,Icon])=><button key={id} className={'gizmo-'+id}
        type="button" aria-label={label} title={label} onClick={()=>run('view.'+id)}><Icon/></button>)}
    </div>
  </div>;
}
