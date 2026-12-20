import React,{useMemo,useState,useCallback,useEffect} from 'react';
import {
  MousePointer2,Plus,Eraser,Paintbrush,Crosshair,LocateFixed,RotateCcw,BoxSelect
} from 'lucide-react';
import {inside,key,size} from './model.js';
import {names,palette} from './generated.js';
import {IconButton,Palette} from './studio.jsx';

export const actions=[
  ['select',MousePointer2,'Select','1'],['add',Plus,'Add','2'],['erase',Eraser,'Erase','3'],
  ['paint',Paintbrush,'Paint','4'],['cursor',Crosshair,'3D Cursor','C']
];
const middle=size.map(n=>Math.floor(n/2));
const cursorKey='spritejank.kestrel.cursor.v1';
const editing=tool=>['add','paint','erase'].includes(tool);

function savedCursor(){
  try{
    const p=JSON.parse(localStorage.getItem(cursorKey));
    if(Array.isArray(p)&&p.length===3&&p.every(Number.isInteger)&&inside(p))return p;
  }catch{/* Local storage is optional. */}
  return middle;
}

// The picking viewport supplies the centre. Work in integer document coordinates
// from here on, using the same brush footprint for preview and commit.
function target(point,tool,occupied,width,color){
  const invalid=!inside(point);
  const single={tool,point,points:[point],color,invalid};
  if(invalid||!editing(tool))return single;
  const points=[],r=(width-1)/2;
  for(let z=-r;z<=r;z++)for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
    const cell=[point[0]+x,point[1]+y,point[2]+z];
    if(!inside(cell))continue;
    const filled=occupied.has(key(cell));
    if(tool==='add' ? !filled : filled)points.push(cell);
  }
  return {...single,points,invalid:!points.length};
}

export function useEditing({cells,slot,setSlot,edit,doc,busy},compact,go){
  const [tool,setTool]=useState('select'),[width,setWidth]=useState(1);
  const [cursor,place]=useState(savedCursor),[selection,select]=useState(null);
  const [hover,setHover]=useState(null);
  const occupied=useMemo(()=>new Set(cells.map(key)),[cells]);
  const blocked=doc.blocked||busy;
  const active=blocked&&editing(tool)?'select':tool;
  useEffect(()=>{
    try{localStorage.setItem(cursorKey,JSON.stringify(cursor));}catch{/* Session only. */}
  },[cursor]);
  useEffect(()=>{
    if(selection&&!occupied.has(key(selection)))select(null);
  },[occupied,selection]);
  // A delayed leave from the previous viewport cannot clear the new target.
  const preview=useCallback((id,point,action)=>{
    setHover(previous=>point?{id,point,action}:previous?.id===id?null:previous);
  },[]);
  const markers=useMemo(()=>{
    const ghost=hover&&(hover.action===active||hover.action==='cursor')?
      target(hover.point,hover.action,occupied,width,palette[slot]):null;
    return {cursor,selection,ghost};
  },[hover,cursor,selection,active,occupied,width,slot]);
  function apply(point,color,action){
    if(!inside(point))return;
    if(action==='cursor')return place(point);
    if(action==='select')return select(point);
    if(blocked||action!==active)return;
    const stroke=target(point,action,occupied,width,palette[slot]);
    if(!stroke.invalid)edit(point,color,action,stroke.points);
  }
  function choose(s){
    setSlot(s);
    if(active!=='add'&&!blocked)setTool('paint');
    if(compact)go('viewport');
  }
  function activate(next){
    if(blocked&&editing(next))return;
    setTool(next);
    if(compact)go('viewport');
  }
  function deselect(){
    select(null);
    setTool('select');
  }
  return {tool:active,markers,preview,apply,choose,activate,place,width,setWidth,deselect,blocked};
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

export function ToolPanel({session}){
  const {slot,choose,tool,activate,markers,place,blocked,width,setWidth,compact,desk}=session;
  const {cursor,selection,ghost}=markers;
  return <aside className="toolbox" aria-label="Shared tools">
    <div className="tool-grid">
      {actions.map(([id,Icon,label,shortcut])=>
        <button key={id} title={label+' ('+shortcut+')'} aria-label={label}
          disabled={blocked&&editing(id)} aria-pressed={id===tool} onClick={()=>activate(id)}>
          <Icon/><span>{label}</span><kbd>{shortcut}</kbd>
        </button>)}
    </div>
    <div className="brush-row">
      <label>Brush <select aria-label="Brush size" value={width} onChange={e=>setWidth(+e.target.value)}>
        <option value="1">1 × 1 × 1</option><option value="3">3 × 3 × 3</option>
      </select></label>
      <button className="brush-colour" aria-label="Open palette" title={'Palette · '+names[slot]}
        style={{background:palette[slot]}} onClick={()=>compact?session.go('palette'):desk.open('palette')}/>
    </div>
    <div className="tool-colours">
      <div className="tool-heading">Colour<small>{names[slot]}</small></div>
      <Palette slot={slot} choose={choose}/>
    </div>
    <div className="cursor-controls">
      <div className="tool-heading"><Crosshair/>3D Cursor
        <IconButton icon={LocateFixed} label="Move cursor to selection" disabled={!selection} onClick={()=>place(selection)}/>
        <IconButton icon={RotateCcw} label="Centre cursor" onClick={()=>place(middle)}/>
      </div>
      <div className="xyz">
        {cursor.map((value,axis)=><Coordinate key={axis} {...{value,axis}}
          onChange={n=>place(old=>old.map((v,i)=>i===axis?n:v))}/>)}
      </div>
      <p>{compact?'Choose 3D Cursor and tap a voxel.':'Shift-click a voxel to place the cursor.'}</p>
    </div>
    {!compact&&<div className="target-info">
      <div className="tool-heading"><BoxSelect/>Ghost voxel</div>
      <output className={ghost?.invalid?'invalid':''}>{ghost?ghost.point.join('  ·  '):'—  ·  —  ·  —'}</output>
      <p>{ghost?.invalid?'Outside the grid':ghost?
        actions.find(a=>a[0]===ghost.tool)[2]+' · '+ghost.points.length+(ghost.points.length===1?' voxel':' voxels'):
        selection?'Selected  '+selection.join(', '):'Hover over a voxel to preview.'}</p>
    </div>}
  </aside>;
}
