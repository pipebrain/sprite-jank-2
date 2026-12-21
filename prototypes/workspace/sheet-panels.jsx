import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Trash2,FileImage,Scissors,ChevronLeft,ChevronRight,Download,Box,
  Eye,EyeOff,Archive,Upload,Plus,FileJson,Image,TriangleAlert} from 'lucide-react';
import {IconButton,Dialog,save} from './studio.jsx';
import {views,quantize} from './model.js';
import {GridOptions} from './reference-import.jsx';
import {writePLAYPAL} from './project-palette.js';
import {cropFrame,frameSize,encodeRecipe,framePNG,frameFilename,exportFrames} from './sheet-io.js';
import {clamp,resizeFrame} from './use-sheets.js';
import './sheets.css';

function NumberField({label,title=label,value,onChange,min=0,max=8192}){
  const [draft,set]=useState(String(value));
  useLayoutEffect(()=>set(String(value)),[value]);
  function commit(e){
    const valueNow=e.currentTarget.valueAsNumber;
    const next=Number.isFinite(valueNow)?clamp(Math.round(valueNow),min,max):value;
    set(String(next));
    if(next!==value)onChange(next);
  }
  return <label>{label}<input aria-label={title} type="number" min={min} max={max} value={draft}
    onChange={e=>set(e.target.value)} onBlur={commit}
    onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
      if(e.key==='Escape'){e.currentTarget.value=value;set(String(value));e.currentTarget.blur();}
    }}/></label>;
}

export function Sources({session:{sheets:p,compact,go}}){
  const total=p.rows.reduce((sum,r)=>sum+(r.plan?.frames.length||0),0);
  const blocked=p.rows.some(r=>r.request||r.error||!r.plan);
  return <div className="sp sp-sources">
    <div className="sp-line">
      <button className="secondary sp-add" onClick={()=>p.picker.current.click()}><Plus/>Add sheets</button>
      <button className="secondary sp-add" onClick={()=>p.openGames()}><Archive/>Game sprites</button>
    </div>
    {p.rows.length?<div className="sp-files">
      {p.rows.map(r=>{
        const changed=r.plan&&r.plan!==r.saved&&(r.past.length||r.saved);
        return <div key={r.id} className={p.current===r?'chosen':''}>
          <button title={[r.name,r.error,...(r.warnings||[])].filter(Boolean).join('\n')}
            aria-pressed={p.current===r} onClick={()=>{p.activate(r.id);if(compact)go('sheet');}}>
            {r.error||r.warnings?.length?<TriangleAlert/>:<FileImage/>}
            <span><b>{r.name}{changed?' *':''}</b><small>{r.request?'Processing…':r.error?'Check sheet':
              r.width+' × '+r.height+' · '+r.plan.frames.length+' frames'}</small></span>
          </button>
          <IconButton icon={Trash2} label={'Remove '+r.name} onClick={()=>{
            if(!changed||confirm('Remove '+r.name+' and discard unsaved sheet changes?'))p.remove(r.id);
          }}/>
        </div>;
      })}
    </div>:<p>Add PNGs or drop them onto Sheet Preview. Each sheet keeps its own crops and scale.</p>}
    <small>{p.rows.length?p.rows.length+(p.rows.length===1?' sheet':' sheets')+' · '+total+(total===1?' frame':' frames'):'PNG · 32 MiB per file'}</small>
    {p.batch?<button className="secondary" onClick={p.cancelBatch}>Cancel ZIP · {p.batch.current} / {p.batch.total}</button>:
      p.rows.length>1&&<button className="secondary" disabled={blocked} onClick={p.exportAll}
        title={blocked?'Wait for processing and resolve any errors':'One ZIP with a folder per source'}><Archive/>Export all sheets</button>}
  </div>;
}

