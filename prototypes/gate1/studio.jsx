import React,{useEffect,useMemo,useReducer,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Box, Undo2, Redo2, CircleHelp, Download, Layers, Plus, Minus, RotateCcw, Orbit, Paintbrush, Eraser,
  Grid3X3, Maximize2, Minimize2, Eye, EyeOff, Upload, X, Pencil, FlaskConical,
  SlidersHorizontal, Mouse, ChevronRight, TriangleAlert, Check, Focus, ScanLine, Info, FileImage,
} from 'lucide-react';
import {palette, names, notices, truth, references} from './generated.js';
import {measurements, rebuild, example, history, editCells, editPatch, materialize, views, rgba, registeredRGBA, slotBuffer, size, exampleSize, configureGrid} from './model.js';
import {startEngine,decodeExamples,decodePNG} from './runtime.js';
import {createViewport} from './viewport.js';
import './style.css';

const fmt=n=>n.toLocaleString('en-US');
const pct=v=>v===1 ? '100%' : v===0 ? '0%' : (v>0.999 ? '>99.9%' : (100*v).toFixed(1)+'%');
const tools=[
  ['orbit',Orbit,'Orbit','1'],['add',Plus,'Add','2'],['erase',Eraser,'Erase','3'],['paint',Paintbrush,'Paint','4']
];
const toolHelp={orbit:'Drag to orbit',add:'Click a face to add',erase:'Click a voxel to erase',paint:'Click a voxel to paint'};
function save(name,content,type='application/json') {
  const a=document.createElement('a');
  const url=typeof content==='string' && content.startsWith('data:image/png;') ? content :
    URL.createObjectURL(new Blob([content],{type}));
  a.download=name; a.href=url; a.click();
  if (url.startsWith('blob:')) setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function readTruth() {
  const bytes=Uint8Array.from(atob(truth),s=>s.charCodeAt(0)), cells=[];
  for (let i=0;i<bytes.length;i+=4) cells.push(Array.from(bytes.subarray(i,i+4)));
  return cells;
}
function Logo(){
  return <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
    <path d="M16 1 30 8.5 16 16 2 8.5Z" fill="#ffb36f"/>
    <path d="M2 11 15 18v13L2 24Z" fill="#ff762b"/>
    <path d="m17 18 13-7v6.2l-6.5 3.5v6.7L17 31Z" fill="#ff9147"/>
  </svg>;
}
function IconButton({icon:Icon,label,active,...props}) {
  return <button type="button" className={'icon'+(active?' on':'')} aria-label={label} title={label} {...props}><Icon size={17}/></button>;
}
function Bitmap({slots,view,marked,source,pixels,colours=palette,className='',...props}) {
  const ref=useRef();
  useEffect(()=>{
    const data=source?.rgba?registeredRGBA(source,view):pixels?.rgba??rgba(slots,colours);
    if (marked) slots.forEach((s,k)=>{
      const projected=marked[k];
      if (s && !projected) data.set([255,75,112,255],k*4);
      if (!s && projected) data.set([86,217,255,255],k*4);
    });
    ref.current.getContext('2d').putImageData(new ImageData(data,view.width,view.height),0,0);
  },[slots,view,marked,source,pixels,colours]);
  return <canvas ref={ref} width={view.width} height={view.height} className={'bitmap '+className}
    style={{aspectRatio:view.width+'/'+view.height}} {...props}/>;
}
function Palette({slot,choose,label='Kestrel palette',colours=palette,labels=names}) {
  const grid=useRef();
  useEffect(()=>{
    const el=grid.current,child=el.children[slot-1];
    if(!child||el.scrollHeight<=el.clientHeight)return;
    const box=el.getBoundingClientRect(),selected=child.getBoundingClientRect();
    if(selected.top<box.top)el.scrollTop+=selected.top-box.top-5;
    else if(selected.bottom>box.bottom)el.scrollTop+=selected.bottom-box.bottom+5;
  },[slot,colours.length]);
  return <div ref={grid} className={'palette'+(colours.length>13?' many':'')} aria-label={label}>
    {colours.slice(1).map((color,i)=><button key={i} type="button" style={{backgroundColor:color}}
      title={labels[i+1]+' · '+color+' · Slot '+(i+1)} aria-label={'Use '+labels[i+1]} aria-pressed={slot===i+1}
      onClick={()=>choose(i+1)}/>)}
  </div>;
}
function Dialog({title,dismiss,children}) {
  const ref=useRef();
  useEffect(()=>{const el=ref.current;el.showModal();return ()=>el.close();},[]);
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();dismiss?.();}} aria-label={title}>
    <header><h2>{title}</h2>{dismiss&&<IconButton icon={X} label="Close" onClick={dismiss}/>}</header>
    {children}
  </dialog>;
}
function MaskEditor({source,view,dismiss,apply,slot:initial}) {
  const [slot,setSlot]=useState(initial), [erase,setErase]=useState(false);
  const [stack,dispatch]=useReducer(history,{past:[],present:{slots:source.slots,rgba:source.rgba},future:[]});
  const draft=useRef(), previous=useRef(), [live,setLive]=useState(null);
  function draw(e) {
    if (!draft.current) return;
    const r=e.currentTarget.getBoundingClientRect();
    const x=Math.floor((e.clientX-r.left)*source.width/r.width);
    const y=Math.floor((e.clientY-r.top)*source.height/r.height);
    if (x<0||y<0||x>=source.width||y>=source.height) { previous.current=null; return; }
    // Fill intervening raster cells even if a quick pointer stroke skips pixels.
    const [px,py]=previous.current||[x,y], dx=x-px, dy=y-py;
    previous.current=[x,y];
    const count=Math.max(1,Math.abs(dx),Math.abs(dy)), s=erase?0:slot;
    const colour=draft.current.rgba&&rgba([s],palette);
    for(let n=1;n<=count;n++) {
      const u=Math.round(px+n*dx/count), v=Math.round(py+n*dy/count);
      const i=v*source.width+u;
      draft.current.slots[i]=s;
      if(colour)draft.current.rgba.set(colour,i*4);
    }
    setLive({...draft.current});
  }
  function finish(){
    if (!draft.current) return;
    const {slots,rgba}=draft.current;
    if(slots.some((v,i)=>v!==stack.present.slots[i])||rgba?.some((v,i)=>v!==stack.present.rgba[i]))dispatch(draft.current);
    draft.current=null; previous.current=null; setLive(null);
  }
  return <Dialog title={'Edit '+view.label.toLowerCase()+' mask'} dismiss={dismiss}>
    <div className="masktools">
      <IconButton label="Fill pixel" icon={Paintbrush} active={!erase} onClick={()=>setErase(false)}/>
      <IconButton label="Clear pixel" icon={Eraser} active={erase} onClick={()=>setErase(true)}/>
      <span className="sep"/>
      <IconButton label="Undo stroke" icon={Undo2} disabled={!stack.past.length} onClick={()=>dispatch('undo')}/>
      <IconButton label="Redo stroke" icon={Redo2} disabled={!stack.future.length} onClick={()=>dispatch('redo')}/>
      <small>{source.width} × {source.height} px</small>
    </div>
    <div className="drawwell checker"><div className="maskframe" style={{'--w':source.width,'--h':source.height}}>
      <Bitmap view={source} slots={(live||stack.present).slots} pixels={live||stack.present} aria-label="Mask pixels"
      onPointerDown={e=>{if(e.isPrimary){
        e.currentTarget.setPointerCapture(e.pointerId);
        draft.current={slots:stack.present.slots.slice(),rgba:stack.present.rgba?.slice()};
        draw(e);
      }}}
      onPointerMove={e=>{if(e.isPrimary)draw(e);}} onLostPointerCapture={finish}/></div></div>
    <Palette slot={erase?0:slot} choose={s=>{setSlot(s);setErase(false);}}/>
    <footer><button onClick={dismiss}>Cancel</button><button className="primary" onClick={()=>apply(stack.present)}>Apply mask</button></footer>
  </Dialog>;
}
export function Importer({initial,dismiss,apply,maxAxis,oversize,validateName}) {
  const [index,setIndex]=useState(initial), [error,setError]=useState(''), [reading,setReading]=useState(false);
  const [pending,preview]=useState(null);
  const input=useRef();
  const view=views[index];
  async function read(e){
    const file=e.target.files[0];
    if(!file)return;
    e.target.value='';setError('');setReading(true);
    try{
      validateName?.(file.name);
      const image=await decodePNG(file,index,maxAxis);
      // A cancelled file read must not edit a subsequently opened project.
      if(!input.current)return;
      const ref={...image,custom:true,filename:file.name,shifted:false,modified:false};
      if(oversize&&(ref.width>view.width||ref.height>view.height))preview(ref);
      else apply(index,ref);
    }catch(err){setError(err.message);}
    finally{setReading(false);}
  }
  return <Dialog title="Import reference" dismiss={dismiss}>
    {pending?oversize(index,pending,()=>preview(null)):<div className="bodytext">
      <label>Assign view<select value={index} disabled={reading} onChange={e=>{setIndex(+e.target.value);setError('');}}>
        {views.map((v,i)=><option key={i} value={i}>{v.label} · {v.width} × {v.height} px</option>)}
      </select></label>
      <p>Choose a PNG up to {maxAxis??view.width} × {maxAxis??view.height} pixels and 4 MiB. Each pixel represents one voxel. {maxAxis?'Guides keep their original colours. Masks use the project palette.':'Colours snap to the project palette.'} Alpha below 128 is empty in the mask.</p>
      {oversize&&<p>If the image exceeds this view, you can review grid options before importing.</p>}
      <label className="fileButton"><Upload size={18}/>Choose PNG
        <input ref={input} type="file" accept="image/png" disabled={reading} onChange={read}/>
      </label>
      {error&&<p role="alert">{error}</p>}
    </div>}
  </Dialog>;
}
function Help({dismiss,workspace}) {
  return <Dialog title="Reconstruction guide" dismiss={dismiss}>
    <div className="bodytext">
      <h3>Start with three silhouettes</h3>
      <p>Kestrel faces −Y. Front, side (+X) and top (+Z) intersect in a 32 × 20 × 48 grid. Each voxel takes its closest visible surface colour. Ties favour the first enabled view.</p>
      <h3>Correct a reference</h3>
      <p>{workspace?'Open Help → Tutorials → Reference Alignment.':'Try the shifted side example.'} Raise X to move right or Y to move down. Pink marks missing pixels and cyan marks excess. Edit a mask or hide a view to relax the intersection. Changes rebuild automatically and keep voxel edits at their coordinates.</p>
      <h3>Edit the model</h3>
      <p>Drag to orbit and scroll to zoom. {workspace?'Use 1–4 for Select, Add, Erase and Paint. Shift-click to place the shared 3D cursor. Shift-drag to pan.':'Keys 1–4 select orbit, add, erase or paint.'} Click a face to edit. Use ⌘/Ctrl Z to undo, Shift Z with the same modifier to redo. History keeps 64 steps in this session.</p>
      <h3>Read the scores</h3>
      <p>IoU divides overlap by the union. Silhouettes compare visible coverage, including missing pixels outside the grid. 3D occupancy compares filled cells to the hidden original, regardless of colour. Imported PNGs disable this comparison.</p>
      <p>Export saves a JSON snapshot of the inputs, current cells and scores. {workspace?'Use File → Save for a complete editable project.':'Changes stay in memory until you close the page.'}</p>
    </div>
    <footer><button onClick={()=>save('NOTICES.txt',notices,'text/plain')}>Notices</button><button className="primary" onClick={dismiss}>Done</button></footer>
  </Dialog>;
}

