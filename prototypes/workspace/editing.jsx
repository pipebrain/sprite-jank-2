import React,{useMemo,useState,useCallback,useEffect,useRef} from 'react';
import {
  MousePointer2,Plus,Eraser,Paintbrush,Crosshair,LocateFixed,RotateCcw,BoxSelect,
  Pipette,PaintBucket,Slash,RectangleHorizontal,SlidersHorizontal
} from 'lucide-react';
import {inside,key,size} from './model.js';
import {names,palette} from './generated.js';
import {IconButton,Palette} from './studio.jsx';
import {voxelTools} from './voxel-tools.js';
import './tools.css';

export const actions=[
  ['select',MousePointer2,'Select','1'],['add',Plus,'Add','2'],['erase',Eraser,'Erase','3'],
  ['paint',Paintbrush,'Paint','4'],['cursor',Crosshair,'3D Cursor','C'],
  ['eyedropper',Pipette,'Eyedropper','I'],['box',BoxSelect,'Box Select','M'],
  ['line',Slash,'Line','L'],['rectangle',RectangleHorizontal,'Rectangle','R'],['fill',PaintBucket,'Fill','G']
];
const {target,box}=voxelTools({inside,key,size});
const middle=size.map(n=>Math.floor(n/2));
const cursorKey='spritejank.kestrel.cursor.v1';
const brush=tool=>['add','paint','erase'].includes(tool);
const drawing=tool=>brush(tool)||['line','rectangle','fill'].includes(tool);
const paired=tool=>['box','line','rectangle'].includes(tool);
const valid=p=>Array.isArray(p)&&p.length===3&&inside(p);

function savedCursor(){
  try{
    const p=JSON.parse(localStorage.getItem(cursorKey));
    if(valid(p))return p;
  }catch{/* Local storage is optional. */}
  return middle;
}

export function useEditing({cells,slot,setSlot,edit,doc,busy},compact,go){
  const [tool,setTool]=useState('select'),[width,setWidth]=useState(1);
  const [shape,setShape]=useState('cube'),[mirror,setMirror]=useState([false,false,false]);
  const [slice,changeSlice]=useState(null);
  const [cursor,place]=useState(savedCursor),[selected,select]=useState([]);
  const [hover,setHover]=useState(null),[anchor,setAnchor]=useState(null);
  const [draft,setDraft]=useState(null),drag=useRef(null);
  const occupied=useMemo(()=>new Map(cells.map(c=>[key(c),c[3]])),[cells]);
  const settings=useMemo(()=>({occupied,width,shape,mirror,slice}),[occupied,width,shape,mirror,slice]);
  const blocked=doc.blocked||busy;
  const active=blocked&&drawing(tool)?'select':tool;
  const selectedPoints=useMemo(()=>selected.filter(p=>occupied.has(key(p))),[selected,occupied]);
  const selection=selectedPoints[0]??null;

  useEffect(()=>{
    try{localStorage.setItem(cursorKey,JSON.stringify(cursor));}catch{/* Session only. */}
  },[cursor]);
  const cancelStroke=useCallback(()=>{
    drag.current=null;
    setDraft(null);
    setAnchor(null);
  },[]);
  useEffect(()=>{
    cancelStroke();
    select(old=>old.some(p=>!occupied.has(key(p)))?old.filter(p=>occupied.has(key(p))):old);
  },[occupied,cancelStroke]);

  // An old viewport's delayed leave must not clear another viewport's target.
  const preview=useCallback((id,point,action)=>{
    setHover(previous=>point?{id,point,action}:previous?.id===id?null:previous);
  },[]);
  function ghostAt(point){preview('keyboard',point,active);}
  function footprint(point,action,origin){
    const start=origin?.point??point;
    if(action==='box')return box(start,point,occupied,slice);
    if(!drawing(action))return [point];
    return target(point,action,settings,start,origin?.axis);
  }
  const markers=useMemo(()=>{
    let ghost=draft;
    if(!ghost&&hover&&(hover.action===active||hover.action==='cursor')){
      const {point,action}=hover;
      ghost={point,tool:action,points:footprint(point,action,anchor)};
    }
    if(ghost)ghost={...ghost,color:palette[slot],invalid:!valid(ghost.point)||!ghost.points.length};
    return {cursor,selection,selectedPoints,ghost,anchor:anchor?.point};
  },[hover,cursor,selection,selectedPoints,active,settings,slot,draft,anchor]);

  function selectBox(start,end){
    const points=valid(start)&&valid(end)?box(start,end,occupied,slice):[];
    select(points);
    return points;
  }
  function editSelection(mode){
    if(!blocked&&selection)edit(selection,mode==='erase'?0:slot,mode,selectedPoints);
  }
  function sample(point){
    const colour=valid(point)&&occupied.get(key(point));
    if(colour){setSlot(colour);activate('paint');}
    return colour;
  }
  function commit(point,colour,action,points){
    if(action==='box')select(points);
    else if(!blocked&&points.length)edit(point,action==='erase'?0:colour,action,points);
  }
  function apply(point,colour=slot,action=active,axis){
    if(!valid(point))return;
    if(action==='cursor')return place(point);
    if(action==='select')return select(occupied.has(key(point))?[point]:[]);
    if(action==='eyedropper')return sample(point);
    if(action!==active||blocked&&drawing(action))return;
    if(paired(action)&&!anchor)return setAnchor({point,axis});
    commit(point,colour,action,footprint(point,action,anchor));
    setAnchor(null);
  }

  // Keep the working stroke outside document history. Viewport picking samples
  // intermediate screen pixels, so no line is carved through hidden geometry.
  function stroke(phase,point,colour=slot,action=active,axis){
    if(phase==='cancel'||action!==active||blocked&&drawing(action))return cancelStroke();
    if(phase==='begin'){
      if(!valid(point))return;
      setAnchor(null);
      drag.current={point,axis,action,colour,points:new Map()};
    }
    const start=drag.current;
    if(!start||start.action!==action)return;
    if(valid(point)){
      const hit=footprint(point,action,start);
      if(brush(action)){
        for(const p of hit)start.points.set(key(p),p);
        start.result=[...start.points.values()];
      }else start.result=hit;
      start.last=point;
      if(phase!=='end')setDraft({point,points:start.result,tool:action});
    }
    if(phase==='end'){
      if(start.result)commit(start.last,start.colour,action,start.result);
      cancelStroke();
    }
  }
  function setSlice(next){
    if(next!==null&&(![0,1,2].includes(next?.axis)||!Number.isInteger(next.index)||
      next.index<0||next.index>=size[next.axis]))return;
    cancelStroke();setHover(null);select([]);changeSlice(next);
  }
  function choose(s){
    if(!Number.isInteger(s)||s<=0||s>=palette.length)return;
    setSlot(s);
    if(!['add','line','rectangle','fill','box'].includes(active)&&!blocked)activate('paint');
    else if(compact)go('viewport');
  }
  function activate(next){
    if(!actions.some(a=>a[0]===next)||blocked&&drawing(next))return;
    cancelStroke();setTool(next);
    setHover(old=>old?.id==='keyboard'?{...old,action:next}:old);
    if(compact)go('viewport');
  }
  function deselect(){
    cancelStroke();setHover(null);select([]);setTool('select');
  }
  return {tool:active,markers,preview,ghostAt,apply,choose,activate,place,width,setWidth,deselect,blocked,
    slice,setSlice,shape,setShape,mirror,setMirror,sample,selectBox,selectedPoints,stroke,cancelStroke,
    paintSelection:()=>editSelection('paint'),eraseSelection:()=>editSelection('erase')};
}

