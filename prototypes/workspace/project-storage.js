import {decodeProject,encodeProject,maxProjectBytes,parseProject,projectFilename,validateSize} from './project-file.js';

const types=[{description:'SpriteJank voxel project',accept:{'application/json':['.json']}}];
const unavailable=error=>error.name==='SecurityError'||error.name==='NotSupportedError';

function chooseFile(){
  return new Promise((resolve,reject)=>{
    const input=document.createElement('input');
    input.type='file';
    input.accept='.json,application/json';
    input.hidden=true;
    document.body.append(input);
    const finish=()=>{input.remove();resolve(input.files?.[0]||null);};
    input.onchange=finish;
    input.oncancel=finish;
    try{input.click();}catch(error){input.remove();reject(error);}
  });
}

export async function openProjectFile(file){
  let handle=null;
  if(!file&&globalThis.showOpenFilePicker){
    try{
      [handle]=await globalThis.showOpenFilePicker({types,multiple:false});
      if(!handle)return null;
    }catch(error){
      if(error.name==='AbortError')return null;
      if(!unavailable(error))throw error;
    }
  }
  file??=handle?await handle.getFile():await chooseFile();
  if(!file)return null;
  if(/\.zip$/i.test(file.name))throw Error('Sprite-sheet ZIP archives cannot be opened as voxel projects.');
  if(file.size>maxProjectBytes)throw Error('Choose a project file up to 32 MB.');
  const {doc,imported}=parseProject(await file.text());
  // Save an imported snapshot as a new project, preserving the source file.
  return {doc,imported,filename:file.name,handle:imported?null:handle};
}

function download(text,filename){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
  a.download=filename;
  try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(a.href),2000);}
}

export async function saveProjectFile(doc,handle=null){
  const text=encodeProject(doc),filename=projectFilename(doc.name);
  if(!handle&&globalThis.showSaveFilePicker){
    try{
      handle=await globalThis.showSaveFilePicker({types,suggestedName:filename});
      if(!handle)return null;
    }catch(error){
      if(error.name==='AbortError')return null;
      if(!unavailable(error))throw error;
    }
  }
  if(!handle){
    download(text,filename);
    return {handle:null,filename,downloaded:true};
  }
  let stream;
  try{
    stream=await handle.createWritable();
    await stream.write(text);
    await stream.close();
  }catch(error){
    try{await stream?.abort();}catch{/* The stream may already be closed. */}
    if(error.name==='AbortError')return null;
    throw error;
  }
  return {handle,filename:handle.name,downloaded:false};
}

const prefix='spritejank.voxel.projects.v1:';
const recentLimit=8;
const newest=(a,b)=>b.updated-a.updated;

// Index metadata separately so listing projects never reads every voxel.
// Update the index and payload atomically, even if a tab closes during a write.
function openDatabase(){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('spritejank.voxel.projects',1);
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('entries');
      request.result.createObjectStore('documents');
    };
    let blocked=false;
    request.onerror=()=>reject(request.error);
    request.onblocked=()=>{blocked=true;reject(Error('Project storage is busy.'));};
    request.onsuccess=()=>{
      const db=request.result;
      if(blocked){db.close();return;}
      db.onversionchange=()=>db.close();
      function run(mode,action){
        return new Promise((done,fail)=>{
          const tx=db.transaction(['entries','documents'],mode);
          tx.onabort=()=>fail(tx.error||Error('Project storage interrupted.'));
          const result=action(tx.objectStore('entries'),tx.objectStore('documents'));
          tx.oncomplete=()=>done(result?.result);
        });
      }
      resolve({
        name:'indexedDB',
        list:()=>run('readonly',entries=>entries.getAll()),
        read:id=>run('readonly',(_,docs)=>docs.get(id)),
        put:(entry,text)=>run('readwrite',(entries,docs)=>{
          entries.put(entry,entry.id);
          docs.put(text,entry.id);
        }),
        remove:id=>run('readwrite',(entries,docs)=>{entries.delete(id);docs.delete(id);})
      });
    };
  });
}