function Stepper({axis,value,set,limit}) {
  const [draft,change]=useState(String(value));
  useEffect(()=>change(String(value)),[value]);
  const label='Offset '+axis;
  const commit=()=>{
    const next=Number(draft);
    if (Number.isInteger(next) && Math.abs(next)<=limit && next!==value) set(next);
    else change(String(value));
  };
  return <div className="stepper">
    <span>{axis}</span>
    <IconButton label={'Decrease '+axis} icon={Minus} disabled={value<=-limit} onClick={()=>set(value-1)}/>
    <input type="text" inputMode="numeric" aria-label={label} value={draft}
      onChange={e=>change(e.target.value)} onFocus={e=>e.target.select()} onBlur={commit}
      onKeyDown={e=>{
        if(e.key==='Enter')e.currentTarget.blur();
        if(e.key==='Escape')change(String(value));
        if(e.key==='ArrowUp' && value<limit)set(value+1);
        if(e.key==='ArrowDown' && value>-limit)set(value-1);
      }}/>
    <IconButton label={'Increase '+axis} icon={Plus} disabled={value>=limit} onClick={()=>set(value+1)}/>
  </div>;
}

function Inspect(props){
  return <>
    <AlignmentSection {...props}/>
    <SilhouettesSection {...props}/>
    <OccupancySection {...props}/>
  </>;
}

