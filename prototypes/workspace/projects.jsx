import React,{useEffect,useRef,useState} from 'react';
import {Box,Grid3X3,Scaling,FileBox,History,Trash2,X} from 'lucide-react';
import {Dialog} from './studio.jsx';
import {names,palette} from './generated.js';
import {encodeRGBA,maxGridAxis,maxGridCells,projectFilename,validateSize} from './project-file.js';
import {createProjectStore,openProjectFile,saveProjectFile} from './project-storage.js';
import './projects.css';

const defaultNames=[...names],defaultColours=[...palette];
const defaultSize=[128,128,128];
export function starter(kind,dimensions=defaultSize){
  const cube=kind==='cube';
  const size=cube?[24,24,24]:validateSize(dimensions);
  const base=[];
  // Leave four cells of working space on each side of the unmarked starter.
  if(cube)for(let x=4;x<20;x++)for(let y=4;y<20;y++)for(let z=4;z<20;z++)base.push([x,y,z,8]);
  const name=cube?'SJ2 Cube':'Untitled';
  return {name,size,base,palette:[...defaultColours],names:[...defaultNames],
    edits:new Map(),refs:[],blocked:false,example:null,label:cube?'Open SJ2 Cube':'New project'};
}

const templates=[
  ['empty',Grid3X3,'Empty',defaultSize.join(' × ')],
  ['cube',Box,'SJ2 Cube','16³ in 24³'],
  ['custom',Scaling,'Custom','Choose grid size']
];

function NewProject({dismiss,create}){
  const [kind,choose]=useState('empty'),[size,setSize]=useState(defaultSize);
  let error='';
  if(kind==='custom')try{validateSize(size.map(Number));}catch(e){error=e.message;}
  return <Dialog title="New project" dismiss={dismiss}>
    <form onSubmit={e=>{e.preventDefault();if(!error)create(starter(kind,kind==='custom'?size.map(Number):undefined));}}>
      <div className="project-form">
        <div className="templates">{templates.map(([id,Icon,label,hint])=>
          <button key={id} type="button" aria-label={label} aria-pressed={kind===id} onClick={()=>choose(id)}>
            <Icon/>{label}<small>{hint}</small>
          </button>)}</div>
        {kind==='custom'?<>
          <div className="project-size">{['X','Y','Z'].map((axis,i)=>
            <label key={i}>Size {axis}
              <input type="number" min="1" max={maxGridAxis} required value={size[i]}
                onChange={e=>setSize(size.map((n,j)=>i===j?e.target.value:n))}/>
            </label>)}</div>
          {error?<p role="alert">{error}</p>:<p>Up to {maxGridAxis} per axis and {maxGridCells.toLocaleString('en-US')} cells total.</p>}
        </>:<p>{kind==='cube'?'Start with a solid orange cube and room to build around it.':
          'Click the grid to add your first voxel. Move the 3D cursor to change layers.'}</p>}
      </div>
      <footer><button type="button" onClick={dismiss}>Cancel</button><button className="primary" disabled={!!error}>Create</button></footer>
    </form>
  </Dialog>;
}

function SaveAs({initial,save,dismiss}){
  const [value,change]=useState(initial);
  const name=value.trim();
  return <Dialog title="Save As" dismiss={dismiss}>
    <form onSubmit={e=>{e.preventDefault();if(name)save(name);}}>
      <div className="project-form">
        <label>Project name<input value={value} maxLength={128} required autoFocus
          onFocus={e=>e.target.select()} onChange={e=>change(e.target.value)}/></label>
        <p>{projectFilename(name)}</p>
      </div>
      <footer><button type="button" onClick={dismiss}>Cancel</button><button className="primary" disabled={!name}>Save</button></footer>
    </form>
  </Dialog>;
}

function Recent({items,dismiss,open,forget}){
  return <Dialog title="Open Recent" dismiss={dismiss}>
    <div className="project-form">
      <p>{items.length?'Copies stored in this browser. Save a project to keep it as a file.':'No recent projects or recovery copies in this browser.'}</p>
      <div className="recent-list">{items.map(item=>{
        const Icon=item.recovery?History:FileBox;
        return <div key={item.id}>
          <button onClick={()=>open(item)}><Icon/>
            <span>{item.name}<small>{item.recovery?'Recovery · ':''}{item.size.join(' × ')} · {new Date(item.updated).toLocaleString()}</small></span>
          </button>
          <button aria-label={'Remove '+item.name} title="Remove local copy" onClick={()=>forget(item)}><Trash2/></button>
        </div>;
      })}</div>
    </div>
    <footer><button onClick={dismiss}>Done</button></footer>
  </Dialog>;
}