function Coordinate({axis,value,onChange}){
  const [draft,setDraft]=useState(null);
  const name='XYZ'[axis],max=size[axis]-1;
  const commit=()=>{
    const n=Number(draft);
    if(draft?.trim()&&Number.isInteger(n)&&n>=0&&n<=max)onChange(n);
    setDraft(null);
  };
  return <label title={name+' · 0–'+max}>{name}
    <input aria-label={'Cursor '+name} inputMode="numeric" value={draft??String(value)} onFocus={e=>e.target.select()}
      onChange={e=>setDraft(e.target.value)} onBlur={commit}
      onKeyDown={e=>{
        if(e.key==='Enter')e.currentTarget.blur();
        if(e.key==='Escape')setDraft(null);
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){
          e.preventDefault();
          setDraft(null);
          onChange(Math.max(0,Math.min(max,value+(e.key==='ArrowUp'?1:-1))));
        }
      }}/>
  </label>;
}

const hints={
  select:'Choose one voxel, or use Box Select for a region.',
  eyedropper:'Sample a voxel to switch to Paint.',
  cursor:'Place the cursor on a voxel or the ground.',
  fill:'Recolour connected voxels of the same colour.',
  line:'Drag or choose two endpoints to add a line.',
  rectangle:'Add a solid rectangle on the first face plane.',
  box:'Drag or choose opposite corners to select a region.'
};