export function AlignmentSection({active,source,update,show,heading,exampleImage=true}){
  const view=views[active];
  return (
    <section className="alignment">
      <div className="heading">{heading??<h2><SlidersHorizontal/>Alignment</h2>}
        <IconButton label="Reset offsets" icon={RotateCcw} disabled={!source.x&&!source.y}
          onClick={()=>update({x:0,y:0})}/></div>
      <div className="spread"><span>{view.label} offset</span><small>PX</small></div>
      <div className="offsets">
        <Stepper axis="X" value={source.x} limit={view.width} set={x=>update({x})}/>
        <Stepper axis="Y" value={source.y} limit={view.height} set={y=>update({y})}/>
      </div>
      <div className="maskactions">
        <button className="secondary" onClick={()=>show('mask')}><Pencil/>Edit mask</button>
        {exampleImage&&<button className="secondary" title={'Download original '+view.label.toLowerCase()+' example PNG'}
          aria-label={'Download '+view.label+' example PNG'} onClick={()=>save('kestrel-'+view.label.toLowerCase()+'.png',references[active])}><FileImage/></button>}
      </div>
      {source.filename&&<div className="filename" title={source.filename}>{source.filename}</div>}
    </section>
  );
}

export function SilhouettesSection({report,source,show,blocked,title='Silhouettes'}){
  const issue=report.missing+report.excess>0;
  return (
    <section className="scores">
      <div className="heading"><h2><ScanLine/>{title}</h2>
        <IconButton icon={Info} label="How scores work" onClick={()=>show('help')}/></div>
      <div className={'summary'+(issue?' warn':'')}>
        <div className="spread"><span>Mask IoU</span><strong>{pct(report.iou)}</strong></div>
        <div className="meter"><i style={{width:report.iou*100+'%'}}/></div>
      </div>
      <table aria-label="Silhouette scores">
        <thead><tr><th>View</th><th>IoU</th><th>Missing</th><th>Extra</th></tr></thead>
        <tbody>{report.masks.map((m,i)=><tr key={i} className={m.enabled?'':'excluded'}>
          <td>{views[i].label}</td><td>{pct(m.iou)}</td><td className={m.missing?'lost':''}>{m.missing}</td>
          <td className={m.excess?'added':''}>{m.excess}</td>
        </tr>)}</tbody>
      </table>
      {blocked?<div className="warning" role="alert">No shared voxels. Showing the previous model. Adjust the offsets or exclude the conflicting view.</div>
        :issue?<div className="warning" role="status">{report.clipped>0?report.clipped+' pixels outside the grid. ':''}
          {source.shifted && source.enabled && source.y!==3?'Align the shifted side by setting Y to +3.':'Pink shows missing pixels. Cyan shows extra pixels.'}</div>
        :<div className="good"><Check/>All active masks match</div>}
    </section>
  );
}