// One localStorage value per project prevents two tabs replacing a shared
// index. The first line is metadata, followed by the portable project itself.
function localStore(storage){
  return {
    name:'localStorage',
    list(){
      const entries=[];
      for(let i=0;i<storage.length;i++){
        const key=storage.key(i);
        if(!key?.startsWith(prefix))continue;
        const data=storage.getItem(key);
        try{
          const entry=JSON.parse(data.slice(0,data.indexOf('\n')));
          if(prefix+entry.id===key)entries.push(entry);
        }catch{/* One broken record must not hide the others. */}
      }
      return entries;
    },
    read(id){
      const data=storage.getItem(prefix+id);
      return data?.slice(data.indexOf('\n')+1);
    },
    put:(entry,text)=>storage.setItem(prefix+entry.id,JSON.stringify(entry)+'\n'+text),
    remove:id=>storage.removeItem(prefix+id)
  };
}

const memory=new Map();
const sessionStore={
  name:'memory',
  list:()=>[...memory.values()].map(({entry})=>entry),
  read:id=>memory.get(id)?.text,
  put:(entry,text)=>memory.set(entry.id,{entry,text}),
  remove:id=>memory.delete(id)
};

async function sources(){
  const stores=[];
  try{stores.push(await openDatabase());}catch{/* IndexedDB may be disabled. */}
  try{if(globalThis.localStorage)stores.push(localStore(globalThis.localStorage));}catch{/* Storage is blocked. */}
  return [...stores,sessionStore];
}

export function createProjectStore(){
  // A fresh identifier per live editor avoids collisions even for duplicated
  // tabs (browsers may copy sessionStorage when duplicating a tab).
  const suffix=globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
  const recoveryId='recovery:'+suffix;
  let stores,backend='memory',last=0;
  let pending=Promise.resolve();
  function run(action){
    const next=pending.then(async()=>{
      if(!stores){stores=await sources();backend=stores[0].name;}
      return action();
    });
    pending=next.catch(()=>{});
    return next;
  }
  async function index(){
    const found=new Map();
    for(const store of stores){
      let entries;
      try{entries=await store.list();}catch{continue;}
      for(const entry of entries){
        if(typeof entry?.id!=='string'||typeof entry.name!=='string'||typeof entry.recovery!=='boolean'||
          !Number.isFinite(entry.updated))continue;
        try{validateSize(entry.size);}catch{continue;}
        const prior=found.get(entry.id);
        if(!prior||prior.entry.updated<entry.updated)found.set(entry.id,{entry,store});
      }
    }
    return [...found.values()].sort((a,b)=>newest(a.entry,b.entry));
  }
  async function remove(id){
    // A backend that disallows even reading its keys must not prevent a
    // session-only entry being removed from the fallback store.
    for(const store of stores){
      let entries;
      try{entries=await store.list();}catch{continue;}
      if(entries.some(row=>row.id===id))await store.remove(id);
    }
    return backend;
  }
  async function write(doc,recovery){
    const text=encodeProject(doc);
    const id=recovery?recoveryId:'recent:'+doc.name;
    last=Math.max(Date.now(),last+1);
    const entry={id,name:doc.name,size:[...doc.size],updated:last,recovery};
    for(const store of stores){
      try{await store.put(entry,text);}catch{continue;}
      backend=store.name;
      if(!recovery){
        const recent=(await store.list()).filter(row=>!row.recovery).sort(newest);
        for(const row of recent.slice(recentLimit))await store.remove(row.id);
      }
      return backend;
    }
    throw Error('Could not store this project.');
  }
  async function read(row){
    if(!row)return null;
    const text=await row.store.read(row.entry.id);
    return text===undefined?null:decodeProject(text);
  }
  return {
    recoveryId,get backend(){return backend;},
    list:()=>run(async()=>{
      let recent=0;
      return (await index()).map(row=>row.entry).filter(entry=>entry.recovery||++recent<=recentLimit);
    }),
    read:id=>run(async()=>read((await index()).find(row=>row.entry.id===id))),
    remember:doc=>run(()=>write(doc,false)),
    autosave:doc=>run(()=>write(doc,true)),
    recover:()=>run(async()=>{
      const row=(await index()).find(row=>row.entry.recovery);
      const doc=await read(row);
      return doc?{...row.entry,doc}:null;
    }),
    clearRecovery:()=>run(()=>remove(recoveryId)),
    remove:id=>run(()=>remove(id)),
    clearRecent:()=>run(async()=>{
      for(const {entry} of await index())if(!entry.recovery)await remove(entry.id);
      return backend;
    })
  };
}
