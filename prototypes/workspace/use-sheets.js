import {useEffect,useRef,useState} from 'react';
import SheetWorker from './sheet-worker.js?worker&inline';
import {parseRecipe,maxRecipeBytes} from './sheet-io.js';
import {save} from './studio.jsx';

const defaults={mode:'auto',background:'auto',alpha:128,tolerance:32,columns:1,rows:1,gap:0,margin:0,key:'#ffffff'};
const baseName=name=>name.replace(/\.png$/i,'').slice(0,110);
export function makeFrame(name,rect,i){
  return {...rect,name:baseName(name)+'-'+String(i+1).padStart(2,'0'),pose:'',angle:'',enabled:true,
    pivotX:Math.floor(rect.width/2),pivotY:rect.height};
}
export const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function resizeFrame(frame,rect){
  // Keep the pivot's sheet position while trimming a transparent margin.
  return {...frame,...rect,pivotX:clamp(frame.pivotX+frame.x-rect.x,-8192,8192),
    pivotY:clamp(frame.pivotY+frame.y-rect.y,-8192,8192)};
}
function record(row,plan,selected=row.selected){
  const past=row.plan?[...row.past.slice(-31),{plan:row.plan,selected:row.selected}]:[];
  return {...row,plan,selected,past,future:[],error:'',request:null};
}
const signature=settings=>JSON.stringify(settings);
export function useSheets(notify,openGames){
  const [rows,setRows]=useState([]),[active,activate]=useState(null);
  const [pixels,setPixels]=useState(null);
  const [batch,setBatch]=useState(null);
  const exporter=useRef();
  const serial=useRef(0),picker=useRef(),catalog=useRef(null);
  const current=rows.find(row=>row.id===active);
  function update(id,change){
    setRows(old=>old.map(row=>row.id===id?change(row):row));
  }
  function add(files){
    if(!files.length)return;
    if(Array.from(files).some(f=>/\.(wad|grp|txt)$/i.test(f.name)))return openGames(Array.from(files));
    enqueue(Array.from(files,file=>({file,name:file.name})));
  }
  function enqueue(items){
    if(!items.length||rows.length+items.length>64)return notify('Keep up to 64 sheets in the processor.');
    const batch=items.map(({file,name,game})=>({id:++serial.current,file,name,game,selected:0,
      plan:null,past:[],future:[],error:'',request:{settings:game?{...defaults,mode:'native',background:'none'}:defaults}}));
    setRows(old=>[...old,...batch]);
    activate(batch[0].id);
  }
  function remove(id){
    const rest=rows.filter(r=>r.id!==id);
    setRows(rest);
    if(active===id){
      setPixels(null);
      activate(rest[0]?.id??null);
    }
  }

  const plan=current?.plan;
  const loaded=pixels?.id===active&&pixels?.key===signature(plan?.settings);
  // Automatically analyse a batch in order, giving the selected image priority.
  // Switching sources or undoing a slice abandons pending work before publication.
  const task=current&&(current.request||(!loaded&&!current.error))?current:rows.find(r=>r.request);
  const preview=task?.id===active;
  const request=task?.request;
  const settings=request?.settings||task?.plan?.settings;
  const key=signature(settings);
  useEffect(()=>{
    if(!task)return;
    const {id,file}=task;
    let worker;
    const fail=message=>{
      update(id,row=>({...row,error:message,request:null}));
      worker?.terminate();
    };
    try{
      worker=new SheetWorker();
      worker.onerror=e=>{e.preventDefault();fail('Sheet processing failed. Try a smaller PNG.');};
      worker.onmessage=({data})=>{
        worker.terminate();
        if(data.error)return fail(data.error);
        const {width,height,rgba,owners,warnings,fingerprint,frames,origin,indices}=data;
        if(task.fingerprint&&task.fingerprint!==fingerprint)return fail('The source changed. Open it again as a new sheet.');
        update(id,row=>{
          const next=request?record(row,request.recipe||{
            settings,frames:origin?frames:frames.map((rect,i)=>makeFrame(row.name,rect,i)),scale:row.plan?.scale??100
          },0):row;
          return {...next,width,height,fingerprint,warnings,origin,nativeFrames:origin?frames:null,
            saved:request?.recipe||next.saved,error:''};
        });
        if(preview)setPixels({id,key,rgba,owners,indices});
      };
      worker.postMessage({file,settings,preview,game:task.game});
    }catch(err){fail(err.message);}
    return ()=>worker?.terminate();
  },[task?.id,request,key,preview]);

  const selected=current?.selected??0;
  const sheet=loaded&&plan?{...plan,name:current.name,width:current.width,height:current.height,
    origin:current.origin,nativeFrames:current.nativeFrames,indices:pixels.indices,
    fingerprint:current.fingerprint,rgba:pixels.rgba,owners:pixels.owners}:null;
  const frame=sheet?.frames[selected];
  const processing=!!task&&preview;
  const change=(patch,index)=>update(active,row=>record(row,{...row.plan,...patch},index));
  function select(index){update(active,row=>({...row,selected:index}));}
  function editFrame(changes){
    change({frames:plan.frames.map((f,i)=>i===selected?{...f,...changes}:f)});
  }
  function addFrame(rect){
    const frames=plan.frames;
    if(frames.length>=256)return notify('Keep up to 256 frames per sheet.');
    change({frames:[...frames,makeFrame(current.name,rect,frames.length)]},frames.length);
  }
  function step(from='past'){
    const to=from==='past'?'future':'past';
    update(active,row=>{
      if(!row[from].length||row.request)return row;
      const {plan,selected}=row;
      return {...row,...row[from].at(-1),[from]:row[from].slice(0,-1),[to]:[...row[to],{plan,selected}],error:''};
    });
  }
  function analyse(settings,recipe){
    update(active,row=>({...row,request:{settings,recipe},error:''}));
  }
  function cancelBatch(){
    exporter.current?.terminate();
    exporter.current=null;
    setBatch(null);
  }
  useEffect(()=>()=>exporter.current?.terminate(),[]);
  function exportAll(){
    if(exporter.current)return;
    // Capture the edits at click time. The worker opens one file at a time
    // and continues independently of subsequent selection and workspace changes.
    const sources=rows.map(({file,name,width,height,fingerprint,plan,game,origin,nativeFrames})=>
      ({file,name,width,height,fingerprint,game,origin,nativeFrames,...plan}));
    try{
      const worker=exporter.current=new SheetWorker();
      setBatch({current:0,total:sources.length});
      worker.onerror=e=>{e.preventDefault();cancelBatch();notify('Batch export failed. Try fewer sheets.');};
      worker.onmessage=({data})=>{
        if(data.progress)return setBatch({current:data.progress,total:sources.length});
        cancelBatch();
        if(data.error)return notify(data.error);
        save('sprite-sheets.zip',data.blob,'application/zip');
      };
      worker.postMessage({sources});
    }catch(e){cancelBatch();notify(e.message);}
  }
  async function restore(file){
    if(!file)return;
    try{
      if(file.size>maxRecipeBytes)throw Error('Choose a recipe up to 1 MiB.');
      const recipe=parseRecipe(await file.text(),sheet);
      analyse(recipe.settings,recipe);
    }catch(e){notify(e.message);}
  }
  const dirty=rows.some(r=>r.plan&&r.plan!==r.saved&&!!(r.past.length||r.saved));
  useEffect(()=>{
    if(!dirty)return;
    const leave=e=>{e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',leave);
    return ()=>window.removeEventListener('beforeunload',leave);
  },[dirty]);
  return {rows,current,sheet,selected,frame,processing,picker,notify,add,remove,activate,change,select,editFrame,addFrame,step,
    catalog,openGames,enqueue,
    analyse,restore,batch,exportAll,cancelBatch,saved:()=>update(active,row=>({...row,saved:plan})),
    undo:!!current?.past.length&&!processing,redo:!!current?.future.length&&!processing};
}