export function OccupancySection({report,title='3D occupancy'}){
  return (
    <section className="volume">
      <h2><Box/>{title}</h2>
      {report.volume?<><div className="summary">
        <div className="spread"><span>Volume IoU</span><strong>{pct(report.volume.iou)}</strong></div>
        <div className="meter"><i style={{width:report.volume.iou*100+'%'}}/></div>
      </div>
      <div className="counts"><span>Missing <b>{fmt(report.volume.missing)}</b></span>
        <span>Extra <b>{fmt(report.volume.excess)}</b></span></div>
      <p>Compared with the {fmt(report.volume.hit+report.volume.missing)} voxels in the original model.</p></>:
        <p>The original volume is unknown for imported images.</p>}
    </section>
  );
}

function Scene({cells,edit,tool,selectTool,slot,choose,expanded,toggleFull,blocked}) {
  const surface=useRef(), renderer=useRef(), current=useRef(edit), label=useRef();
  const [grid,setGrid]=useState(true);
  current.current=edit;
  useEffect(()=>{
    const instance=createViewport(surface.current,(xyz,s)=>current.current(xyz,s),xyz=>{
      if (label.current) label.current.textContent=xyz?'X '+xyz[0]+'   Y '+xyz[1]+'   Z '+xyz[2]:'';
    });
    renderer.current=instance;
    return ()=>instance.destroy();
  },[]);
  useEffect(()=>renderer.current.setCells(cells,palette),[cells]);
  useEffect(()=>renderer.current.setTool(blocked?'orbit':tool,slot),[tool,slot,blocked]);
  useEffect(()=>renderer.current.setGrid(grid),[grid]);
  return <section className="scene" aria-label="Voxel editor">
    <canvas className="space" ref={surface} aria-label="Kestrel voxel model" tabIndex="0"/>
    <div className="rail">
      <div className="dock tools" aria-label="Voxel tools">
        {tools.map(([t,Icon,name,num])=><button key={t} aria-label={name} title={name+' ('+num+')'}
            aria-pressed={tool===t} disabled={blocked && t!=='orbit'} onClick={()=>selectTool(t)}><Icon/><span>{name}</span></button>)}
      </div>
    </div>
    <div className="dock camera">
      <IconButton icon={expanded?Minimize2:Maximize2} active={expanded} label={expanded?'Restore panels':'Expand viewport'} onClick={toggleFull}/>
      <IconButton icon={Grid3X3} active={grid} label="Toggle grid" aria-pressed={grid} onClick={()=>setGrid(!grid)}/>
      <IconButton icon={Focus} label="Reset camera" onClick={()=>renderer.current.reset()}/>
      <i/>
      <IconButton icon={Plus} label="Zoom in" onClick={()=>renderer.current.zoom(1)}/>
      <IconButton icon={Minus} label="Zoom out" onClick={()=>renderer.current.zoom(-1)}/>
    </div>
    {blocked&&<div className="stale"><TriangleAlert/>No intersection · Previous model</div>}
    <div className="position" ref={label}/>
    <div className="colourbar">
      <div className="dock"><Palette slot={slot} choose={choose}/></div>
      <div className="hint"><Mouse/>{blocked?'Drag to orbit':toolHelp[tool]}<span>·</span>Scroll to zoom</div>
    </div>
  </section>;
}

