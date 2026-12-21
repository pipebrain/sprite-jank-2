import React,{useLayoutEffect,useRef,useState} from 'react';
import {Box,Download,FolderOpen,Save,Plus,Trash2,RotateCcw} from 'lucide-react';
import {Dialog,IconButton,save} from './studio.jsx';
import {encodeProject,projectFilename} from './project-file.js';
import {headings} from './registration.js';
import {viewInput,defaultSetup,turntable,encodeSetup,decodeSetup} from './pose-inputs.js';
import {useCandidates} from './use-candidates.js';
import {maxSetupBytes} from './fusion-options.js';
import {FusionControls} from './fusion-controls.jsx';
import {CandidatePreview} from './candidate-preview.jsx';
import './reconstruction.css';

const labels={S:'S · Front',W:'W · Right',N:'N · Back',E:'E · Left'};
const methods={hull:'Visual hull',inflate:'Inflate',fusion:'Fusion'};
const count=n=>n.toLocaleString('en-US');
const percent=v=>(100*v).toFixed(1)+'%';
const getRow=(rows,input)=>rows.find(r=>r.id===input.id);
const getFrame=(rows,input)=>getRow(rows,input).plan.frames[input.index];

function Integer({label,value,onChange,min=-8192,max=8192,commitOnBlur=false}){
  const [text,set]=useState(String(value));
  useLayoutEffect(()=>set(String(value)),[value]);
  return <input type="number" aria-label={label} value={text} min={min} max={max}
    onChange={e=>{
      set(e.target.value);
      const n=e.target.valueAsNumber;
      if(!commitOnBlur&&Number.isInteger(n)&&n>=min&&n<=max&&value!==n)onChange(n);
    }} onBlur={e=>{
      const n=e.target.valueAsNumber;
      if(commitOnBlur&&Number.isInteger(n)&&n>=min&&n<=max&&value!==n)onChange(n);
      else set(String(value));
    }}
    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>;
}

function ImageTile({data}){
  const ref=useRef();
  useLayoutEffect(()=>{
    if(!data)return;
    const {width,height,pixels,diff}=data;
    const rgba=pixels||new Uint8ClampedArray(width*height*4);
    if(diff){
      const colours=[[0,0,0,0],[255,155,78,255],[218,106,165,255],[111,218,201,255]];
      diff.forEach((v,i)=>rgba.set(colours[v],4*i));
    }
    ref.current.getContext('2d').putImageData(new ImageData(rgba,width,height),0,0);
  },[data]);
  return <canvas aria-hidden="true" width={data?.width||1} height={data?.height||1} ref={ref}/>;
}