export function SliceSettings({session:{sheets:p}}){
  const {current,sheet,processing}=p;
  if(!sheet)return <div className="sp"><p>{current?.error||'Open a sheet to adjust slicing.'}</p></div>;
  if(sheet.origin)return <NativeCuts p={p}/>;
  return <Options key={current.id} {...{sheet,processing,p}}/>;
}
function NativeCuts({p}){
  const {sheet,frame}=p;
  const o=sheet.origin,a=frame?.source,doom=o.kind==='doom',duke=o.kind==='duke';
  const animation=o.animation??a?.animation;
  const data=doom?[
    [a?.format==='png'?'PNG':'Patch',a?.lump],['Rotation',a&&String(a.rotation)+' · '+a.direction],['Offset',a&&a.leftOffset+', '+a.topOffset],
    ['Mirrored',a&&(a.mirrored?'Yes':'No')]
  ]:duke?[
    ['Tile',a?.tile],['Source',a?.art],['Offset',a&&a.xOffset+', '+a.yOffset],
    ['Direction',a?.direction],['Mirrored',a&&(a.mirrored?'Yes':'No')],
    ['Animation',animation?.type!=='none'?animation?.type:null]
  ]:[
    ['Clip',o.clip],['Time',o.durationMs!=null?o.durationMs+' ms':null],['Playback',o.type],
    ['Step',a&&(a.frame+1)+' / '+o.frameCount],['Map → screen',a?.screenDirection&&a.mapDirection+' → '+a.screenDirection],
    ['Slot',a&&!a.screenDirection?String(a.direction):null],['Offset',a&&a.offsetX+', '+a.offsetY],
    ['Sheet',o.parts>1?o.part+' / '+o.parts:null]
  ];
  function palette(){
    const entries=['#00000000',...o.palette];
    const bytes=writePLAYPAL({palette:entries,names:entries.map((_,i)=>i?'Index '+(i-1):'Empty')});
    save(duke?'DUKE3D.pal':'PLAYPAL.lmp',bytes,'application/octet-stream');
  }
  return <div className="sp sp-native">
    <strong>{(doom?o.wadType:duke?'Duke3D':'FLARE')+' · '+o.label}</strong>
    <small>{doom||duke?o.filename:o.image}</small>
    {a?<dl>{data.filter(([,v])=>v!=null).map(([key,value])=>
      <React.Fragment key={key}><dt>{key}</dt><dd>{value}</dd></React.Fragment>)}</dl>:<p>No native frame selected.</p>}
    {(doom||duke)&&<>
      <div className="swatch-strip" style={{background:'linear-gradient(to right,'+o.palette.join(',')+')'}}/>
      <button className="secondary" onClick={palette}><Download/>{duke?'Save RGB palette':'Save PLAYPAL'}</button>
    </>}
    {a?.mirrored&&<p className="sp-alert">This rotation reflects a source {duke?'tile':'patch'}. Its editable pivot follows the reflected pixels.</p>}
    {a?.reused&&<p className="sp-alert">This slot reuses a source rectangle.</p>}
    {o.kind==='flare'&&(o.alphaMod!==255||o.colorMod.some(v=>v!==255))&&<p>Applied the animation’s colour and alpha settings.</p>}
    <button className="secondary" onClick={()=>p.change({frames:sheet.nativeFrames},0)}>Restore native frames</button>
    <p>Use the game’s frame boundaries, or adjust them in Sheet Preview. Undo restores edited cuts.</p>
    {p.current.warnings?.map((warning,i)=><p key={i} className="sp-alert">{warning}</p>)}
  </div>;
}
function Options({sheet,processing,p}){
  const [draft,set]=useState(sheet.settings);
  useLayoutEffect(()=>set(sheet.settings),[sheet.settings]);
  const change=(key,value)=>set(prev=>({...prev,[key]:value}));
  const input=(key,label,min=0,max=8192)=><NumberField label={label} value={draft[key]}
    onChange={v=>change(key,v)} {...{min,max}}/>;
  const grid=draft.mode==='grid';
  const invalid=grid&&(draft.columns*draft.rows>256||
    draft.columns+(draft.columns-1)*draft.gap+2*draft.margin>sheet.width||
    draft.rows+(draft.rows-1)*draft.gap+2*draft.margin>sheet.height);
  return <div className="sp">
    <label>Slice mode<select aria-label="Slice mode" value={draft.mode} onChange={e=>change('mode',e.target.value)}>
      <option value="auto">Auto detect</option>
      <option value="grid">Uniform grid</option>
      <option value="strip">Horizontal strip</option>
    </select></label>
    {draft.mode!=='auto'&&<div className="sp-grid">
      {input('columns',grid?'Columns':'Expected frames',1,256)}{grid&&input('rows','Rows',1,256)}
      {grid&&input('gap','Gap')}{grid&&input('margin','Margin')}
    </div>}
    <label>Background<select aria-label="Background" value={draft.background} onChange={e=>change('background',e.target.value)}>
      <option value="auto">Auto detect</option><option value="alpha">Transparency</option>
      <option value="corner">Sample edges</option><option value="key">Colour key</option>
      <option value="none">Keep original</option>
    </select></label>
    {draft.background==='key'&&<label>Key colour<input type="color" value={draft.key||'#ffffff'} onChange={e=>change('key',e.target.value)}/></label>}
    <div className="sp-grid">
      {draft.background!=='none'&&input('alpha','Alpha cutoff',0,255)}
      {!['none','alpha'].includes(draft.background)&&input('tolerance','Tolerance',0,255)}
    </div>
    <button className="primary" disabled={processing||invalid} onClick={()=>p.analyse(draft)}><Scissors/>Slice sheet</button>
    {invalid?<p role="alert">Fit up to 256 cells inside the sheet.</p>:
      <p>Re-slicing replaces the frames. Undo restores your edits.</p>}
    {p.current.warnings?.map((warning,i)=><p className="sp-alert" key={i}>{warning}</p>)}
  </div>;
}