export function ReferenceList({doc,active,report,pick,update,loadExample,busy}){
  const enabled=doc.refs.filter(r=>r.enabled).length;
  const shifted=doc.refs.some(r=>r.shifted);
  return <>
      <div className="previews">
        {doc.refs.map((ref,i)=>{
          const view=views[i], measure=report.masks[i];
          const on=active===i;
          return <div className={'preview checker'+(on?' selected':'')+(ref.enabled?'':' muted')} key={i}>
            <button className="previewbutton" aria-label={'Select '+view.label} aria-pressed={on} onClick={()=>pick(i)}>
              <span className="name">{view.label}</span>
              <div className="raster"><Bitmap view={view} slots={measure.target} colours={doc.palette}
                source={ref} marked={!ref.rgba&&ref.enabled?measure.projected:null}/></div>
              <span className="dimensions">{view.width} × {view.height}</span>
            </button>
            <IconButton icon={ref.enabled?Eye:EyeOff} label={(ref.enabled?'Exclude ':'Include ')+view.label}
              disabled={!!(loadExample||doc.example) && ref.enabled && enabled<=2} onClick={()=>{pick(i);update({enabled:!ref.enabled},i);}}/>
          </div>;
        })}
      </div>
      {loadExample&&<><button className="secondary example" disabled={busy} onClick={()=>loadExample(!shifted)}>
        {shifted?<RotateCcw/>:<FlaskConical/>}{shifted?'Restore clean example':'Try shifted side'}</button>
      {!shifted && (doc.refs.some(r=>r.custom||r.modified||r.x||r.y||!r.enabled)||doc.edits.size>0) &&
        <button className="reset" onClick={()=>loadExample(false)}>Reset example</button>}</>}
  </>;
}

