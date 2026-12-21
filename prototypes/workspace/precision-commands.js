import {axes,describe,dims} from './precision.js';
import {Box,BoxSelect} from 'lucide-react';

const split=t=>t.trim().toLowerCase().split(/[\s,]+/);
function check(ok,why){if(!ok)throw Error(why);}
function integers(values,count){
  check(values.length===count&&values.every(n=>/^[+-]?\d+$/.test(n)&&Number.isSafeInteger(+n)),'Enter '+count+' whole numbers.');
  return values.map(Number);
}
function vector(words,base){
  if(words.length===2&&/^[xyz]$/.test(words[0])){
    const result=[base,base,base];
    result[axes.indexOf(words[0])]=integers(words.slice(1),1)[0];
    return result;
  }
  return integers(words,3);
}
function parseSpec(kind,text,target){
  const values=split(text);
  const spec={kind,target};
  if(kind==='move')spec.delta=vector(values,0);
  if(kind==='scale'){
    if(values[0]==='size'){
      spec.dims=integers(values.slice(1),3);
      check(spec.dims.every(n=>n>=1),'Enter positive voxel dimensions.');
    }else if(values[0]==='by'){
      spec.offset=vector(values.slice(1),0);
    }else{
      spec.factors=values.length===1?Array(3).fill(integers(values,1)[0]):vector(values,1);
      check(spec.factors.every(f=>f>=1&&f<=4),'Use whole scale factors from 1 to 4.');
    }
  }
  if(kind==='resize')spec.dims=integers(values,3);
  if(kind==='rotate'){
    check(/^[xyz]$/.test(values[0]),'Choose X, Y or Z.');
    spec.axis=axes.indexOf(values[0]);
    spec.angle=integers(values.slice(1),1)[0];
    check(spec.angle%90===0,'Use a multiple of 90 degrees.');
  }
  if(kind==='face'||kind==='extrude'){
    check(/^[xyz][+-]$/.test(values[0]),'Choose a signed face, for example X+ or Z-.');
    spec.axis=axes.indexOf(values[0][0]);spec.sign=values[0][1]==='+'?1:-1;
    spec.amount=integers(values.slice(1),1)[0];
  }
  if(kind==='bounds'){
    const six=integers(values,6);
    spec.lo=six.slice(0,3);spec.hi=six.slice(3);
  }
  return spec;
}
function formatSpec(s){
  if(s.delta)return s.delta.join(' ');
  if(s.factors)return s.factors.join(' ');
  if(s.offset)return 'by '+s.offset.join(' ');
  if(s.kind==='scale')return 'size '+s.dims.join(' ');
  if(s.dims)return s.dims.join(' ');
  if(s.lo)return [...s.lo,...s.hi].join(' ');
  if(s.kind==='rotate')return axes[s.axis]+' '+s.angle;
  return axes[s.axis]+(s.sign===1?'+':'-')+' '+Math.abs(s.amount)*(s.kind==='extrude'?Math.sign(s.amount):1);
}
function stageId(spec){
  const op=spec.kind==='face'?(spec.amount<0?'shrink':'expand'):spec.kind;
  return (spec.target==='selection'?'selection.':'transform.')+(op==='bounds'?'set':op);
}

// UI gestures and CLI steps record the same world-space parameters. No
// camera-specific pixel positions or relative mouse motion enter a macro.
export function precisionControls(p,run){
  return {...p,setSelectMode:m=>run('select.mode',m),setCombine:c=>run('selection.operation',c),
    setThrough:b=>run('select.through',b?'on':'off'),setTarget:t=>run('transform.target',t),
    setStep:n=>run('transform.step',n),setAnchor:a=>run('transform.anchor',a),setHandle:h=>run('transform.handle',h),
    apply:()=>run('transform.apply'),cancel:()=>run('transform.cancel'),
    preview:input=>{
      const spec={target:p.target,...input};
      return run(stageId(spec),spec);
    }};
}

