import React,{createContext,useContext,useRef,useState} from 'react';
import {Check,Minus,Plus,X} from 'lucide-react';
import {size} from './model.js';
import {maxGridAxis} from './project-file.js';
import './precision-settings.css';

const axes=['X','Y','Z'];
const indexOf=handle=>'xyz'.indexOf(handle[0]);
const signOf=handle=>handle.endsWith('-')?-1:1;
const change=(values,i,value)=>values.map((n,j)=>i===j?value:n);
const dimensions=({lo,hi})=>hi.map((n,i)=>n-lo[i]+1);
const options=values=>Object.fromEntries(values.map(value=>[value,value.toUpperCase()]));
const FieldError=createContext(null);

function Choice({name,label,value,choices,onChange}){
  return <label className="prec-choice">{label}
    <select aria-label={name} value={value} onChange={e=>onChange(e.target.value)}>
      {Object.entries(choices).map(([key,text])=><option key={key} value={key}>{text}</option>)}
    </select>
  </label>;
}

// All three input paths change the preview only. Keep a partial sign or
// blank while typing, and keep a scrub relative to the original press.
function NumberField({name,label,axis,value,onChange,onRestore,step=1,min=-maxGridAxis,max=maxGridAxis,disabled=false,mixed=false}){
  const [draft,setDraft]=useState(null);
  const drag=useRef(null);
  const report=useContext(FieldError);
  const set=n=>onChange(Math.max(min,Math.min(max,n)));
  // A custom voxel size can fall between two whole multipliers. Stepping
  // the factor in either direction should reach the next whole multiplier.
  const stepped=(base,amount)=>(amount>0?Math.floor(base):Math.ceil(base))+amount;
  const bump=amount=>{setDraft(null);report('');set(stepped(value,amount));};
  const valid=s=>/^-?\d+$/.test(s)&&+s>=min&&+s<=max;
  return <div className="prec-number" data-axis={axis} data-disabled={disabled}>
    <span title={name+' · Drag to adjust'} className="prec-drag"
      onPointerDown={e=>{
        if(disabled||e.button!==0||!e.isPrimary)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={x:e.clientX,value,ticks:0,restore:onRestore??(()=>set(value))};
      }}
      onPointerMove={e=>{
        const d=drag.current;
        if(!d||!e.currentTarget.hasPointerCapture(e.pointerId))return;
        const ticks=Math.trunc((e.clientX-d.x)/7);
        if(ticks===d.ticks)return;
        d.ticks=ticks;
        if(!ticks)return d.restore();
        set(stepped(d.value,ticks*step));
      }}
      onPointerCancel={()=>drag.current?.restore()}
      onLostPointerCapture={()=>{drag.current=null;}}>{label}</span>
    <div className="prec-stepper">
      <button aria-label={'Decrease '+name} disabled={disabled||value<=min} onClick={()=>bump(-step)}><Minus/></button>
      <input role="spinbutton" inputMode="numeric" aria-label={name} disabled={disabled}
        value={draft??(mixed?'':value)} placeholder={mixed?'—':undefined} aria-valuetext={mixed?'Mixed':undefined}
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={mixed?undefined:value} aria-invalid={draft!==null&&!valid(draft)}
        onFocus={e=>e.target.select()}
        onChange={e=>{
          const s=e.target.value;
          setDraft(s);
          report(valid(s)?'':name+' needs a whole number from '+min+' to '+max+'.');
          if(valid(s))set(+s);
        }}
        onBlur={()=>setDraft(null)}
        onKeyDown={e=>{
          if(e.key==='Enter'){
            e.preventDefault();
            e.currentTarget.blur();
          }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
            e.preventDefault();
            bump(e.key==='ArrowUp'?step:-step);
          }
        }}/>
      <button aria-label={'Increase '+name} disabled={disabled||value>=max} onClick={()=>bump(step)}><Plus/></button>
    </div>
  </div>;
}

function Step({p,snap}){
  const choices={1:'1',2:'2',4:'4',8:'8',16:'16'};
  if(snap)choices.grid='Grid ('+snap+')';
  return <Choice name="Transform step" label="Step" value={snap?p.scaleStep:p.step}
    onChange={n=>p.setStep(n==='grid'?n:+n)} choices={choices}/>;
}

function Anchor({p}){
  return <Choice name="Transform anchor" label="Anchor" value={p.anchor} onChange={p.setAnchor}
    choices={{min:'Min',centre:'Centre',max:'Max'}}/>;
}