// Render a bounded preview even when a crop spans the entire sheet. Apply
// the same overlap ownership rule as the full-resolution PNG writer.
export function Thumb({sheet,frame,large=false}){
  const ref=useRef();
  const {x,y,width:w,height:h,owner}=frame;
  useLayoutEffect(()=>{
    const canvas=ref.current,ctx=canvas.getContext('2d');
    const ratio=Math.min(1,(large?440:144)/w,(large?240:144)/h);
    const width=canvas.width=Math.max(1,Math.round(w*ratio)),height=canvas.height=Math.max(1,Math.round(h*ratio));
    const image=ctx.createImageData(width,height);
    const src=new Uint32Array(sheet.rgba.buffer,sheet.rgba.byteOffset,sheet.rgba.length/4),out=new Uint32Array(image.data.buffer);
    for(let row=0;row<height;row++)for(let col=0;col<width;col++){
      const i=(y+Math.floor((row+.5)*h/height))*sheet.width+x+Math.floor((col+.5)*w/width);
      if(!owner||!sheet.owners?.[i]||sheet.owners[i]===owner)out[row*width+col]=src[i];
    }
    ctx.putImageData(image,0,0);
  },[sheet.rgba,sheet.owners,sheet.width,x,y,w,h,owner,large]);
  return <canvas ref={ref} aria-label={'Preview '+frame.name}/>;
}

export function FrameList({session:{sheets:p}}){
  const {sheet,selected,frame}=p;
  const active=useRef();
  const [filter,choose]=useState('');
  const key=sheet?.origin?filter:'';
  const bySlot=!frame?.angle&&frame?.source?.direction!=null;
  const group=f=>key==='angle'&&bySlot?f.source?.direction:f[key];
  useEffect(()=>{active.current?.scrollIntoView({block:'nearest',inline:'nearest'});},[selected,sheet?.rgba,key]);
  if(p.processing)return <div className="sp"><p>Processing frames…</p></div>;
  if(!sheet?.frames.length)return <div className="sp"><p>Detected frames appear here. You can also draw a crop in Sheet Preview.</p></div>;
  function move(index){
    const frames=[...sheet.frames];
    frames.splice(selected,1);
    frames.splice(index,0,frame);
    p.change({frames},index);
  }
  return <div className="sp sp-film">
    <div className="sp-line">
      <small>{sheet.frames.filter(f=>f.enabled).length} of {sheet.frames.length} included</small>
      {sheet.origin&&<select className="sp-filter" aria-label="Filter frames" value={key} onChange={e=>choose(e.target.value)}>
        <option value="">All frames</option><option value="pose">Same pose</option><option value="angle">{bySlot?'Same slot':'Same angle'}</option>
      </select>}
      <IconButton icon={ChevronLeft} label="Move frame earlier" disabled={!!key||!selected} onClick={()=>move(selected-1)}/>
      <IconButton icon={ChevronRight} label="Move frame later" disabled={!!key||selected===sheet.frames.length-1} onClick={()=>move(selected+1)}/>
      <IconButton icon={frame.enabled?EyeOff:Eye} label={frame.enabled?'Exclude from ZIP':'Include in ZIP'} onClick={()=>p.editFrame({enabled:!frame.enabled})}/>
    </div>
    <div className="sp-reel">
      {sheet.frames.map((item,i)=>key&&group(item)!==group(frame)?null:<button className="sp-checker" key={i} ref={i===selected?active:null}
        aria-label={'Select frame '+(i+1)} aria-pressed={i===selected} data-included={item.enabled}
        title={item.name+' · '+item.width+' × '+item.height} onClick={()=>p.select(i)}>
        <Thumb sheet={sheet} frame={item}/><b>{i+1}</b><span>{sheet.origin?.kind==='flare'&&item.source?
          [item.pose,item.angle].filter(Boolean).join(' · '):item.name||'Untitled'}</span>
        {item.source?.mirrored?<em>Mirror</em>:item.source?.reused?<em>Reuse</em>:null}
      </button>)}
    </div>
  </div>;
}

