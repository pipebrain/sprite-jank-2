import React,{useMemo,useRef,useState} from 'react';
import {
  Plus,X,Copy,Pencil,Trash2,RotateCcw,Upload,Download,Keyboard,Mouse,Hand,Gamepad2,Check
} from 'lucide-react';
import {IconButton,save} from './studio.jsx';
import {
  keyGesture,display,deviceOf,keys,modifiers,devices,presets,compatible,bindable,
  validName,uniqueName,taken,encode,decode
} from './input-profiles.js';
import './controls.css';

export {keyGesture};
const storageKey='spritejank.controls.v1';
const icons={keyboard:Keyboard,mouse:Mouse,touch:Hand,gamepad:Gamepad2};

function load(ids,builtins){
  const custom=[];
  let active='Default',temporary=false;
  try{
    const data=JSON.parse(localStorage.getItem(storageKey));
    if(data?.version===1&&Array.isArray(data.profiles)){
      for(const record of data.profiles){
        try{
          const profile=decode(record,ids,builtins);
          if(!taken([...builtins,...custom],profile.name))custom.push(profile);
        }catch{/* A damaged entry must not hide the user's other profiles. */}
      }
      if([...builtins,...custom].some(p=>p.name===data.active))active=data.active;
    }
  }catch{temporary=true;}
  return {active,custom,temporary};
}

export function useControls(commands){
  // The command objects include live actions. Only their IDs affect dispatch.
  const signature=JSON.stringify(bindable(commands).map(c=>c.id));
  const ids=useMemo(()=>new Set(JSON.parse(signature)),[signature]);
  const builtins=useMemo(()=>presets(ids),[ids]);
  const [state,setState]=useState(()=>load(ids,builtins));
  return useMemo(()=>{
    const profile=[...builtins,...state.custom].find(p=>p.name===state.active);
    const enabled=device=>profile.devices[device]===true;
    const resolve=gesture=>{
      if(!enabled(deviceOf(gesture)))return;
      const id=profile.bindings[gesture];
      if(ids.has(id))return id;
    };
    const shortcuts=new Map();
    for(const gesture of Object.keys(profile.bindings)){
      const id=resolve(gesture);
      if(id&&!shortcuts.has(id))shortcuts.set(id,display(gesture));
    }
    function commit({active,custom}){
      let temporary=false;
      try{
        localStorage.setItem(storageKey,JSON.stringify({version:1,active,profiles:custom.map(encode)}));
      }catch{temporary=true;}
      setState({active,custom,temporary});
    }
    return {state,ids,builtins,commit,profile,temporary:state.temporary,enabled,resolve,
      shortcut:id=>shortcuts.get(id)||''};
  },[state,builtins,ids]);
}

// Settings owns the draft for its entire lifetime, including category switches.
// Never enable a device or change the live shortcut map before Apply.
export function useControlDraft(controls){
  const {builtins,ids}=controls;
  const [draft,setDraft]=useState(controls.state);
  const profiles=[...builtins,...draft.custom];
  const profile=profiles.find(p=>p.name===draft.active);
  const builtin=builtins.includes(profile);
  function select(active,custom=draft.custom){
    setDraft({active,custom});
  }
  function add(next){
    const name=uniqueName(profiles,next.name);
    select(name,[...draft.custom,{...next,name}]);
  }
  function update(changes){
    const next={...profile,...changes};
    if(builtin)add({...next,name:profile.name+' custom'});
    else select(next.name,draft.custom.map(p=>p===profile?next:p));
  }
  return {profiles,profile,builtins,builtin,select,update,add,
    enabled:device=>profile.devices[device]===true,
    apply:()=>{if(draft!==controls.state)controls.commit(draft);},
    remove:()=>select(profile.base,draft.custom.filter(p=>p!==profile)),
    reset:()=>update({...builtins.find(p=>p.name===profile.base),name:profile.name}),
    importProfile:data=>add(decode(data,ids,builtins)),
    exportProfile:()=>save('SpriteJank-controls.json',JSON.stringify(encode(profile),null,2)+'\n'),
    assign(gesture,id){
      const bindings={...profile.bindings};
      if(!id)delete bindings[gesture];
      else if(ids.has(id)&&compatible(id,gesture))bindings[gesture]=id;
      else return;
      update({bindings});
    }
  };
}