const originalColours={palette:[...palette],names:[...names]};
let activePalette,activeNames;
function activate(doc){
  configureGrid(doc.size,!!doc.example);
  palette.splice(0,palette.length,...doc.palette);
  names.splice(0,names.length,...doc.names);
  activePalette=doc.palette;activeNames=doc.names;
}
async function kestrel(pristine,solve,shift=false){
  const model=await rebuild(null,example(pristine,shift),solve,false,exampleSize);
  return {...model,...originalColours,size:[...exampleSize],name:shift?'Reference Alignment':'Kestrel',
    label:shift?'Open alignment tutorial':'Open Kestrel',example:shift?'shifted':'kestrel'};
}

function Studio({initial,pristine,solve,Workspace}) {
  const [stack,dispatch]=useReducer(history,{past:[],present:initial,future:[]});
  const doc=stack.present;
  const [documentId,advance]=useReducer(n=>n+1,0);
  function replaceDocument(next){
    activate(next);
    dispatch({type:'replaceDocument',doc:next});
    advance();
    pick(next.example==='shifted'?1:0);
    setSlot(8);
    setError('');
  }
  function clearScene(){
    dispatch(d=>({...d,example:null,refs:[],base:[],edits:new Map(),blocked:false,label:'Clear scene'}));
    pick(0);
    setError('');
  }
  const makeExample=shift=>kestrel(pristine,solve,shift);
  const [active,pick]=useState(0), [selection,setSlot]=useState(8), [tool,selectTool]=useState('orbit');
  const slot=Math.min(selection,doc.palette.length-1);
  const [expanded,expand]=useState(false), [modal,show]=useState(null), [error,setError]=useState('');
  const [busy,setBusy]=useState(false), busyRef=useRef(false);
  // Import and batched Undo/Redo can cross grid sizes. Resolve the final
  // document's strides before reading any sparse edits or projections.
  if(Workspace&&(activePalette!==doc.palette||activeNames!==doc.names||
    doc.size.some((n,i)=>n!==size[i])))activate(doc);
  const cells=useMemo(()=>materialize(doc),[doc]);
  const truthCells=useMemo(()=>!Workspace||doc.example?readTruth():null,[doc.example]);
  const report=useMemo(()=>measurements(cells,doc.refs,truthCells),[cells,doc.refs,truthCells]);
  const source=doc.refs[active];
  const [maskIndex,setMaskIndex]=useState(0);
  const openMask=(index=active)=>{setMaskIndex(index);show('mask');};
  const dismiss=()=>show(null);
  function historyStep(dir){if(!busyRef.current){dispatch(dir);setError('');}}
  function importReference(index,ref,grown){
    if(grown)dispatch(grown);
    else update(ref,index);
    pick(index);dismiss();
  }
  async function build(refs,reset=false,label) {
    if(busyRef.current) return;
    busyRef.current=true;setBusy(true);setError('');
    try {
      const next=await rebuild(doc,refs,solve,reset);
      dispatch({...doc,...next,label:label || (refs.some(r=>r.shifted)?'Load shifted example':'Restore example')});
    }
    catch(err){setError(err.message);}
    finally {busyRef.current=false;setBusy(false);}
  }
  function update(changes,index=active){
    const action=changes.custom?'Import':changes.slots?'Edit mask for':
      'enabled' in changes?(changes.enabled?'Include':'Exclude'):'Align';
    const label=action+' '+views[index].label;
    const refs=doc.refs.length?doc.refs:views.map(({width,height})=>({
      width,height,x:0,y:0,enabled:false,slots:slotBuffer(width*height,doc.palette)
    }));
    const next=refs.map((r,i)=>i===index?{...r,...changes}:r);
    // A reference added to a hand-built model is a guide, never an implicit
    // request to reconstruct or replace the author's voxels.
    if(Workspace&&!doc.example)dispatch({...doc,refs:next,label});
    else return build(next,false,label);
  }
  function loadExample(shift) {
    pick(shift?1:0);selectTool('orbit');build(example(pristine,shift),true);
  }
  function choose(s){setSlot(s);if(tool!=='add'&&!doc.blocked) selectTool('paint');}
  function edit(xyz,s,mode,points=[xyz]){
    if(!busyRef.current)dispatch(d=>{
      // One brush application produces a single history entry.
      const next=editCells(d,points,s);
      const label=tools.find(t=>t[0]===mode)?.[2]??(mode[0].toUpperCase()+mode.slice(1));
      const count=points.length===1?'voxel':points.length+' voxels';
      return next===d?d:{...next,label:label+' '+count+' · '+xyz.join(', ')};
    });
  }
  function transform(changes,label){
    if(busyRef.current)return;
    const next=editPatch(doc,changes);
    if(next===doc)return;
    const changed={...next,label};
    dispatch(changed);
    return changed;
  }
  function applyPalette(next){
    if(!busyRef.current&&next!==doc)dispatch(next);
  }
  function exportModel(name=doc.name||'Kestrel',encodeRGBA){
    const masks=report.masks.map(({projected,target,...metrics},i)=>({view:views[i].view,...metrics}));
    const refs=doc.refs.map((r,i)=>({...r,view:views[i].view,slots:Array.from(r.slots),
      rgba:r.rgba?encodeRGBA(r.rgba):undefined}));
    save(name+'.json',JSON.stringify({version:1,name,size,palette,names,refs,cells,
      example:Workspace?doc.example:undefined,
      edits:[...doc.edits.values()],metrics:{masks,volume:report.volume}},null,0)+'\n');
  }
  useEffect(()=>{
    if (Workspace) return;
    function keyboard(e) {
      if (modal || e.target.closest('input,select,textarea')) return;
      if (e.key==='Escape') {expand(false);selectTool('orbit');return;}
      if (e.metaKey || e.ctrlKey) {
        if (['z','y'].includes(e.key.toLowerCase())) {
          e.preventDefault();historyStep(e.shiftKey||e.key.toLowerCase()==='y'?'redo':'undo');
        }
        return;
      }
      if(!doc.blocked && /^[1-4]$/.test(e.key)) selectTool(tools[+e.key-1][0]);
      if(e.key==='?') show('help');
    }
    window.addEventListener('keydown',keyboard);
    return ()=>window.removeEventListener('keydown',keyboard);
  },[modal,doc.blocked]);
  return <>
    {Workspace ? <Workspace {...{stack,doc,cells,report,busy,active,pick,update,documentId,replaceDocument,clearScene,makeExample,slot,setSlot,
      edit,transform,historyStep,importReference,applyPalette,exportModel,modal,show,openMask}}/> : <main className={expanded?'full':''} aria-busy={busy}>
    <header className="topbar">
      <div className="brand"><Logo/>SpriteJank</div>
      <div className="crumb"><Box/>Kestrel <ChevronRight/><span>Reconstruction</span></div>
      <nav>
        <IconButton icon={Undo2} label="Undo" disabled={!stack.past.length||busy} onClick={()=>historyStep('undo')}/>
        <IconButton icon={Redo2} label="Redo" disabled={!stack.future.length||busy} onClick={()=>historyStep('redo')}/>
        <span className="sep"/>
        <IconButton icon={CircleHelp} label="Help" onClick={()=>show('help')}/>
        <button className="primary" onClick={()=>exportModel()} disabled={doc.blocked||busy} title="Export JSON snapshot"><Download/>Export<span> JSON</span></button>
      </nav>
    </header>
    <aside className="refs">
      <div className="heading"><h2><Layers/>References</h2>
        <IconButton icon={Upload} label="Import PNG" onClick={()=>show('import')}/></div>
      <ReferenceList {...{doc,active,report,pick,update,loadExample,busy}}/>
    </aside>
    <Scene cells={cells} edit={(xyz,s)=>edit(xyz,s,tool)}
      tool={doc.blocked?'orbit':tool} selectTool={selectTool} slot={slot} choose={choose} expanded={expanded}
      toggleFull={()=>expand(!expanded)} blocked={doc.blocked}/>
    <aside className="inspector">
      <Inspect report={report} source={source} active={active} update={update} show={name=>name==='mask'?openMask():show(name)} blocked={doc.blocked}/>
    </aside>
    <footer className="status">
      <span className={doc.blocked?'problem':''}><i/>{busy?'Rebuilding…':doc.blocked?'Check alignment':'WASM ready'}</span>
      <span>{size.join(' × ')}</span><span data-testid="count">{fmt(cells.length)} voxels</span>
      <span className="edits">{doc.edits.size} edited</span>
      <button onClick={()=>save('NOTICES.txt',notices,'text/plain')}>Notices</button>
    </footer>
    </main>}
    {error&&<div role="alert" className="toast">{error}<IconButton icon={X} label="Dismiss" onClick={()=>setError('')}/></div>}
    {modal==='help'&&<Help dismiss={dismiss} workspace={!!Workspace}/>}
    {!Workspace&&modal==='import'&&<Importer initial={active} dismiss={dismiss} apply={importReference}/>}
    {modal==='mask'&&<MaskEditor source={doc.refs[maskIndex]} view={views[maskIndex]} slot={slot} dismiss={dismiss}
      apply={pixels=>{dismiss();update({...pixels,modified:true,enabled:true},maskIndex);}}/>}
  </>;
}

export {Logo, IconButton, Dialog, Palette, Inspect, tools, toolHelp, save};

export function launch(Workspace,starter){
  const root=createRoot(document.getElementById('root'));
  root.render(<div className="loading"><Logo/>{Workspace?'Opening workspace…':'Reconstructing Kestrel…'}</div>);
  async function start(){
    const engine=startEngine();
    const [pristine]=await Promise.all([decodeExamples(),engine.ready]);
    const initial=starter?.()||await kestrel(pristine,engine.solve);
    if(Workspace)activate(initial);
    root.render(<Studio initial={initial} pristine={pristine} solve={engine.solve} Workspace={Workspace}/>);
  }
  start().catch(err=>root.render(<div className="loading" role="alert">Could not start SpriteJank. {err.message}</div>));
}
