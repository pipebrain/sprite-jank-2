import React,{useMemo,useState,useCallback,useEffect,useRef} from 'react';
import {
  MousePointer2,Plus,Eraser,Paintbrush,Crosshair,LocateFixed,RotateCcw,Move,RotateCw,Scaling,Box,
  Pipette,PaintBucket,Slash,RectangleHorizontal,Grid3X3,Palette as Swatches
} from 'lucide-react';
import {inside,key,size,slotBuffer} from './model.js';
import {names,palette} from './generated.js';
import {IconButton,Palette} from './studio.jsx';
import {voxelTools} from './voxel-tools.js';
import {resolveTool,toolModes} from './tool-modes.js';
import {geometry,usePrecision,names as precisionTools} from './precision.js';
import {PrecisionSettings} from './precision-settings.jsx';
import {gridDefaults} from './grid-settings.jsx';
import './tools.css';

export const actions=[
  ['select',MousePointer2,'Select','1'],['move',Move,'Move'],['rotate',RotateCw,'Rotate'],
  ['cursor',Crosshair,'3D Cursor','C'],['add',Plus,'Add','2'],['erase',Eraser,'Erase','3'],
  ['paint',Paintbrush,'Paint','4'],['eyedropper',Pipette,'Eyedropper','I'],
  ['line',Slash,'Line','L'],['rectangle',RectangleHorizontal,'Rectangle','R'],['fill',PaintBucket,'Fill','G'],
  ['extrude',Box,'Extrude'],['scale',Scaling,'Scale']
];
const {target,box,flip,rotate}=voxelTools({inside,key,size});
const middle=()=>size.map(n=>Math.floor(n/2));
const cursorKey='spritejank.kestrel.cursor.v1';
const brush=tool=>['add','paint','erase'].includes(tool);
const drawing=tool=>brush(tool)||['line','rectangle','fill','matching'].includes(tool);
const paired=tool=>['box','line','rectangle'].includes(tool);
const valid=p=>Array.isArray(p)&&p.length===3&&inside(p);

function savedCursor(){
  try{
    const p=JSON.parse(localStorage.getItem(cursorKey));
    if(valid(p))return p;
  }catch{/* Local storage is optional. */}
  return middle();
}