function Confirm({title,children,action,accept,dismiss,save}){
  return <Dialog title={title} dismiss={dismiss}>
    <div className="project-form"><p>{children}</p></div>
    <footer><button onClick={dismiss}>Cancel</button>
      <button className={save?'':'primary'} onClick={accept}>{action}</button>
      {save&&<button className="primary" onClick={save}>Save</button>}
    </footer>
  </Dialog>;
}

export function useProjects(state,notify){
  const {doc,replaceDocument,makeExample,clearScene}=state;
  const [store]=useState(createProjectStore);
  const [file,setFile]=useState({name:doc.name,saved:doc,handle:null,needsName:true});
  const [prompt,ask]=useState(null),[working,wait]=useState(false);
  const [offer,offerRecovery]=useState(null);
  const [problem,report]=useState('');
  const dirty=file.saved!==doc;
  const named={...doc,name:file.name};
  const volatile=useRef(false);
  const dismiss=()=>{ask(null);report('');};
  const failed=e=>notify(e.message||'Could not complete the file operation.');
  function guideNotice(index){
    const angle=['Front','Right','Top'][index];
    notify('PNG imported. Use the image button in '+angle+' view to show the guide.');
  }
  function importReference(index,ref,grown){
    state.importReference(index,ref,grown);
    if(!doc.example)guideNotice(index);
  }
  function storageStatus(backend){
    if(backend==='memory'&&!volatile.current)notify('Recovery storage unavailable. Save to a file to keep your work.');
    volatile.current=backend==='memory';
  }
  useEffect(()=>{
    // A recovery from a different tab may still be live. Keep it available
    // under Recent, but avoid prompting after a newer save of the same name.
    store.list().then(rows=>offerRecovery(rows.find(r=>r.recovery&&r.id!==store.recoveryId&&
      !rows.some(saved=>!saved.recovery&&saved.name===r.name&&saved.updated>=r.updated)))).catch(failed);
  },[store]);
  useEffect(()=>{
    document.title=(dirty?'* ':'')+file.name+' · SpriteJank';
    if(!dirty){
      store.clearRecovery().catch(failed);
      return;
    }
    let pending=true;
    const flush=()=>{
      if(!pending)return;
      pending=false;
      store.autosave(named).then(storageStatus).catch(failed);
    };
    const timer=setTimeout(flush,350);
    const hide=()=>{if(document.hidden)flush();};
    const leave=e=>{flush();e.preventDefault();e.returnValue=true;};
    window.addEventListener('beforeunload',leave);
    window.addEventListener('pagehide',flush);
    document.addEventListener('visibilitychange',hide);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener('beforeunload',leave);
      window.removeEventListener('pagehide',flush);
      document.removeEventListener('visibilitychange',hide);
    };
  },[store,file,doc,dirty]);

  async function attempt(action){
    if(working)return;
    report('');
    wait(true);
    try{await action();}
    catch(e){report(e.message||'Could not complete the file operation.');}
    finally{wait(false);}
  }
  function install(next){
    dismiss();
    offerRecovery(null);
    const {doc,handle=null,recovery=false,imported=false,fresh=false,reference,reconstructed=false}=next;
    replaceDocument(doc);
    if(reference!==undefined){
      state.pick(reference);
      guideNotice(reference);
    }
    setFile({name:doc.name,saved:recovery||imported||reconstructed||reference!==undefined?null:doc,handle,needsName:!handle});
    store.clearRecovery().catch(failed);
    if(!recovery&&!imported&&!fresh)store.remember(doc).then(storageStatus).catch(failed);
    if(recovery)notify('Recovered local copy. Save As to keep it as a file.');
    if(imported)notify('Snapshot imported. Save As to keep a project file.');
    if(reconstructed)state.showReconstruction();
  }
  // Read and validate candidates before asking to discard the current work.
  function replace(next){
    if(dirty)ask({kind:'unsaved',next});
    else install(next);
  }
  function write(name,handle,next){
    if(prompt?.kind==='save')ask({...prompt,name});
    attempt(async()=>{
      const snapshot={...doc,name};
      const result=await saveProjectFile(snapshot,handle);
      if(!result)return;
      dismiss();
      setFile({name,saved:doc,handle:result.handle,needsName:false});
      store.remember(snapshot).then(storageStatus).catch(failed);
      notify((result.downloaded?'Download started · ':'Saved · ')+result.filename);
      if(next)install(next);
    });
  }
  function save(as=false,next){
    if(as||file.needsName)ask({kind:'save',next});
    else write(file.name,file.handle,next);
  }
  function recent(){
    attempt(async()=>{
      const rows=await store.list();
      ask({kind:'recent',items:rows.filter(item=>item.id!==store.recoveryId)});
    });
  }
  function openRecent(item){
    attempt(async()=>{
      const doc=await store.read(item.id);
      if(!doc)throw Error('This local copy is no longer available.');
      replace({doc,recovery:item.recovery});
    });
  }
  function fileAction(id){
    if(state.busy||working)return;
    switch(id){
      case 'file.new':ask({kind:'new'});break;
      case 'file.open':attempt(async()=>{const next=await openProjectFile();if(next)replace(next);});break;
      case 'file.recent':recent();break;
      case 'file.save':save();break;
      case 'file.saveAs':save(true);break;
      case 'file.cube':replace({doc:starter('cube'),fresh:true});break;
      case 'file.clean':
      case 'file.shift':attempt(async()=>replace({doc:await makeExample(id==='file.shift'),fresh:true}));break;
      case 'edit.clear':ask({kind:'clear'});break;
    }
  }
  let dialogContent=null;
  if(working)dialogContent=<Dialog title="Working…"><div className="project-form">Opening or saving the project…</div></Dialog>;
  else if(problem)dialogContent=<Dialog title="Project error" dismiss={()=>report('')}>
    <div className="project-form"><p role="alert">{problem}</p></div>
    <footer><button className="primary" onClick={()=>report('')}>OK</button></footer>
  </Dialog>;
  else if(prompt)switch(prompt.kind){
    case 'new':dialogContent=<NewProject dismiss={dismiss} create={doc=>replace({doc,fresh:true})}/>;break;
    case 'save':dialogContent=<SaveAs initial={prompt.name||file.name} dismiss={dismiss} save={name=>write(name,null,prompt.next)}/>;break;
    case 'recent':dialogContent=<Recent items={prompt.items} open={openRecent} dismiss={dismiss}
      forget={item=>ask({kind:'forget',item})}/>;break;
    case 'forget':dialogContent=<Confirm title="Remove local copy?" action="Remove" dismiss={recent} accept={()=>{
      store.remove(prompt.item.id).then(recent).catch(failed);
      if(offer?.id===prompt.item.id)offerRecovery(null);
    }}>Remove “{prompt.item.name}” from this browser? Files on disk will stay in place.</Confirm>;break;
    case 'clear':dialogContent=<Confirm title="Clear scene?" action="Clear" dismiss={dismiss}
      accept={()=>{dismiss();clearScene();}}>Remove all voxels and reference images from “{file.name}”? The grid and palette stay. Undo restores the entire scene.</Confirm>;break;
    case 'unsaved':dialogContent=<Confirm title="Save changes?" action="Discard" dismiss={dismiss}
      accept={()=>install(prompt.next)} save={()=>save(false,prompt.next)}>Save changes to “{file.name}” before opening “{prompt.next.doc.name}”?</Confirm>;break;
  }
  else if(offer&&!state.modal&&!dirty)dialogContent=<div className="recovery-offer">
    <button onClick={()=>openRecent(offer)}><History/><span>Recover {offer.name}</span></button>
    <button onClick={()=>offerRecovery(null)} aria-label="Dismiss recovery suggestion"><X/></button>
  </div>;
  const newFromReference=(doc,reference)=>replace({doc,fresh:true,reference});
  const newFromReconstruction=doc=>replace({doc,fresh:true,reconstructed:true});
  return {dirty,working,projectName:file.name,fileAction,importReference,newFromReference,newFromReconstruction,
    prompt:prompt||problem,dialogContent,exportModel:()=>state.exportModel(file.name,encodeRGBA)};
}