function BindingEditor({command,commands,controls,back}){
  const {id,label}=command;
  const choices=Object.entries(keys).map(([device,list])=>[device,list.filter(k=>compatible(id,k))])
    .filter(([,list])=>list.length);
  const [device,choose]=useState(choices[0][0]);
  const [key,setKey]=useState(device==='keyboard'?'':choices[0][1][0]);
  const [mods,setMods]=useState([]);
  const gesture=key&&[...mods,key].join('+');
  const owner=controls.profile.bindings[gesture];
  const assigned=commands.find(c=>c.id===owner);
  function record(e){
    if(e.key==='Tab'||e.key==='Escape')return;
    e.preventDefault();
    e.stopPropagation();
    const input=keyGesture(e);
    if(input){
      const parts=input.split('+');
      setKey(parts.pop());
      setMods(parts);
    }
  }
  return <>
    <div className="input-editor">
      <h3>Add binding for {label}</h3>
      <p>{command.description}</p>
      <div className="input-devices">
        {choices.map(([name,list])=>{
          const Icon=icons[name];
          return <button key={name} aria-pressed={device===name} onClick={()=>{
            choose(name);setMods([]);setKey(name==='keyboard'?'':list[0]);
          }}><Icon/>{devices[name]}</button>;
        })}
      </div>
      {device==='keyboard'&&<input readOnly autoFocus aria-label="Record shortcut" onKeyDown={record}
        placeholder="Press a shortcut or choose a key below" value={display(gesture)}/>}
      <label className="input-key">{device==='keyboard'?'Key':'Input'}
        <select value={key} onChange={e=>setKey(e.target.value)}>
          {!key&&<option value="">Choose a key</option>}
          {choices.find(([name])=>name===device)[1].map(k=><option key={k} value={k}>{display(k)}</option>)}
        </select>
      </label>
      {modifiers[device]&&<div className="input-modifiers">
        {modifiers[device].map(mod=><label key={mod}>
          <input type="checkbox" checked={mods.includes(mod)} onChange={e=>{
            setMods(modifiers[device].filter(m=>m===mod?e.target.checked:mods.includes(m)));
          }}/>{display(mod)}
        </label>)}
      </div>}
      {!controls.enabled(device)&&<p>Enable {devices[device]} in this profile to use the binding.</p>}
      {device==='gamepad'&&<p>Pad numbers use the browser’s gamepad button order. Each axis has a positive and negative direction.</p>}
      {device==='keyboard'&&<p>Ctrl on Windows and Linux matches Command on Mac. Some shortcuts are reserved by your browser or system.</p>}
      {assigned&&<p role="alert">{display(gesture)} {owner===id?'is already assigned here.':
        'runs '+assigned.label+'. Replacing it removes that binding from '+assigned.label+'.'}</p>}
    </div>
    <footer>
      <button onClick={back}>Cancel</button>
      <button className="primary" disabled={!gesture||owner===id} onClick={()=>{
        controls.assign(gesture,id);back();
      }}>{owner&&owner!==id?'Replace binding':'Assign'}</button>
    </footer>
  </>;
}

function ProfileEditor({action,controls,back}){
  const {profile,profiles}=controls;
  const [draft,edit]=useState(action==='Copy'?uniqueName(profiles,profile.name.slice(0,35)+' copy'):profile.name);
  const name=draft.trim();
  const needsName=action==='Copy'||action==='Rename';
  const conflict=taken(profiles.filter(p=>action!=='Rename'||p!==profile),name);
  const error=!validName(name)?'Enter a profile name.':conflict?'That name is already in use.':'';
  function submit(e){
    e.preventDefault();
    if(needsName&&error)return;
    if(action==='Copy')controls.add({...profile,name});
    if(action==='Rename')controls.update({name});
    if(action==='Delete')controls.remove();
    if(action==='Reset')controls.reset();
    back();
  }
  return <form onSubmit={submit}>
    <div className="input-editor">
      <h3>{action} profile</h3>
      {needsName?<label>Profile name<input autoFocus maxLength="40" value={draft}
        onFocus={e=>e.target.select()} onChange={e=>edit(e.target.value)}/></label>:
        <p>{action==='Reset'?'Replace the bindings and device settings in '+profile.name+' with the '+profile.base+' preset?':
          'Delete '+profile.name+' and return to the '+profile.base+' preset?'}</p>}
      {needsName&&error&&<p role="alert">{error}</p>}
    </div>
    <footer><button type="button" onClick={back}>Cancel</button>
      <button className="primary" disabled={needsName&&!!error}>{action}</button></footer>
  </form>;
}