export function ToolSettings({session,embedded=false}){
  const {tool,run,markers,slot,width,shape,mirror,slice,selectedPoints,blocked,compact}=session;
  const {cursor}=markers;
  const axis=slice?.axis;
  return <div className={embedded?'tool-options':'tool-options toolbox'} aria-label="Tool settings">
    <div className="tool-heading">
      {actions.find(a=>a[0]===tool)[2]}
      {!embedded&&<small>{names[slot]}</small>}
      {embedded&&!compact&&<IconButton icon={SlidersHorizontal} label="Open Tool Settings"
        onClick={()=>run('panel.settings')}/>}
    </div>
    {brush(tool)?<div className="brush-options">
      <label>Size<select aria-label="Brush size" value={width} onChange={e=>run('brush.size',+e.target.value)}>
        {[1,3,5,7].map(n=><option key={n} value={n}>{n}³</option>)}
      </select></label>
      <label>Shape<select aria-label="Brush shape" value={shape} onChange={e=>run('brush.shape',e.target.value)}>
        <option value="cube">Cube</option><option value="sphere">Sphere</option>
      </select></label>
    </div>:<p>{markers.anchor?'Choose the opposite endpoint.':hints[tool]}</p>}
    {drawing(tool)&&<div className="option-row"><span>Mirror</span>
      {['X','Y','Z'].map((name,i)=><button key={name} aria-label={'Mirror '+name}
        disabled={axis===i} aria-pressed={axis!==i&&mirror[i]} title={axis===i?'Fixed by the slice plane':'Mirror '+name}
        onClick={()=>run('mirror.'+name.toLowerCase())}>{name}</button>)}
    </div>}
    <label className="option-row">Slice
      <select aria-label="Slice plane" value={axis??''} onChange={e=>{
        const value=e.target.value;
        run('slice.set',value===''?null:{axis:+value,index:cursor[+value]});
      }}>
        <option value="">Off</option>
        {['X · YZ','Y · XZ','Z · XY'].map((name,i)=><option key={name} value={i}>{name}</option>)}
      </select>
    </label>
    {slice&&<label className="option-row slice-index">{'XYZ'[axis]}
      <input type="range" aria-label="Slice index" min="0" max={size[axis]-1} value={slice.index}
        onChange={e=>run('slice.set',{axis,index:+e.target.value})}/>
      <output>{slice.index}</output></label>}
    {selectedPoints.length>0&&<div className="selection-ops">
      <div className="tool-heading">{selectedPoints.length} selected</div>
      <IconButton icon={Paintbrush} label="Paint selection" disabled={blocked} onClick={()=>run('selection.paint')}/>
      <IconButton icon={Eraser} label="Erase selection" disabled={blocked} onClick={()=>run('selection.erase')}/>
      <button onClick={()=>run('selection.clear')}>Clear</button>
    </div>}
  </div>;
}

export function ToolPanel({session}){
  const {slot,tool,markers,blocked,compact,run,shortcut,settingsOpen}=session;
  const {cursor,selection,ghost}=markers;
  return <aside className="toolbox" aria-label="Shared tools">
    <div className="tool-grid">
      {actions.map(([id,Icon,label])=>{
        const binding=shortcut('tool.'+id);
        return <button key={id} title={binding?label+' ('+binding+')':label} aria-label={label}
          disabled={blocked&&drawing(id)} aria-pressed={id===tool} onClick={()=>run('tool.'+id)}>
          <Icon/><span>{label}</span>{binding&&<kbd>{binding}</kbd>}
        </button>;
      })}
    </div>
    {(compact||!settingsOpen)&&<ToolSettings session={session} embedded/>}
    <div className="tool-colours">
      <div className="tool-heading">Colour<small>{names[slot]}</small>
        <button className="brush-colour" aria-label="Open palette" title={'Palette · '+names[slot]}
          style={{background:palette[slot]}} onClick={()=>run('panel.palette')}/>
      </div>
      <Palette slot={slot} choose={n=>run('colour.set',n)}/>
    </div>
    <div className="cursor-controls">
      <div className="tool-heading"><Crosshair/>3D Cursor
        <IconButton icon={LocateFixed} label="Move cursor to selection" disabled={!selection} onClick={()=>run('cursor.set',selection)}/>
        <IconButton icon={RotateCcw} label="Centre cursor" onClick={()=>run('cursor.set',middle)}/>
      </div>
      <div className="xyz">
        {cursor.map((value,axis)=><Coordinate key={axis} {...{value,axis}}
          onChange={n=>run('cursor.set',cursor.map((v,i)=>i===axis?n:v))}/>)}
      </div>
    </div>
    {!compact&&<div className="target-info">
      <div className="tool-heading"><BoxSelect/>Ghost voxel</div>
      <output className={ghost?.invalid?'invalid':''}>{ghost?ghost.point.join('  ·  '):'—  ·  —  ·  —'}</output>
      <p>{ghost?.invalid?(!valid(ghost.point)?'Outside the grid':'No eligible voxels'):ghost?
        actions.find(a=>a[0]===ghost.tool)[2]+' · '+ghost.points.length+(ghost.points.length===1?' voxel':' voxels'):
        selection?'Selected  '+selection.join(', '):'Hover over a voxel to preview.'}</p>
    </div>}
  </aside>;
}