function InputList({p,setup,change,thumbs,enabled,align,aligning,aligned,undo,busy}){
  const {inputs}=setup;
  const [add,choose]=useState('');
  const [source,setSource]=useState(p.current.id);
  const row=p.rows.find(r=>r.id===source);
  const used=index=>inputs.some(v=>v.id===source&&v.index===index);
  const choices=row.plan.frames.map((f,i)=>({i,name:f.name})).filter(({i})=>!used(i));
  const patch=(key,delta)=>change({inputs:inputs.map(v=>v.key===key?{...v,...delta}:v)});
  const primary=enabled.find(v=>v.key===setup.primary)?.key||enabled[0]?.key;
  function append(){
    const item=viewInput(row,+add);
    // Cross-sheet assignment always requires an explicit user choice.
    change({inputs:[...inputs,{...item,enabled:!!item.angle}]});
    choose('');
  }
  const canAssign=[5,8].includes(inputs.length)&&inputs.every(v=>!getRow(p.rows,v).origin);
  return <section className="rc-inputs">
    <div className="rc-line"><h3>Source views</h3><small>{enabled.length} included</small></div>
    <p>Use one pose at one scale. Shifts move images right and down in source pixels. The radio button anchors alignment and picks the source for inflation and relief.</p>
    {setup.fusion.stack&&<p className="rc-warning">Registration is fixed while slices are marked. In Fusion, clear all slices to change views or grid size.</p>}
    <fieldset disabled={aligning||!!setup.fusion.stack}>
    <div className="fusion-row">
      <button disabled={busy||enabled.length<2} onClick={align}>{aligning?'Aligning…':'Auto align'}</button>
      {aligned&&<small role="status">{aligned.after>aligned.before?percent(aligned.before)+' → '+percent(aligned.after):'No better fit found'}</small>}
      {aligned?.inputs&&<button onClick={undo}>Undo alignment</button>}
    </div>
    {canAssign&&<select aria-label="Assign turntable directions" value="" onChange={e=>change({inputs:turntable(inputs,e.target.value==='right')})}>
      <option value="" disabled>Assign {inputs.length} views in sheet order…</option>
      <option value="right">Front → facing right → back{inputs.length===8?' → left':''}</option>
      <option value="left">Front → facing left → back{inputs.length===8?' → right':''}</option>
    </select>}
    <div className="rc-list">
      <div className="rc-row rc-head"><span/><span/><span/><span>Direction</span><span>Shift X</span><span>Shift Y</span><span/></div>
      {inputs.map((v,i)=>{
        const frame=getFrame(p.rows,v),thumb=thumbs?.[v.key],empty=thumb&&thumb.peak<setup.alpha;
        const hint=empty?'Empty':frame.source?.mirrored?'Mirror':frame.source?.reused?'Reused':'';
        const n=i+1;
        return <div className={'rc-row'+(v.key===primary?' primary-view':'')} key={v.key}>
          <input type="checkbox" aria-label={'Include view '+n} checked={v.enabled&&!empty} disabled={!v.angle||!!empty}
            onChange={()=>patch(v.key,{enabled:!v.enabled})}/>
          <input type="radio" name="inflate-source" checked={primary===v.key} disabled={!v.enabled||empty}
            aria-label={'Inflate from view '+n} onChange={()=>change({primary:v.key})}/>
          <ImageTile data={thumb}/>
          <select aria-label={'View '+n+' direction'} value={v.angle}
            onChange={e=>patch(v.key,{angle:e.target.value,enabled:!!e.target.value})}>
            <option value="">Assign…</option>
            {headings.map(h=><option key={h} value={h}>{labels[h]||h}</option>)}
          </select>
          <Integer label={'View '+n+' X shift'} value={v.shiftX} onChange={shiftX=>patch(v.key,{shiftX})}/>
          <Integer label={'View '+n+' Y shift'} value={v.shiftY} onChange={shiftY=>patch(v.key,{shiftY})}/>
          <IconButton icon={Trash2} label={'Remove view '+n} disabled={inputs.length===1} onClick={()=>{
            const next=inputs.filter(a=>a.key!==v.key);
            change({inputs:next,primary:setup.primary===v.key?next[0].key:setup.primary});
          }}/>
          <small title={frame.name}>{hint&&<em>{hint} · </em>}{frame.name||'Frame '+(v.index+1)} · pivot {frame.pivotX}, {frame.pivotY}</small>
        </div>;
      })}
    </div>
    {inputs.length<10&&<div className="rc-add">
      <select aria-label="Source sheet" value={source} onChange={e=>{setSource(+e.target.value);choose('');}}>
        {p.rows.filter(r=>r.plan&&!r.request&&!r.error).map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
      <select aria-label="Additional frame" value={add} onChange={e=>choose(e.target.value)}>
        <option value="">{choices.length?'Choose frame…':'All listed'}</option>
        {choices.map(({i,name})=><option key={i} value={i}>{i+1} · {name}</option>)}
      </select>
      <IconButton label="Add view" icon={Plus} disabled={add===''||used(+add)} onClick={append}/>
    </div>}
    <div className="rc-numbers">
      {[
        ['limit','Grid limit',8,128],['alpha','Alpha cutoff',1,255],
        ['depth','Inflate depth',1,setup.limit],['elevation','Elevation (°)',0,75]
      ].map(([key,label,min,max])=><label key={key}>{label}<Integer {...{label,min,max}} value={setup[key]} commitOnBlur={key==='limit'}
        onChange={n=>change(key==='limit'?{limit:n,depth:Math.min(n,setup.depth)}:{[key]:n})}/></label>)}
    </div>
    </fieldset>
    {inputs.some(v=>getRow(p.rows,v).origin?.kind==='flare')&&<small>FLARE starts at an estimated 30° elevation.</small>}
  </section>;
}

function Comparison({candidate}){
  if(!candidate)return null;
  const {metrics:m}=candidate;
  return <div className="rc-comparison">
    <div className="rc-line"><h3>Silhouette fit</h3>
      <small><b>{count(m.hit)} match</b> · <em>{count(m.missing)} missing</em> · <i>{count(m.excess)} extra</i></small>
    </div>
    <div className="rc-masks">
      {m.views.map((v,i)=><div key={i} title={v.name+' · '+v.missing+' missing, '+v.excess+' extra ('+v.outside+' outside the crop)'}>
        <ImageTile data={v}/><span>{v.angle} · {Math.round(v.iou*100)}%</span>
      </div>)}
    </div>
    <p>Overlap measures projected silhouettes. Hidden surfaces and interiors are estimates.</p>
  </div>;
}

function project(candidate,title){
  // Leave up to four voxels of room on each side for the first sculpting pass.
  const size=candidate.size.map(n=>Math.min(128,n+8));
  const [x,y,z]=size.map((n,i)=>Math.floor((n-candidate.size[i])/2));
  const packed=candidate.cells,base=new Array(candidate.count);
  for(let i=0,j=0;i<base.length;i++,j+=4)base[i]=[x+packed[j],y+packed[j+1],z+packed[j+2],packed[j+3]+1];
  return {name:title,size,base,palette:candidate.palette,names:candidate.names,edits:new Map(),refs:[],
    blocked:false,example:null,label:'Reconstruct · '+methods[candidate.method]};
}

export function Reconstruction({session:s,dismiss,initial}){
  const p=s.sheets;
  const recipe=useRef();
  const defaults=()=>defaultSetup(p.current,p.selected);
  const [setup,update]=useState(defaults),[wanted,pick]=useState(initial);
  const [problem,report]=useState('');
  const [aligned,note]=useState(null);
  const change=delta=>{report('');if(!delta.fusion&&delta.depth===undefined)note(null);update(old=>({...old,...delta}));};
  const {thumbs,enabled,error,result,busy,aligning,align:requestAlignment}=useCandidates(p.rows,setup,wanted==='fusion');
  function align(){
    report('');
    requestAlignment(({result,error})=>{
      if(error){report(error);return;}
      const {before,after,shifts}=result;
      if(after>before){
        const inputs=setup.inputs.map(v=>({...v,...shifts.find(s=>s.key===v.key)}));
        change({inputs});
        note({before,after,inputs:setup.inputs});
      }else note({before,after,inputs:aligned?.inputs});
    });
  }
  const method=wanted||(enabled.length>1?'hull':'inflate');
  const candidate=result?.[method]?.cells?result[method]:null;
  const warning=error||result?.[method]?.error||(candidate&&!candidate.count?'No voxels remain. Adjust the controls or edit the slices.':null)
    ||(method!=='fusion'&&result?.hull.error);
  const canCreate=!!candidate?.count&&!busy;
  const source=enabled.find(v=>v.key===setup.primary)||enabled[0]||setup.inputs[0];
  const frame=getFrame(p.rows,source);
  const base=frame.pose&&getRow(p.rows,source).origin?.kind==='doom'?frame.pose:frame.name;
  const title=((base||'Sprite')+' · '+methods[method]).slice(0,128).trim();
  function accept(download){
    if(!canCreate)return;
    try{
      const doc=project(candidate,title);
      if(download)save(projectFilename(title),encodeProject(doc));
      else s.newFromReconstruction(doc);
    }catch(e){report(e.message);}
  }
  async function restore(file){
    if(!file)return;
    try{
      if(file.size>maxSetupBytes)throw Error('Choose a setup up to 3 MiB.');
      const {method,...restored}=decodeSetup(p.rows,await file.text());
      update(restored);
      report('');note(null);pick(method);
    }catch(e){report(e.message);}
  }
  return <Dialog title="Reconstruct voxels" dismiss={dismiss}>
    <div className="rc-body">
      <InputList {...{p,setup,change,thumbs,enabled,busy,aligning,align,aligned}} undo={()=>change({inputs:aligned.inputs})}/>
      <section className="rc-result">
        <div className="rc-methods">
          {Object.entries(methods).map(([id,label])=>{
            const r=result?.[id];
            return <button key={id} aria-pressed={method===id} disabled={id==='fusion'?!result:!r?.cells} onClick={()=>pick(id)}>
              <strong>{label}</strong>
              <span>{r?.cells?count(r.count)+' voxels · '+percent(r.metrics.iou):busy?'Calculating…':id==='fusion'&&!r?'Mix & edit':'Unavailable'}</span>
            </button>;
          })}
        </div>
        <div className="rc-picture" aria-busy={busy}><CandidatePreview candidate={candidate}/>
          {busy&&(candidate?<small className="rc-updating">{aligning?'Aligning…':'Updating…'}</small>
            :<span role="status">Building candidates…</span>)}</div>
        {method==='fusion'&&<FusionControls settings={setup.fusion} candidate={candidate} busy={busy}
          single={enabled.length===1} change={delta=>change({fusion:{...setup.fusion,...delta}})}/>}
        {candidate&&<div className="rc-line rc-stat">
          <small>{candidate.size.join(' × ')} · {candidate.palette.length-1}
            {candidate.sourceColours>256?' of '+count(candidate.sourceColours):''} colours</small>
          <small>{(100*candidate.scale).toFixed(1)}% scale</small>
        </div>}
        {warning&&<p className="rc-warning" role="alert">{warning}</p>}
        {error&&setup.fusion.stack&&<button onClick={()=>change({fusion:{...setup.fusion,stack:null}})}>Discard incompatible slices</button>}
        <Comparison candidate={candidate}/>
      </section>
    </div>
    {problem&&<p className="rc-warning" role="alert">{problem}</p>}
    <footer className="rc-footer">
      <IconButton label="Reset reconstruction" icon={RotateCcw} disabled={aligning} onClick={()=>{update(defaults());pick(null);report('');note(null);}}/>
      <button disabled={busy} onClick={()=>save(projectFilename(title).replace(/\.spritejank\.json$/,'')+'.reconstruction.json',encodeSetup(p.rows,setup,method))}><Save/>Save setup</button>
      <button disabled={aligning} onClick={()=>recipe.current.click()}><FolderOpen/>Load setup</button>
      <input type="file" hidden ref={recipe} accept=".json" aria-label="Open reconstruction setup" onChange={e=>{restore(e.target.files[0]);e.target.value='';}}/>
      <span/>
      <button disabled={!canCreate} onClick={()=>accept(true)}><Download/>Download project</button>
      <button className="primary" disabled={!canCreate} onClick={()=>accept(false)}><Box/>Create project</button>
    </footer>
  </Dialog>;
}