function FrameText({label,value,commit}){
  const [draft,set]=useState(value);
  useLayoutEffect(()=>set(value),[value]);
  return <label>{label}<input type="text" maxLength="128" value={draft}
    onChange={e=>set(e.target.value)}
    onBlur={e=>{if(e.target.value!==value)commit(e.target.value);}}
    onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}
      if(e.key==='Escape'){e.currentTarget.value=value;set(value);e.currentTarget.blur();}
    }}/></label>;
}

export function FrameDetails({session:{sheets:p}}){
  const {sheet,selected,frame:f,editFrame}=p;
  if(p.processing)return <div className="sp"><p>Updating frame properties…</p></div>;
  if(!f)return <div className="sp"><p>Select a frame to edit its crop, label and pivot.</p></div>;
  const text=(key,label)=><FrameText label={label} value={f[key]} commit={value=>editFrame({[key]:value})}/>;
  const crop=(key,label,min,max)=><NumberField {...{label,min,max}} title={'Crop '+key.replace(/^x$|^y$/,v=>v.toUpperCase())}
    value={f[key]} onChange={v=>editFrame(resizeFrame(f,{...f,[key]:v}))}/>;
  const pivot=(key,label)=><NumberField {...{label}} min={-8192} value={f[key]} onChange={v=>editFrame({[key]:v})}/>;
  function remove(){
    const frames=sheet.frames.filter((_,i)=>i!==selected);
    p.change({frames},Math.max(0,Math.min(selected,frames.length-1)));
  }
  return <div className="sp sp-detail" key={selected}>
    <div className="sp-detail-preview sp-checker">
      <Thumb sheet={sheet} frame={f} large/><small>{selected+1} / {sheet.frames.length}</small>
    </div>
    {text('name','Frame name')}
    <div className="sp-grid">
      {text('pose','Pose')}{text('angle','Angle')}
      {crop('x','X',0,sheet.width-f.width)}{crop('y','Y',0,sheet.height-f.height)}
      {crop('width','Width',1,sheet.width-f.x)}{crop('height','Height',1,sheet.height-f.y)}
      {pivot('pivotX','Pivot X')}{pivot('pivotY','Pivot Y')}
    </div>
    <div className="sp-line">
      <button className="secondary" onClick={()=>editFrame({pivotX:Math.floor(f.width/2),pivotY:f.height})}>Bottom centre</button>
      <IconButton label="Delete frame" icon={Trash2} onClick={remove}/>
    </div>
    <label className="sp-check"><input type="checkbox" checked={f.enabled} onChange={e=>editFrame({enabled:e.target.checked})}/>Include in ZIP</label>
  </div>;
}

export function SheetGuide({session,index,image,dismiss}){
  function importReference(...args){
    session.importReference(...args);
    dismiss();
    session.sheets.notify(views[index].label+' guide added. Open a 3D viewport to inspect it.');
  }
  return <Dialog title="Import reference" dismiss={dismiss}>
    <GridOptions session={{...session,show:dismiss,importReference}} {...{index,image}}/>
  </Dialog>;
}