export function controlRows(commands,profile,query){
  const available=bindable(commands);
  const bindings=new Map(available.map(c=>[c.id,[]]));
  for(const [gesture,id] of Object.entries(profile.bindings))bindings.get(id)?.push(gesture);
  const searchAll=['controls','input','profile','shortcut','binding','keyboard','mouse','touch','gamepad',
    'device','keymap',profile.name.toLowerCase()].some(term=>term.includes(query));
  const rows=searchAll?available:available.filter(c=>{
    const inputs=bindings.get(c.id);
    return [c.label,c.context,c.id,c.description,...inputs,...inputs.map(display)]
      .join(' ').toLowerCase().includes(query);
  });
  return {rows,available,bindings};
}

export function Controls({controls,results,action,setAction}){
  const {profile,builtin,builtins,profiles}=controls;
  const [context,scope]=useState('All commands');
  const [error,report]=useState('');
  const file=useRef(),list=useRef(),last=useRef();
  const {available,bindings}=results;
  const rows=results.rows.filter(c=>context==='All commands'||context===c.context);
  function edit(next){
    last.current=document.activeElement;
    setAction(next);report('');
  }
  function back(){
    setAction(null);
    requestAnimationFrame(()=>last.current?.focus({preventScroll:true}));
  }
  async function read(e){
    const input=e.target.files[0];
    e.target.value='';
    if(!input)return;
    try{
      if(input.size>128*1024)throw Error('Choose a profile smaller than 128 KB.');
      controls.importProfile(JSON.parse(await input.text()));
      report('');
    }catch(err){report(err instanceof SyntaxError?'Choose a valid JSON profile.':err.message);}
  }
  return <>
    <div className="input-settings" hidden={!!action}>
      <div className="input-toolbar">
        <select aria-label="Input profile" value={profile.name} onChange={e=>{controls.select(e.target.value);report('');}}>
          <optgroup label="Presets">{builtins.map(p=><option key={p.name}>{p.name}</option>)}</optgroup>
          {profiles.length>builtins.length&&<optgroup label="Custom">
            {profiles.slice(builtins.length).map(p=><option key={p.name}>{p.name}</option>)}
          </optgroup>}
        </select>
        <IconButton icon={Copy} label="Copy profile" onClick={()=>edit('Copy')}/>
        <IconButton icon={Pencil} label="Rename profile" disabled={builtin} onClick={()=>edit('Rename')}/>
        <IconButton icon={RotateCcw} label="Reset profile" disabled={builtin} onClick={()=>edit('Reset')}/>
        <IconButton icon={Trash2} label="Delete profile" disabled={builtin} onClick={()=>edit('Delete')}/>
        <input hidden type="file" ref={file} accept="application/json,.json" onChange={read}/>
        <IconButton icon={Upload} label="Import profile" onClick={()=>file.current.click()}/>
        <IconButton icon={Download} label="Export profile" onClick={controls.exportProfile}/>
      </div>
      {error&&<p role="alert">{error}</p>}
      <div className="input-devices">
        {Object.entries(devices).map(([device,name])=>{
          const Icon=icons[device],enabled=controls.enabled(device);
          return <button key={device} aria-pressed={enabled} onClick={()=>controls.update({
            devices:{...profile.devices,[device]:!enabled}
          })}><Icon/>{name}{enabled&&<Check/>}</button>;
        })}
      </div>
      <div className="input-filter">
        <p>{builtin?'Editing a preset creates a custom copy.':'Select a binding to remove it.'}</p>
        <select aria-label="Command context" value={context} onChange={e=>{scope(e.target.value);list.current.scrollTop=0;}}>
          {['All commands',...new Set(available.map(c=>c.context))].map(name=><option key={name}>{name}</option>)}
        </select>
      </div>
      <div className="input-rows" ref={list}>
        {!rows.length&&<p>No matching commands.</p>}
        {rows.map(c=><div className="input-row" key={c.id}>
          <div title={c.description}><strong>{c.label}</strong><small>{c.context}</small></div>
          <div className="input-bindings">
            {bindings.get(c.id).map(g=>{
              const label='Remove '+display(g)+' from '+c.label,device=deviceOf(g);
              const Icon=icons[device];
              return <button key={g} aria-label={label} title={label}
                className={controls.enabled(device)?'':'off'} onClick={()=>controls.assign(g,null)}>
                <Icon/>{display(g)}<X/>
              </button>;
            })}
            {!bindings.get(c.id).length&&<small>Unassigned</small>}
          </div>
          <IconButton icon={Plus} label={'Add binding for '+c.label} onClick={()=>edit(c)}/>
        </div>)}
      </div>
    </div>
    {typeof action==='string'?<ProfileEditor action={action} controls={controls} back={back}/>:
      action&&<BindingEditor command={action} commands={available} controls={controls} back={back}/>}
  </>;
}