function Selection({session,p}){
  const {selectMode,combine,through,bounds,spec,handle,step}=p;
  const point=session.markers.cursor.map((n,i)=>session.slice?.axis===i?session.slice.index:n);
  const region=spec?.kind==='bounds'?spec:p.nextBounds??bounds??{lo:point,hi:point};
  const dims=dimensions(region);
  function position(axis,value){
    const lo=change(region.lo,axis,value);
    p.preview({kind:'bounds',lo,hi:lo.map((n,i)=>n+dims[i]-1)});
  }
  function resize(axis,value){
    // Keep the lower middle cell fixed across odd/even size changes.
    const offset=p.anchor==='max'?dims[axis]-value:p.anchor==='centre'?
      Math.floor((dims[axis]-1)/2)-Math.floor((value-1)/2):0;
    const lo=region.lo.slice(),hi=region.hi.slice();
    lo[axis]+=offset;
    hi[axis]=lo[axis]+value-1;
    p.preview({kind:'bounds',lo,hi});
  }
  function adjust(amount){
    const axis=indexOf(handle),sign=signOf(handle);
    if(bounds&&(!spec||spec.kind==='face'&&axis===spec.axis&&sign===spec.sign))
      return p.preview({kind:'face',axis,sign,amount:(spec?.amount??0)+amount});
    const lo=region.lo.slice(),hi=region.hi.slice();
    if(sign>0)hi[axis]+=amount;else lo[axis]-=amount;
    p.preview({kind:'bounds',lo,hi});
  }
  return <>
    <div className="prec-pair prec-method">
      <Choice label="Mode" name="Selection mode" value={selectMode} onChange={p.setSelectMode}
        choices={{single:'Single',box:'Box',cube:'Cube'}}/>
      <Choice label="Operation" name="Selection operation" value={combine} onChange={p.setCombine}
        choices={{replace:'Replace',add:'Add',subtract:'Subtract',intersect:'Intersect'}}/>
    </div>
    {selectMode==='box'&&<label className="prec-through">
      <input type="checkbox" checked={through} onChange={e=>p.setThrough(e.target.checked)}/>Select through
    </label>}
    {selectMode==='cube'?<>
      <div className="prec-pair">
        <div className="prec-stack">Position
          {axes.map((label,i)=><NumberField key={i} name={'Position '+label} label={label} axis={i}
            value={region.lo[i]} min={0} max={size[i]-1} step={step} disabled={session.slice?.axis===i}
            onChange={n=>position(i,n)}/>)}
        </div>
        <div className="prec-stack">Size
          {axes.map((label,i)=><NumberField key={i} name={'Size '+label} label={label} axis={i}
            value={dims[i]} min={1} max={size[i]} step={step} disabled={session.slice?.axis===i}
            onChange={n=>resize(i,n)}/>)}
        </div>
      </div>
      <div className="prec-pair prec-adjust"><Anchor p={p}/><Step p={p}/></div>
      <div className="prec-face">
        <Choice label="Face" name="Transform face" choices={options(p.handles)} value={handle} onChange={p.setHandle}/>
        <button onClick={()=>adjust(-step)}>Shrink</button>
        <button onClick={()=>adjust(step)}>Expand</button>
      </div>
    </>:<p>{selectMode==='box'?(through?'Drag across all depths.':'Drag across visible voxels.'):'Pick a voxel or choose Box or Cube.'}</p>}
  </>;
}

function Move({p,slice}){
  const delta=p.spec?.delta??[0,0,0];
  return <>
    <div className="prec-pair prec-adjust">
      <Choice name="Transform handle" label="Handle" value={p.handle} choices={options(p.handles)} onChange={p.setHandle}/>
      <Step p={p}/>
    </div>
    {axes.map((label,i)=><NumberField key={i} name={'Move '+label} label={label} axis={i}
      value={delta[i]} step={p.step} disabled={slice?.axis===i}
      onChange={n=>p.preview({kind:'move',delta:change(delta,i,n)})}/>)}
  </>;
}

function Rotate({session,p}){
  const axis=p.spec?.axis??indexOf(p.handle);
  return <>
    <label className="prec-row">Pivot
      <select aria-label="Rotation pivot" value={session.pivot} onChange={e=>session.run('pivot.'+e.target.value)}>
        {session.pivots.map(({id,label,disabled,value})=>
          <option key={id} disabled={!!disabled} value={value}>{label}</option>)}
      </select>
    </label>
    <div className="prec-trio">
      {axes.map((label,i)=><button key={i} aria-label={'Rotation '+label} aria-pressed={axis===i}
        disabled={!!session.slice&&session.slice.axis!==i} data-axis={i}
        onClick={()=>{
          p.setHandle(label.toLowerCase());
          if(p.spec)p.preview({kind:'rotate',axis:i,angle:p.spec.angle});
        }}>{label}</button>)}
    </div>
    <div className="prec-trio">
      {[-90,90,180].map((angle,i)=>{
        const label=['−90°','+90°','180°'][i];
        return <button key={angle} aria-label={'Rotate '+label} aria-pressed={p.spec?.angle===angle}
          onClick={()=>p.preview({kind:'rotate',axis,angle})}>{label}</button>;
      })}
    </div>
  </>;
}