export function useEditing({cells,slot,setSlot,edit,transform,doc,documentId,busy},compact,go){
  const reconstruction=doc.example===undefined?doc.refs.length>0:!!doc.example;
  const initialTool=reconstruction?'select':'add';
  const [current,setCurrent]=useState(documentId);
  const [dimensions,rememberSize]=useState(doc.size);
  const [tool,setTool]=useState(initialTool),[width,setWidth]=useState(1);
  const [choice,setChoice]=useState(null);
  const [shape,setShape]=useState('cube'),[mirror,setMirror]=useState([false,false,false]);
  const [grid,setGrid]=useState(gridDefaults);
  const construction=useMemo(()=>({...grid,width}),[grid,width]);
  const [slice,changeSlice]=useState(null);
  const [cursor,place]=useState(reconstruction?savedCursor:middle),[selected,setSelected]=useState([]);
  const [pivotChoice,setPivot]=useState(null);
  const [region,setRegion]=useState(null),[marquee,setMarquee]=useState(null);
  // Follow a sparse selection across transforms and undo without putting UI state
  // in project files. Selecting again ends the previous selection's history.
  const versions=useRef(new WeakMap());
  function select(points,bounds=null){
    versions.current=new WeakMap();
    setPivot(null);
    setRegion(bounds);
    setSelected(points);
  }
  const [hover,setHover]=useState(null),[anchor,setAnchor]=useState(null);
  const [draft,setDraft]=useState(null),drag=useRef(null);
  // Grid growth keeps coordinates. Undo may shrink the grid under a cursor,
  // slice or selection placed since the import.
  if(dimensions!==doc.size){
    rememberSize(doc.size);
    setHover(null);setAnchor(null);setDraft(null);setMarquee(null);
    if(!valid(cursor))place(cursor.map((v,i)=>Math.min(v,size[i]-1)));
    if(slice&&slice.index>=size[slice.axis])changeSlice(null);
    if((region&&!valid(region.hi))||selected.some(p=>!valid(p)))select([]);
  }
  // Discard coordinates from the old lattice before any viewport sees them.
  // A tab switch, stroke or undo keeps the same document ID.
  if(current!==documentId){
    setCurrent(documentId);
    setTool(initialTool);setChoice(null);setWidth(1);setShape('cube');setMirror([false,false,false]);
    setGrid(gridDefaults);changeSlice(null);place(middle());
    select([]);setHover(null);setAnchor(null);setDraft(null);
  }
  // An indexed palette uses at most 4 MiB even on a full grid. Reuse the
  // original cells for iteration rather than building millions of map entries.
  const occupied=useMemo(()=>{
    const slots=slotBuffer(size[0]*size[1]*size[2],doc.palette);
    for(const cell of cells)slots[key(cell)]=cell[3];
    return {
      has:id=>!!slots[id],get:id=>slots[id]||undefined,
      *keys(){for(const cell of cells)yield key(cell);}
    };
  },[cells,documentId,doc.size,doc.palette]);
  const blocked=doc.blocked||busy;
  const active=blocked&&drawing(tool)?'select':tool;
  const selectMode=active==='select'?choice??'single':'single';
  const {gesture:basic,operation,mode}=resolveTool(active,choice);
  const transforming=active!=='select'&&precisionTools.includes(active);
  const gesture=transforming?'select':selectMode==='box'?'marquee':selectMode==='cube'?'box':basic;
  const selectedPoints=useMemo(()=>selected.filter(p=>occupied.has(key(p))),[selected,occupied]);
  const selectionKeys=useMemo(()=>selectedPoints.length||region?new Set(selectedPoints.map(key)):null,[selectedPoints,region]);
  const settings=useMemo(()=>({occupied,width,shape,mirror,slice,selectionKeys,operation,slot}),
    [occupied,width,shape,mirror,slice,selectionKeys,operation,slot]);
  const selection=selectedPoints[0]??null;
  const pivot=pivotChoice==='cursor'?'cursor':(selection||region)&&pivotChoice!=='slice'?'selection':'slice';

  useEffect(()=>{
    if(!reconstruction)return;
    try{localStorage.setItem(cursorKey,JSON.stringify(cursor));}catch{/* Session only. */}
  },[cursor,reconstruction]);
  const cancelStroke=useCallback(()=>{
    drag.current=null;
    setMarquee(null);
    setDraft(null);
    setAnchor(null);
  },[]);
  const precision=usePrecision({tool:active,selectMode,doc,documentId,occupied,selectedPoints,region,cursor,pivot,
    slice,snap:grid.snap,blocked,activate,select,cancelStroke,transform,rememberSelection});
  useEffect(()=>{
    cancelStroke();
    if(doc.label==='Clear scene'){
      setTool('add');setChoice(null);setHover(null);select([]);
      return;
    }
    const restored=versions.current.get(doc);
    if(restored)setRegion(restored.bounds);
    setSelected(old=>restored?.points??(old.some(p=>!occupied.has(key(p)))?old.filter(p=>occupied.has(key(p))):old));
  },[occupied,cancelStroke,doc]);

  // An old viewport's delayed leave must not clear another viewport's target.
  const preview=useCallback((id,point,action)=>{
    setHover(previous=>point?{id,point,action}:previous?.id===id?null:previous);
  },[]);
  function ghostAt(point,renderer){
    preview('keyboard',point,gesture);
    if(gesture==='marquee'&&anchor&&renderer)setMarquee(renderer.marqueeBetween(anchor.point,point));
  }
  function marqueeCorner(point,renderer){
    if(!anchor)return setAnchor({point});
    onMarquee('end',renderer.marqueeBetween(anchor.point,point));
  }
  function footprint(point,action,origin){
    const start=origin?.point??point;
    if(action==='box')return box(start,point,occupied,slice);
    if(!drawing(action))return [point];
    return target(point,action,settings,start,origin?.axis);
  }
  const markers=useMemo(()=>{
    let ghost=draft;
    if(!ghost&&hover&&((!transforming&&hover.action===gesture&&(gesture!=='marquee'||hover.id==='keyboard'))||hover.action==='cursor')){
      const {point,action}=hover;
      ghost={point,tool:action,points:footprint(point,action,anchor)};
    }
    if(ghost)ghost={...ghost,operation:ghost.tool===gesture?operation:ghost.tool,
      color:palette[slot],invalid:!valid(ghost.point)||!ghost.points.length};
    return {cursor,selection,selectedPoints,ghost,anchor:anchor?.point,anchorAxis:anchor?.axis};
  },[hover,cursor,selection,selectedPoints,gesture,operation,settings,slot,draft,anchor,transforming,doc.palette]);

  function selectBox(start,end){
    const points=valid(start)&&valid(end)?box(start,end,occupied,slice):[];
    precision.cancel();
    const bounds=geometry.boundsOf([start,end]);
    if(slice){
      if(bounds.lo[slice.axis]>slice.index||bounds.hi[slice.axis]<slice.index)throw Error('Selection misses the active slice.');
      bounds.lo[slice.axis]=bounds.hi[slice.axis]=slice.index;
    }
    precision.combinePoints(points,bounds);
    return points;
  }
  function rememberSelection(next,moved,bounds=null){
    if(!next||!selection)return;
    versions.current.set(doc,{points:selectedPoints,bounds:region});
    versions.current.set(next,{points:moved,bounds});
    setRegion(bounds);
    setSelected(moved);
  }
  function erase(points,label){
    if(!points.length||blocked)return;
    if(!selection)return edit(points[0],0,label,points);
    // Undo must restore the selection mask along with the deleted voxels.
    const removed=new Set(points.map(key));
    const next=transform(points.map(p=>[...p,0]),label+' · '+points.length+' selected');
    rememberSelection(next,selectedPoints.filter(p=>!removed.has(key(p))));
  }
  function transformTarget(operation,label){
    if(blocked||(!selection&&!slice))return false;
    const {changes,moved}=operation({occupied,selectedPoints,slice,pivot,cursor});
    cancelStroke();setHover(null);
    if(!changes.length)return false;
    const scope=selection?'selection':'slice '+'XYZ'[slice.axis]+' = '+slice.index;
    const next=transform(changes,label+' · '+scope);
    rememberSelection(next,moved);
    return !!next;
  }
  function sample(point){
    const colour=valid(point)&&occupied.get(key(point));
    if(colour){setSlot(colour);activate('paint');}
    return colour;
  }
  function commit(point,colour,action,points,start){
    if(action==='box')precision.combinePoints(points,geometry.boundsOf([start??point,point]));
    else if(!blocked&&points.length){
      if(operation==='erase')return erase(points,toolName);
      edit(point,colour,toolName,points);
    }
  }
  function apply(point,colour=slot,action=gesture,axis){
    if(!valid(point))return;
    if(action==='cursor')return place(point);
    if(transforming||precision.spec)return;
    if(action==='select'||action==='marquee')return precision.combinePoints(occupied.has(key(point))&&
      (!slice||point[slice.axis]===slice.index)?[point]:[]);
    if(action==='eyedropper')return sample(point);
    if(action!==gesture&&!(action==='box'&&gesture==='marquee')||blocked&&drawing(action))return;
    if(paired(action)&&!anchor)return setAnchor({point,axis});
    commit(point,colour,action,footprint(point,action,anchor),anchor?.point);
    setAnchor(null);
  }

  // Keep the working stroke outside document history. Viewport picking samples
  // intermediate screen pixels, so no line is carved through hidden geometry.
  function stroke(phase,point,colour=slot,action=gesture,axis){
    if(phase==='cancel'||precision.spec||action!==gesture||blocked&&drawing(action))return cancelStroke();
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
      if(start.result)commit(start.last,start.colour,action,start.result,start.point);
      cancelStroke();
    }
  }
  function setSlice(next){
    if(next!==null&&(![0,1,2].includes(next?.axis)||!Number.isInteger(next.index)||
      next.index<0||next.index>=size[next.axis]))return;
    precision.reset();setHover(null);select([]);changeSlice(next);
  }
  function setConstruction({plane,spacing,snap}){
    cancelStroke();
    setGrid({plane,spacing,snap});
  }
  function choose(s){
    if(!Number.isInteger(s)||s<=0||s>=palette.length)return;
    setSlot(s);
    if(!['add','line','rectangle','fill','box'].includes(active)&&!blocked)activate('paint');
    else if(compact)go('viewport');
  }
  function activate(next,value=null){
    if(!actions.some(a=>a[0]===next)||blocked&&drawing(next))return;
    precision.reset();setTool(next);setChoice(value);
    const nextGesture=value==='cube'?'box':value==='box'?'marquee':resolveTool(next,value).gesture;
    setHover(old=>old?.id==='keyboard'?{...old,action:nextGesture}:null);
    if(compact&&value===null)go('viewport');
  }
  function deselect(){
    precision.reset();setHover(null);select([]);setTool('select');setChoice(null);
  }
  const name=actions.find(a=>a[0]===active)[2];
  const toolName=selectMode!=='single'?(selectMode==='cube'?'Cube Select':'Box Select'):
    mode&&mode!=='brush'?name+' · '+toolModes[active][mode]:name;
  function onMarquee(phase,points){
    if(phase==='end'){setAnchor(null);precision.combinePoints(points);}
    setMarquee(phase==='end'||phase==='cancel'?null:points);
  }
  const shared=useMemo(()=>({...markers,ghost:precision.spec?null:markers.ghost,marquee,
    highlightSelection:!!precision.kind,transform:precision.overlay}),[markers,marquee,precision.kind,precision.overlay]);
  return {tool:active,gesture,mode,operation,toolName,markers:shared,precision,onMarquee,marqueeCorner,preview,ghostAt,apply,choose,activate,place,width,setWidth,deselect,blocked,
    slice,setSlice,construction,setConstruction,shape,setShape,mirror,setMirror,sample,selectBox,selectedPoints,stroke,cancelStroke,
    pivot,setPivot,flipTarget:(axis,label)=>transformTarget(settings=>flip(axis,settings),label),
    rotateTarget:(plane,turn,label)=>transformTarget(settings=>rotate(plane,turn,settings),label),
    paintSelection:()=>{if(!blocked&&selection)edit(selection,slot,'paint',selectedPoints);},
    eraseSelection:()=>erase(selectedPoints,'Erase')};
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
  cursor:'Place the cursor on a voxel or the construction plane.',
  fill:'Sample a colour and follow touching faces.',
  line:'Drag or choose two endpoints.',
  rectangle:'Drag a rectangle on the first face plane.',
  box:'Drag or choose opposite corners to select a region.'
};

