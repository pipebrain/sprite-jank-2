import {useState,useMemo,useEffect} from 'react';
import {inside,key,size} from './model.js';
import {transformGeometry} from './transform-geometry.js';

export const geometry=transformGeometry({inside,key,size});
export const names=['select','move','rotate','extrude','scale'];
export const axes='xyz';
export const dims=b=>b.hi.map((n,i)=>n-b.lo[i]+1);
const centre=b=>b.lo.map((n,i)=>(n+b.hi[i])/2);
const faces=['x+','x-','y+','y-','z+','z-'];
const axisNames=['x','y','z'];
const handlesFor={select:faces,move:[...axisNames,'xy','yz','xz'],rotate:axisNames,extrude:faces,scale:axisNames};
const defaults={target:'voxels',combine:'replace',through:false,step:1,scaleStep:'grid',anchor:'min'};
export const transformName=spec=>spec.kind[0].toUpperCase()+spec.kind.slice(1);
export function describe(spec){
  if(!spec)return '';
  const side=axes[spec.axis]?.toUpperCase()+(spec.sign<0?'−':'+');
  switch(spec.kind){
    case 'move':return 'Move '+spec.delta.join(', ');
    case 'rotate':return 'Rotate '+axes[spec.axis].toUpperCase()+' '+spec.angle+'°';
    case 'scale':return spec.dims?'Scale to '+spec.dims.join(' × ')+' voxels':'Scale '+spec.factors.join(' × ');
    case 'face':case 'extrude':return transformName(spec)+' '+side+' '+spec.amount;
    case 'resize':return 'Size '+spec.dims.join(' × ');
    case 'bounds':return 'Box '+dims(spec).join(' × ');
  }
}