export function SheetOutput({session:s}){
  const {sheets:p}=s,{sheet,frame,notify}=p;
  const [index,choose]=useState(0);
  const [exporting,wait]=useState(false);
  const recipe=useRef();
  if(p.processing)return <div className="sp"><p>Preparing output…</p></div>;
  if(!sheet)return <div className="sp"><p>Save a recipe to keep frame edits with the original sheet. Export a ZIP for the cropped PNGs and manifest.</p></div>;
  const {width,height}=frame?frameSize(sheet,frame):{};
  const base=frameFilename(sheet).slice(0,-4);
  const valid=frame&&width<=512&&height<=512;
  function guide(){
    try{
      const {width,height,rgba}=cropFrame(sheet,frame),view=views[index];
      const image={width,height,rgba,filename:frameFilename(frame),custom:true,modified:false,shifted:false,
        x:0,y:0,enabled:true,slots:quantize(rgba,s.doc.palette)};
      if(width>view.width||height>view.height)return s.dialog({sheetGuide:{index,image}});
      if((s.doc.example||s.doc.refs[index]?.enabled)&&!confirm('Replace the '+view.label+' reference in '+s.projectName+'?'+
        (s.doc.example?' This will rebuild the example.':'')))return;
      s.importReference(index,image);
      if(!s.doc.example)notify(view.label+' guide added. Open a 3D viewport to inspect it.');
    }catch(err){notify(err.message);}
  }
  async function download(type){
    wait(true);
    try{
      if(type==='png')save(frameFilename(frame),await framePNG(sheet,frame),'image/png');
      if(type==='zip')save(base+'-frames.zip',await exportFrames(sheet),'application/zip');
      if(type==='recipe'){save(base+'.slices.json',encodeRecipe(sheet));p.saved();}
    }catch(err){notify(err.message);}
    finally{wait(false);}
  }
  return <div className="sp sp-output">
    <button className="primary" disabled={!frame||s.busy} onClick={()=>s.run('sheet.reconstruct')}><Box/>Reconstruct voxels</button>
    <div className="sp-grid">
      <NumberField label="Scale (%)" title="Output scale" min={1} max={400} value={sheet.scale} onChange={scale=>p.change({scale})}/>
      <button className="secondary" title="Fit all frames inside 128 × 128 at a common scale"
        disabled={!frame} onClick={()=>p.change({scale:Math.max(1,Math.floor(12800/Math.max(128,...sheet.frames.map(f=>Math.max(f.width,f.height)))))})}>Fit 128</button>
    </div>
    <div className="sp-line">
      <small>{frame?width+' × '+height+' px':'No frame'}</small>
      <button className="secondary" disabled={exporting||!frame} onClick={()=>download('png')}><Download/>Export PNG</button>
    </div>
    <button className="secondary" disabled={exporting||!sheet.frames.some(f=>f.enabled)} onClick={()=>download('zip')}><Archive/>Export ZIP</button>
    <div className="sp-grid">
      <button className="secondary" onClick={()=>download('recipe')}><FileJson/>Save recipe</button>
      <button className="secondary" onClick={()=>recipe.current.click()}><Upload/>Load recipe</button>
      <input type="file" ref={recipe} hidden accept=".json" aria-label="Load recipe" onChange={e=>{p.restore(e.target.files[0]);e.target.value='';}}/>
    </div>
    <div className="sp-grid">
      <select aria-label="Guide view" value={index} onChange={e=>choose(+e.target.value)}>
        {views.map((v,i)=><option key={v.view} value={i}>{v.label}</option>)}
      </select>
      <button className="secondary" disabled={!valid||s.busy} onClick={guide}><Image/>Use as guide</button>
    </div>
    {frame&&!valid?<p>Reduce to 512 × 512 or smaller to use as a guide.</p>:sheet.origin?
      <p>To load a recipe, import this {sheet.origin.kind==='doom'?'sprite family':sheet.origin.kind==='duke'?'Duke3D sheet':'clip'} again first.</p>:
      <p>Recipes use the original PNG. File → Save keeps only the voxel project.</p>}
  </div>;
}