export function registerPrecision(s,edit,blocked){
  const p=s.precision;
  edit('transform.tools','Cycle precision tools','Single, Box, Cube, Move, Rotate, Extrude and Scale.',s.nextTool);
  edit('transform.number','Enter exact value','Open the numeric keypad for the active tool.',()=>{
    if(!p.kind||p.kind==='select'&&p.selectMode!=='cube')throw Error('Choose Cube Select or a transformation first.');
    s.openNumberPad();
  },{inspect:true});
  const choice=(id,label,choices,apply)=>edit(id,label,'Tool Settings · '+label+'.',(_,v)=>apply(v),{
    args:choices.join(' | '),parse:t=>{
      const v=choices.find(v=>String(v)===t.toLowerCase());
      check(v!==undefined,'Choose '+choices.join(', ')+'.');return [v];
    }
  });
  choice('select.mode','Selection mode',['single','box','cube'],m=>s.activate('select',m));
  choice('selection.operation','Selection operation',['replace','add','subtract','intersect'],v=>p.setOption('combine',v));
  choice('select.through','Select through',['on','off'],v=>p.setOption('through',v==='on'));
  choice('transform.step','Transform step',[1,2,4,8,16,'grid'],v=>p.setOption('step',v));
  choice('transform.anchor','Transform anchor',['min','centre','max'],v=>p.setOption('anchor',v));
  choice('transform.target','Transform target',['selection','voxels'],v=>p.setOption('target',v));
  choice('transform.handle','Transform handle',['x','y','z','xy','xz','yz','x+','x-','y+','y-','z+','z-'],p.setHandle);
  edit('tool.box','Box Select','Select · Drag a screen rectangle.',()=>s.activate('select','box'),{icon:BoxSelect,aliases:['box select']});
  edit('tool.cube','Cube Select','Select · Position a volume in three dimensions.',()=>s.activate('select','cube'),{icon:Box,aliases:['cube select']});
  edit('selection.cube','Select cube','Select occupied voxels at an origin with the specified dimensions.',(_,lo,dimensions)=>{
    if(!lo)return s.activate('select','cube');
    const hi=lo.map((n,i)=>n+dimensions[i]-1);
    check([...lo,...hi].every((n,i)=>n>=0&&n<s.gridSize[i%3]),'The selection extends outside the grid.');
    s.activate('select','cube');
    s.selectBox(lo,hi);
  },{syntax:'select cube',args:'x y z width height depth',defaults:true,parse:t=>{
    const six=integers(split(t),6);
    check(six.slice(3).every(n=>n>0),'Dimensions must be positive.');
    return [six.slice(0,3),six.slice(3)];
  },example:'select cube 4 4 4 3 3 3'});
  for(const query of ['info','bounds','count']){
    edit('selection.'+query,'Selection '+query,'Inspect the active selection without changing it.',()=>{
      const b=p.region;
      const count=s.selectedPoints.length+' selected';
      const location=b?'XYZ '+b.lo.join(', ')+' to '+b.hi.join(', ')+' · '+dims(b).join(' × '):'No region';
      s.note(query==='count'?count:query==='bounds'?location:count+' · '+location);
    },{inspect:true});
  }
  for(const [op,args,example] of [
    ['move','x y z or axis amount','x 2'],['rotate','axis degrees','z 90'],
    ['extrude','face signed-distance','z+ 2'],['scale','size width height depth | by axis amount | factor | x y z','size 5 4 4'],
    ['expand','face amount','z+ 1'],['shrink','face amount','y- 1'],
    ['resize','width height depth','3 4 5'],['set','minX minY minZ maxX maxY maxZ','4 4 4 6 6 6']
  ]){
    for(const target of ['selection','voxels']){
      if(target==='selection'&&op==='scale')continue;
      if(target==='voxels'&&['expand','shrink','resize','set'].includes(op))continue;
      const kind=['expand','shrink'].includes(op)?'face':op==='set'?'bounds':op;
      const syntax=(target==='selection'?'selection ':'')+op;
      const id=(target==='selection'?'selection.':'transform.')+op;
      edit(id,syntax[0].toUpperCase()+syntax.slice(1),'Preview '+syntax+' before applying the change.',(_,spec)=>{
        // Resolve relative sizes on execution so a macro can select its source first.
        if(spec.offset){
          check(p.sourceDims,'Select voxels first.');
          return p.preview({kind,target,dims:p.sourceDims.map((n,i)=>n+spec.offset[i])});
        }
        p.preview(spec);
      },
        {syntax,args,example:syntax+' '+example,stage:true,disabled:blocked,parse:t=>{
          const spec=parseSpec(kind,t,target);
          if(kind==='face'){
            check(spec.amount>=0,'Enter a non-negative distance.');
            if(op==='shrink')spec.amount*=-1;
          }
          return [spec];
        },format:([spec])=>syntax+' '+formatSpec(spec)});
    }
  }
  edit('transform.preview','Inspect transform','Inspect the pending change before applying.',()=>{
    if(!p.spec)throw Error('No pending transform.');
    s.note(p.invalid||describe(p.spec)+' · '+p.affected+(p.target==='selection'?' selected':' affected'));
  },{inspect:true});
  edit('transform.apply','Apply transform','Commit the preview in one step.',p.apply,{disabled:blocked});
  edit('transform.cancel','Cancel transform','Discard the preview and retain the selection.',p.cancel);
  edit('transform.cycle','Next handle','Cycle the active transform handle.',()=>{
    if(!p.handles.length)throw Error('Choose a transform tool first.');
    p.setHandle(p.handles[(p.handles.indexOf(p.handle)+1)%p.handles.length]);
  });
}