export function usePrecision({tool,selectMode,doc,documentId,occupied,selectedPoints,region,
  cursor,pivot,slice,snap,blocked,activate,select,cancelStroke,transform,rememberSelection}){
  const [options,change]=useState(defaults);
  const [pending,setPending]=useState(null);
  const [focus,focusHandle]=useState(null);
  const kind=names.includes(tool)?tool:null;
  const handles=kind==='scale'&&slice?axisNames.filter((_,i)=>i!==slice.axis):handlesFor[kind]??[];
  const target=kind==='select'?'selection':kind==='scale'?'voxels':options.target;
  const step=kind==='scale'?(options.scaleStep==='grid'?snap:options.scaleStep):options.step;
  const spec=pending?.doc===doc?pending.spec:null;
  const actualBounds=useMemo(()=>geometry.boundsOf(selectedPoints),[selectedPoints]);
  // Always work from the original voxels, even after several edits to the
  // preview. Switching between factors and dimensions must not resample twice.
  const sourceDims=actualBounds&&dims(actualBounds);
  const scaleDims=kind==='scale'&&sourceDims?
    spec?.dims??sourceDims.map((n,i)=>n*(spec?.factors?.[i]??1)):null;
  const sliceBounds=useMemo(()=>{
    if(!slice)return null;
    const lo=[0,0,0],hi=size.map(n=>n-1);
    lo[slice.axis]=hi[slice.axis]=slice.index;
    return {lo,hi};
  },[slice,documentId,doc.size]);
  const bounds=target==='selection'?region??actualBounds:actualBounds??(kind==='rotate'?sliceBounds:null);
  const pivotPoint=pivot==='cursor'?cursor:pivot==='slice'&&sliceBounds?centre(sliceBounds):bounds?centre(bounds):cursor;
  const fallback=kind==='rotate'?axes[slice?.axis??2]:kind==='extrude'?'z+':handles[0];
  const handle=handles.includes(focus)?focus:fallback;
  useEffect(()=>{change(defaults);focusHandle(null);setPending(null);},[documentId]);
  // A history jump discards an unfinished edit even if redo revisits its source.
  useEffect(()=>{setPending(prev=>prev?.doc===doc?prev:null);},[doc]);
  const result=useMemo(()=>{
    if(!spec)return null;
    try{
      if(region&&!selectedPoints.length&&spec.target==='voxels')throw Error('The selection contains no voxels.');
      const plan=geometry.planTransform(spec,{selectedPoints,occupied,slice,cursor,pivot,bounds});
      const selection=spec.target==='selection';
      const moved=selection&&spec.kind==='bounds'?
        geometry.combineSelection(selectedPoints,plan.moved,options.combine):plan.moved;
      const nextBounds=selection&&spec.kind==='bounds'&&options.combine!=='replace'?geometry.boundsOf(moved):plan.bounds;
      const points=selection||moved.length&&spec.kind!=='extrude'?moved:
        plan.changes.filter(c=>c[3]||spec.kind==='extrude'&&spec.amount<0).map(c=>c.slice(0,3));
      return {...plan,moved,bounds:nextBounds,points,affected:selection?moved.length:plan.changes.length};
    }catch(error){
      return {invalid:error.message,bounds:error.bounds,points:error.points??[],affected:0};
    }
  },[spec,occupied,selectedPoints,slice,cursor,pivot,bounds,region,options.combine]);

  function cancel(){
    setPending(null);
    cancelStroke();
  }
  function reset(){
    cancel();focusHandle(null);
    change(prev=>prev.target==='voxels'?prev:{...prev,target:'voxels'});
  }
  function setOption(name,value){
    if(name==='target'){
      if(kind==='scale'&&value==='selection')throw Error('Use Cube Select to resize the selection.');
      cancel();
    }
    if(name==='step'&&(kind==='scale'||value==='grid'))name='scaleStep';
    if(name==='anchor'&&spec&&['resize','scale'].includes(spec.kind)){
      setPending({doc,spec:{...spec,anchor:value}});
    }
    change(prev=>({...prev,[name]:value}));
  }
  function setHandle(value){
    if(!handles.includes(value))throw Error('Choose a handle for the active tool.');
    focusHandle(value);
  }
  function preview(input){
    if(blocked)throw Error('Finish the current operation first.');
    const nextKind=['bounds','face','resize'].includes(input.kind)?'select':input.kind;
    const nextTarget=nextKind==='select'?'selection':input.target??target;
    if(nextKind!==kind||nextKind==='select'&&selectMode!=='cube')activate(nextKind,nextKind==='select'?'cube':null);
    cancelStroke();
    if(nextKind!=='select')change(prev=>({...prev,target:nextTarget}));
    const stage={...input,target:nextTarget,anchor:input.anchor??options.anchor};
    if(Number.isInteger(input.axis))focusHandle(axes[input.axis]+(input.sign?(input.sign<0?'-':'+'):''));
    setPending({doc,spec:stage});
  }
  function apply(){
    if(!spec)throw Error('Preview a transformation first.');
    if(blocked)throw Error('Finish the current operation first.');
    if(result.invalid)throw Error(result.invalid);
    if(spec.target==='selection')select(result.moved,result.bounds);
    else if(result.changes.length){
      const next=transform(result.changes,describe(spec)+' · '+result.affected+' changed');
      if(!next)throw Error('Could not apply this transformation.');
      rememberSelection(next,result.moved,result.bounds);
    }
    cancel();
  }
  function combinePoints(points,box){
    const next=geometry.combineSelection(selectedPoints,points,options.combine);
    select(next,options.combine==='replace'&&box?box:geometry.boundsOf(next));
  }
  const invalid=result?.invalid??'';
  const overlay=useMemo(()=>result?{points:result.points,bounds:result.bounds,invalid,affected:result.affected}:null,[result]);
  return {...options,kind,target,step,sourceDims,scaleDims,spec,invalid,affected:result?.affected??0,nextBounds:result?.bounds??null,
    bounds,region:region??actualBounds,handle,handles,selectMode,overlay,pivotPoint,focused:!!focus,
    setOption,setHandle,preview,apply,cancel,reset,combinePoints};
}