export function ToolSettings({session}){
  const {tool,gesture,mode,operation,run,markers,slot,width,shape,mirror,slice,selectedPoints,blocked,construction}=session;
  const {cursor}=markers;
  const axis=slice?.axis;
  const scope=selectedPoints.length?'selection':slice?'slice':'model';
  const hint=gesture==='matching'?'Erase this colour across the '+scope+'.':
    gesture==='fill'&&operation==='erase'?'Erase touching voxels of one colour.':hints[gesture];
  return <aside className="tool-options toolbox" aria-label="Tool settings">
    <div className="tool-heading">
      {actions.find(a=>a[0]===tool)[2]}
      <small>{session.precision.kind?selectedPoints.length+' selected':
        operation==='erase'?(session.precision.region?'Selection only':slice?'Slice only':'Whole model'):names[slot]}</small>
      <button className="tool-grid-settings" aria-label="Grid and snap" title="Grid and snap"
        onClick={()=>run('grid.settings')}><Grid3X3/><span>{construction.plane==='auto'?'Grid':construction.plane.toUpperCase()}</span></button>
    </div>
    {session.precision.kind&&<PrecisionSettings session={session}/>}
    {mode&&<label className="option-row tool-mode">{tool==='erase'?'Mode':'Operation'}
      <select aria-label={tool==='erase'?'Erase mode':'Operation'} value={mode}
        className={operation==='erase'?'destructive':''} onChange={e=>run(tool+'.'+e.target.value)}>
        {Object.entries(toolModes[tool]).map(([id,label])=><option key={id} value={id}>{label}</option>)}
      </select>
    </label>}
    {brush(gesture)?<div className="brush-options">
      <label>Size<select aria-label="Brush size" value={width} onChange={e=>run('brush.size',+e.target.value)}>
        {[1,3,5,7].map(n=><option key={n} value={n}>{n}³</option>)}
      </select></label>
      <label>Shape<select aria-label="Brush shape" value={shape} onChange={e=>run('brush.shape',e.target.value)}>
        <option value="cube">Cube</option><option value="sphere">Sphere</option>
      </select></label>
    </div>:!session.precision.kind&&<p>{markers.anchor?'Choose the opposite endpoint.':hint}</p>}
    {drawing(tool)&&gesture!=='matching'&&<div className="option-row"><span>Mirror</span>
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
    {(!session.precision.kind||tool==='select')&&(selectedPoints.length>0||slice)&&<>
      <div className="option-row transform-tools">
        <span>{selectedPoints.length?'Flip selection':'Flip slice'}</span>
        {session.flips.map(({id,label,icon:Icon,disabled,axis})=>
          <button key={id} aria-label={label} title={disabled||label+' · '+axis+' axis'}
            disabled={!!disabled} onClick={()=>run(id)}><Icon/>{axis}</button>)}
      </div>
      <div className="option-row transform-tools">
        <span>Rotate</span>
        {session.rotations.map(({id,label,icon:Icon,disabled,angle})=>
          <button key={id} aria-label={label} title={disabled||label}
            disabled={!!disabled} onClick={()=>run(id)}>{angle===90&&<Icon/>}{angle}°</button>)}
      </div>
      <label className="option-row">Pivot
        <select aria-label="Rotation pivot" value={session.pivot} onChange={e=>run('pivot.'+e.target.value)}>
          {session.pivots.map(({id,label,disabled,value})=>
            <option key={id} disabled={!!disabled} value={value}>{label}</option>)}
        </select>
      </label>
    </>}
    {selectedPoints.length>0&&<div className="selection-ops">
      <div className="tool-heading">{selectedPoints.length} selected</div>
      <IconButton icon={Paintbrush} label="Paint selection" disabled={blocked} onClick={()=>run('selection.paint')}/>
      <IconButton icon={Eraser} label="Erase selection" disabled={blocked} onClick={()=>run('selection.erase')}/>
      <button onClick={()=>run('selection.clear')}>Clear</button>
    </div>}
  </aside>;
}

export function ToolPanel({session}){
  const {tool,blocked,run,shortcut}=session;
  return <aside className="toolbox tools" aria-label="Shared tools">
    <div className="tool-grid">
      {actions.map(([id,Icon,label])=>{
        const binding=shortcut('tool.'+id);
        return <button key={id} title={binding?label+' ('+binding+')':label} aria-label={label}
          disabled={blocked&&drawing(id)} aria-pressed={id===tool} onClick={()=>run('tool.'+id)}>
          <Icon/><span>{label}</span>{binding&&<kbd>{binding}</kbd>}
        </button>;
      })}
    </div>
  </aside>;
}

export function Colours({session}){
  const {slot,run}=session;
  return <aside className={'swatches'+(palette.length>13?' expanded-palette':'')}>
    <Palette label={session.projectName+' palette'} slot={slot} choose={n=>run('colour.set',n)}/>
    <div className="pigment">
      <i style={{background:palette[slot]}}/>
      <div title={names[slot]}>{names[slot]===palette[slot]?'Slot '+slot:names[slot]}<small>{palette[slot]}</small></div>
      <IconButton label="Edit project palette" icon={Swatches} onClick={()=>run('palette.open')}/>
    </div>
  </aside>;
}

export function CursorPanel({session}){
  const {markers:{cursor,selection},run}=session;
  return <aside className="toolbox cursor-controls">
    <div className="tool-heading">Position
      <IconButton icon={LocateFixed} label="Move cursor to selection" disabled={!selection} onClick={()=>run('cursor.set',selection)}/>
      <IconButton icon={RotateCcw} label="Centre cursor" onClick={()=>run('cursor.center')}/>
    </div>
    <div className="xyz">
      {cursor.map((value,axis)=><Coordinate key={session.documentId+'-'+axis} {...{value,axis}}
        onChange={n=>run('cursor.set',cursor.map((v,i)=>i===axis?n:v))}/>)}
    </div>
    <p>{session.compact?'Select 3D Cursor in Tools, then tap a voxel.':'Shift-click a voxel to place the cursor.'}</p>
  </aside>;
}

export function GhostPanel({session}){
  const {ghost,selection}=session.markers;
  const hint=session.compact?'Preview a target with the arrow keys.':'Hover over a voxel to preview.';
  return <aside className="toolbox target-info">
    <div className="tool-heading">Target <small>X · Y · Z</small></div>
    <output className={ghost?.invalid?'invalid':''}>{ghost?ghost.point.join('  ·  '):'—  ·  —  ·  —'}</output>
    <p>{ghost?.invalid?(!valid(ghost.point)?'Outside the grid':'No eligible voxels'):ghost?
      (ghost.tool==='cursor'?'3D Cursor':session.toolName)+' · '+ghost.points.length+(ghost.points.length===1?' voxel':' voxels'):
      selection?'Selected  '+selection.join(', '):hint}</p>
  </aside>;
}
