import React,{useEffect,useState} from 'react';
import {axes,dims} from './precision.js';
import {cameraAxes} from './commands.js';
import './precision-input.css';

const signs={left:-1,right:1,up:1,down:-1,nearer:-1,deeper:1};
const direction={left:[0,-1],right:[0,1],up:[1,-1],down:[1,1],deeper:[2,1],nearer:[2,-1]};
const padActions={Pad12:'up',Pad13:'down',Pad14:'left',Pad15:'right',Pad0:'accept',Pad1:'cancel',Pad2:'back',Pad3:'next'};
const buttons=['7','8','9','4','5','6','1','2','3','±','0','⌫','Cancel','Next','Use'];
const shifted={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'};
const modeOrder=['select','box','cube','move','rotate','extrude','scale'];

export function nextTool(s){
  const current=s.tool==='select'&&s.precision.selectMode!=='single'?s.precision.selectMode:s.tool;
  const next=modeOrder[(modeOrder.indexOf(current)+1)%modeOrder.length];
  if(next==='box'||next==='cube')s.activate('select',next);
  else s.activate(next);
}

// The same stage actions are used for text entry, gamepad nudges and handles.
// Screen directions use the selected camera. An explicitly focused handle
// constrains them to its world axis or plane until the next tool change.
function adjust(s,p,view,dir,accelerate){
  const [d,sign]=direction[dir];
  const [axis,facing]=cameraAxes(s.desk.cameras[view],s.slice)[d];
  const n=signs[dir],step=p.step*(accelerate?4:1);
  const h=p.handle,i=axes.indexOf(h[0]),side=h.endsWith('-')?-1:1;
  const spec=p.spec;
  switch(p.kind){
    case 'move':{
      const delta=[...(spec?.delta??[0,0,0])];
      if(!p.focused||d===2)delta[axis]+=sign*facing*step;
      else if(h.length===1)delta[i]+=n*step;
      else delta[axes.indexOf(h[d])]+=n*step;
      return p.preview({kind:'move',delta});
    }
    case 'rotate':{
      const angle=(spec?.axis===i?spec.angle:0)+90*n;
      return p.preview({kind:'rotate',axis:i,angle:angle>180?angle-360:angle< -180?angle+360:angle});
    }
    case 'scale':{
      if(!p.scaleDims)return;
      const dims=p.scaleDims.slice();
      dims[i]=Math.max(1,dims[i]+n*step);
      return p.preview({kind:'scale',dims});
    }
    case 'extrude':
      return p.preview({kind:'extrude',axis:i,sign:side,amount:(spec?.axis===i&&spec.sign===side?spec.amount:0)+n*step});
    case 'select':{
      const b=p.nextBounds??p.bounds;
      if(!b)return;
      const lo=b.lo.slice(),hi=b.hi.slice();
      if(!p.focused||d===2){
        lo[axis]+=sign*facing*step;hi[axis]+=sign*facing*step;
      }else if(side>0)hi[i]+=n*step;
      else lo[i]-=n*step;
      return p.preview({kind:'bounds',lo,hi});
    }
  }
}

function entryFields(s,p){
  if(p.kind==='select'){
    const c=s.markers.cursor.map((v,i)=>s.slice?.axis===i?s.slice.index:v);
    const b=p.nextBounds??p.bounds??{lo:c,hi:c};
    return ['Position','Size'].flatMap(name=>[0,1,2].filter(i=>s.slice?.axis!==i).map(i=>({
      label:name+' '+'XYZ'[i],value:name==='Position'?b.lo[i]:dims(b)[i],
      stage:n=>{
        const lo=b.lo.slice(),hi=b.hi.slice();
        if(name==='Position'){hi[i]+=n-lo[i];lo[i]=n;}else hi[i]=lo[i]+n-1;
        return {kind:'bounds',lo,hi};
      }
    })));
  }
  const kind=p.kind;
  return p.handles.filter(h=>kind==='extrude'||h.length===1).map(h=>{
    const axis=axes.indexOf(h[0]),spec=p.spec,sign=h.endsWith('-')?-1:1;
    const label=kind[0].toUpperCase()+kind.slice(1)+' '+h.toUpperCase();
    if(kind==='rotate')return {label:label+' (°)',value:spec?.angle??0,stage:angle=>({kind,axis,angle})};
    if(kind==='extrude')return {label,value:spec?.amount??0,stage:amount=>({kind,axis,sign,amount})};
    const scale=kind==='scale';
    const values=scale?p.scaleDims:spec?.delta??[0,0,0];
    return {label:scale?'Size '+h.toUpperCase()+' (voxels)':label,value:values[axis],
      stage:n=>({kind,[scale?'dims':'delta']:values.map((v,i)=>i===axis?n:v)})};
  });
}

export function usePrecisionInput(s,p,run,view,pad,setPad){
  const canEnter=p.kind!=='scale'||!!p.scaleDims;
  const fields=pad&&canEnter?entryFields(s,p):[];
  const field=fields[pad?.field]??fields[0];
  const cube=p.kind==='select'&&p.selectMode==='cube';
  const enabled=!!(p.kind&&p.kind!=='select'||cube&&(p.bounds||p.spec));
  useEffect(()=>{setPad(null);},[s.documentId,p.kind,p.selectMode,canEnter]);
  function open(value=''){
    if(!canEnter||!enabled&&!cube)return;
    const idx=cube?0:Math.max(0,p.handles.indexOf(p.handle));
    setPad({field:idx,index:14,text:value});
  }
  function choose(action){
    if(!pad||!field)return;
    if(action==='accept')action=buttons[pad.index];
    if(action==='Cancel'||action==='cancel')return setPad(null);
    if(action==='Use'){
      if(!/^-?\d+$/.test(pad.text))return setPad({...pad,error:'Enter a whole number.'});
      const spec=field.stage(Number(pad.text));
      if(spec.angle%90)return setPad({...pad,error:'Enter a multiple of 90°.'});
      if(spec.dims?.some(n=>n<1))return setPad({...pad,error:'Enter at least one voxel.'});
      p.preview(spec);setPad(null);return;
    }
    const next={...pad,error:''};
    if(action==='Next'||action==='next'){next.field=(pad.field+1)%fields.length;next.text='';}
    else if(action==='±')next.text=pad.text.startsWith('-')?pad.text.slice(1):'-'+pad.text;
    else if(action==='⌫'||action==='back')next.text=pad.text.slice(0,-1);
    else if(action in signs)next.index=(pad.index+({up:-3,down:3,left:-1,right:1}[action])+buttons.length)%buttons.length;
    else if(/^\d$/.test(action)&&pad.text.length<5)next.text+=action;
    setPad(next);
  }
  function input(gesture,id,fast=false){
    if(pad){
      const action=padActions[gesture]??shifted[gesture]??({Escape:'cancel',Enter:'Use',Tab:'next',Backspace:'back','-':'±'})[gesture];
      if(action||/^\d$/.test(gesture))choose(action??gesture);
      return true;
    }
    if(id==='selection.clear'&&p.spec){p.cancel();return true;}
    if(p.kind==='select'&&p.selectMode==='box'&&id==='history.undo'&&gesture==='Pad2'){
      p.setThrough(!p.through);return true;
    }
    if(p.kind==='select'&&!enabled&&id==='history.redo'&&gesture==='Pad3'){
      const modes=['replace','add','subtract','intersect'];
      p.setCombine(modes[(modes.indexOf(p.combine)+1)%modes.length]);return true;
    }
    if(gesture==='Pad2'&&id==='history.undo'&&(enabled||cube)){open();return true;}
    if((id==='brush.smaller'||id==='brush.larger')&&p.kind&&gesture.startsWith('Pad')){
      const dir=id==='brush.smaller'?'nearer':'deeper';
      if(enabled)adjust(s,p,view,dir,false);else run('ghost.'+dir);
      return true;
    }
    if(!enabled)return false;
    if(id==='ghost.apply'){if(p.spec)p.apply();return true;}
    if((gesture==='Tab'&&id==='view.next')||(gesture==='Pad3'&&id==='history.redo')){
      run('transform.cycle');return true;
    }
    if(gesture==='Pad7'&&id==='view.zoomIn')return true;
    if(gesture==='Pad6'&&id==='view.zoomOut'&&!cube){
      if(p.kind!=='scale')p.setTarget(p.target==='voxels'?'selection':'voxels');
      return true;
    }
    if(!cube&&(/^\d$/.test(gesture)||gesture==='-')&&(!id||id.startsWith('tool.')||id==='view.zoomOut')){
      open(gesture);return true;
    }
    const coarse=gesture.startsWith('Shift+')&&id?.startsWith('view.pan');
    const dir=coarse?shifted[gesture.slice(6)]:id?.startsWith('ghost.')?id.slice(6):null;
    if(dir&&direction[dir]){adjust(s,p,view,dir,fast||coarse);return true;}
    return false;
  }
  return {input,enabled,open,pad:pad&&field?{...pad,field,choose}:null};
}

export function NumberPad({pad}){
  if(!pad)return null;
  return <div className="precision-shade" onPointerDown={e=>{if(e.target===e.currentTarget)pad.choose('cancel');}}>
    <div className="number-pad" role="dialog" aria-modal="true" aria-label="Precise value">
      <header>{pad.field.label}<output>{pad.text||'—'}</output></header>
      <div>{buttons.map((b,i)=><button key={b} className={pad.index===i?'pad-active':''}
        onClick={()=>pad.choose(b)}>{b}</button>)}</div>
      <p>{pad.error||'D-pad to navigate · A choose · B cancel · Y next'}</p>
    </div>
  </div>;
}