function Extrude({p}){
  const {handle,step,spec}=p;
  const amount=spec?.amount??0;
  function preview(face,amount){
    p.preview({kind:'extrude',axis:indexOf(face),sign:signOf(face),amount});
  }
  return <>
    <div className="prec-pair prec-adjust">
      <Choice name="Transform face" label="Face" value={handle} choices={options(p.handles)}
        onChange={face=>{p.setHandle(face);if(spec)preview(face,amount);}}/>
      <Step p={p}/>
    </div>
    <NumberField name="Extrude distance" label="Distance" value={amount} step={step} onChange={n=>preview(handle,n)}/>
    <p>{p.target==='selection'?'Negative shrinks. Positive expands.':'Negative pushes. Positive pulls.'}</p>
  </>;
}

function Scale({session,p,slice}){
  const {sourceDims,scaleDims}=p;
  const factors=scaleDims.map((n,i)=>n/sourceDims[i]);
  const whole=n=>Number.isInteger(n)&&n>=1&&n<=4;
  const uniform=factors.filter((_,i)=>i!==slice?.axis);
  const mixed=uniform.some(n=>n!==uniform[0]);
  const restore=()=>p.spec?p.preview(p.spec):p.cancel();
  function setFactor(axis,n){
    const next=change(factors,axis,n);
    if(next.every(whole))p.preview({kind:'scale',factors:next});
    else p.preview({kind:'scale',dims:change(scaleDims,axis,sourceDims[axis]*n)});
  }
  return <>
    <div className="prec-pair prec-adjust"><Anchor p={p}/><Step p={p} snap={session.construction.snap}/></div>
    <div className="prec-pair">
      <div className="prec-stack">Size (voxels)
        {axes.map((label,i)=><NumberField key={i} name={'Size '+label} label={label} axis={i}
          value={scaleDims[i]} step={p.step} min={1} max={size[i]} disabled={slice?.axis===i}
          onChange={n=>p.preview({kind:'scale',dims:change(scaleDims,i,n)})}/>)}
      </div>
      <div className="prec-stack">Factor ×
        {axes.map((label,i)=><NumberField key={i} name={'Scale '+label} label={label} axis={i}
          value={factors[i]} mixed={!whole(factors[i])} min={1} max={4} disabled={slice?.axis===i}
          onRestore={restore} onChange={n=>setFactor(i,n)}/>)}
      </div>
    </div>
    <NumberField name="Uniform scale" label="Uniform ×" min={1} max={4}
      value={mixed?1:uniform[0]} mixed={mixed||!whole(uniform[0])} onRestore={restore}
      onChange={n=>p.preview({kind:'scale',factors:factors.map((_,i)=>slice?.axis===i?1:n)})}/>
  </>;
}

const transforms={move:Move,rotate:Rotate,scale:Scale,extrude:Extrude};
function Settings({session}){
  const p=session.precision;
  const [fieldError,report]=useState('');
  const initial=useRef(null);
  const error=fieldError||p.invalid;
  const selecting=p.kind==='select';
  const Tool=transforms[p.kind];
  const available=(p.target==='selection'?p.bounds:session.selectedPoints.length)||
    (p.kind==='rotate'&&session.slice);
  function cancelField(e){
    if(e.key!=='Escape'||e.target.getAttribute('role')!=='spinbutton')return;
    e.preventDefault();
    e.target.blur();
    if(p.spec)p.cancel();
  }
  function endEdit(){
    // Invalid text after valid digits must never commit that partial value.
    if(!fieldError)return;
    report('');
    if(initial.current)p.preview(initial.current);
    else if(p.spec)p.cancel();
  }
  return <FieldError.Provider value={report}>
    <div className="precision-settings" onKeyDown={cancelField}
      onFocus={()=>{initial.current=p.spec;}} onBlur={endEdit}>
    {selecting?<Selection session={session} p={p}/>:<>
      {p.kind!=='scale'&&<label className="prec-row">Target
        <select aria-label="Transform target" value={p.target} onChange={e=>p.setTarget(e.target.value)}>
          <option value="voxels">Voxels</option>
          <option value="selection">Selection</option>
        </select>
      </label>}
      {available?<Tool session={session} p={p} slice={session.slice}/>:<p>Select voxels to begin.</p>}
    </>}
    {(p.spec||error)&&<div className="prec-footer">
      {error?<p role="alert">{error}</p>:<output>
        {p.nextBounds&&<small>{dimensions(p.nextBounds).join(' × ')}</small>}
        {p.affected} {selecting||p.target==='selection'?'selected':'affected'}
      </output>}
      <div className="prec-pair">
        <button aria-label="Cancel transform" onClick={()=>p.cancel()}><X/>Cancel</button>
        <button className="prec-apply" aria-label="Apply transform" disabled={!!error||session.blocked}
          onClick={()=>p.apply()}><Check/>Apply</button>
      </div>
    </div>}
    </div>
  </FieldError.Provider>;
}

export function PrecisionSettings({session}){
  return <Settings key={session.precision.kind} session={session}/>;
}
