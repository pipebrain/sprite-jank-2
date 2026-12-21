import {useEffect,useMemo,useRef,useState} from 'react';
import {loadSources} from './pose-inputs.js';
import SheetWorker from './sheet-worker.js?worker&inline';

// One worker per source set. Registration invalidates both baselines and the
// field cache. Scrubbing sends at most one fusion job at a time. A completed
// intermediate image can be displayed while the most recent input is pending.
export function useCandidates(rows,setup,showFusion){
  const [loaded,load]=useState(null),[out,show]=useState(null);
  const [fused,display]=useState(null),[aligning,setAligning]=useState(false);
  const ref=useRef(),latest=useRef(),serial=useRef(0),flight=useRef(),alignment=useRef();
  const {inputs,primary,depth,limit,alpha,elevation,fusion}=setup;
  const keys=inputs.map(v=>v.key).join(',');
  const signature=useMemo(()=>({keys}),[keys]);
  useEffect(()=>{
    let worker;
    try{
      worker=ref.current=new SheetWorker();
      worker.onerror=e=>{
        e.preventDefault();
        setAligning(false);
        load({signature,error:'Could not process the source images. Try fewer views.'});
      };
      worker.onmessage=({data})=>{
        if(ref.current!==worker)return;
        if(data.sequence===undefined)return load({...data,signature});
        const current=data.sequence===latest.current?.serial;
        if(data.align){
          setAligning(false);
          if(current)alignment.current?.(data);
          alignment.current=null;
        }else if(data.fusion){
          if(current&&flight.current?.request===latest.current)display({...data,...flight.current});
          flight.current=null;
        }else if(current)show({...data,request:latest.current});
      };
      worker.postMessage({loadViews:loadSources(rows,inputs)});
    }catch(e){load({signature,error:e.message});}
    return ()=>{ref.current=null;flight.current=null;worker?.terminate();};
  },[signature]);
  const resource=loaded?.signature===signature?loaded:null;
  const thumbs=resource?.thumbs;
  const request=useMemo(()=>{
    if(!thumbs)return null;
    const views=inputs.filter(v=>v.enabled&&v.angle&&thumbs[v.key].peak>=alpha);
    return {views,depth,limit,alpha,elevation,primary,serial:++serial.current};
  },[inputs,primary,depth,limit,alpha,elevation,thumbs]);
  useEffect(()=>{
    latest.current=request;
    if(!request?.views.length)return;
    const timer=setTimeout(()=>ref.current.postMessage({solve:request,sequence:request.serial}),70);
    return ()=>clearTimeout(timer);
  },[request]);
  const ready=out?.request===request;
  const error=resource?.error||(request&&!request.views.length?'Include a visible frame with a viewing direction.':ready&&out.error);
  const base=ready&&!error?out.result:null;
  const preview=fused?.request===request?fused:null;
  const current=preview?.settings===fusion;
  useEffect(()=>{
    if(!showFusion||!base||current||flight.current)return;
    flight.current={request,settings:fusion};
    ref.current.postMessage({sequence:request.serial,fusion});
  },[base,showFusion,request,current,fusion,preview]);
  const align=done=>{
    if(!base||aligning)return;
    alignment.current=done;
    setAligning(true);
    ref.current.postMessage({sequence:request.serial,align:true});
  };
  const pending=showFusion&&!!base&&!current;
  const result=base&&{...base,fusion:preview?.result||(preview?.error?{error:preview.error}:null)};
  return {thumbs,enabled:request?.views||[],error,result,pending,align,aligning,
    busy:aligning||pending||(!error&&!ready)};
}
