import React,{useState} from 'react';
import {PanelsTopLeft,Keyboard,HardDrive,Search,RotateCcw,Download,Box,AlertTriangle} from 'lucide-react';
import {Dialog} from './studio.jsx';
import {Controls,controlRows,useControlDraft} from './controls.jsx';
import './settings.css';

export const interfaceDefaults=Object.freeze({
  status:true,exportButton:false,searchButton:false,historyButtons:false
});
const defaults={...interfaceDefaults,contextMenus:false};
const key='spritejank.preferences.v1';

function merge(prefs,changes){
  const next={...prefs};
  for(const field of Object.keys(defaults)){
    if(typeof changes?.[field]==='boolean')next[field]=changes[field];
  }
  return next;
}
function read(){
  try{
    return {prefs:merge(defaults,JSON.parse(localStorage.getItem(key))),temporary:false};
  }catch{return {prefs:defaults,temporary:true};}
}
export function usePreferences(){
  const [state,setState]=useState(read);
  function updatePrefs(changes){
    const prefs=merge(state.prefs,changes);
    let temporary=false;
    try{localStorage.setItem(key,JSON.stringify(prefs));}catch{temporary=true;}
    setState({prefs,temporary});
  }
  return {...state,updatePrefs};
}

const categories=[
  ['interface','Interface',PanelsTopLeft],['controls','Controls',Keyboard],['storage','Storage',HardDrive]
];
const options=[
  ['status','Status bar','Show model dimensions, voxel count and edit status below the workspace.'],
  ['exportButton','Export button','Add Export JSON to the top bar. Export is always available in File.'],
  ['searchButton','Search button','Add a button to search commands and open the command line.'],
  ['historyButtons','Undo and redo buttons','Show editing history controls in the top bar.'],
  ['contextMenus','Right-click menus','Open context menus on workspace tabs and the canvas. An assigned right mouse button takes priority on the canvas.']
];
const storageInfo=[
  ['Workspace layouts',PanelsTopLeft,'This browser keeps your workspace tabs, panels, cameras and preferences when local storage is available. Clearing site data can remove them.'],
  ['Model snapshots',Box,'Model edits, imported images and undo history last for this session. Use File → Export JSON to download a model snapshot before reloading.'],
  ['Control profiles',Keyboard,'A profile file contains device settings and command bindings. Use Import profile in Controls to add a copy. Export downloads the current draft, including unapplied changes.']
];

function Interface({rows,prefs,change}){
  return <div className="settings-page">
    <div className="settings-heading">
      <h3>Interface</h3>
      <button className="secondary" onClick={()=>change(defaults)}><RotateCcw/>Restore defaults</button>
    </div>
    {rows.map(([field,label,hint])=><label className="setting-option" key={field}>
      <span><strong>{label}</strong><span id={'hint-'+field}>{hint}</span></span>
      <input type="checkbox" checked={prefs[field]} aria-label={label} aria-describedby={'hint-'+field}
        onChange={e=>change({[field]:e.target.checked})}/>
    </label>)}
  </div>;
}
function Storage({rows,controls}){
  return <div className="settings-page">
    <div className="settings-heading"><h3>Storage</h3></div>
    {rows.map(([title,Icon,text])=><section className="setting-storage" key={title}>
      <Icon/>
      <div><strong>{title}</strong><p>{text}</p>
        {Icon===Keyboard&&<button className="secondary" onClick={controls.exportProfile}><Download/>Export profile</button>}
      </div>
    </section>)}
  </div>;
}

export function Settings({controls,commands,prefs,updatePrefs,temporary,initial='interface',dismiss}){
  const [category,select]=useState(initial);
  const [filter,search]=useState('');
  const [changes,change]=useState({});
  const [action,edit]=useState(null);
  const draft=useControlDraft(controls);
  const query=filter.toLowerCase().trim();
  const matches=(section,title,text)=>(section+' '+title+' '+text).toLowerCase().replaceAll('-',' ')
    .includes(query.replaceAll('-',' '));
  const fields=options.filter(([,title,text])=>matches('interface',title,text));
  const storage=storageInfo.filter(([title,,text])=>matches('storage',title,text));
  const inputs=controlRows(commands,draft.profile,query);
  const results={interface:fields.length,controls:inputs.rows.length,storage:storage.length};
  const active=action?'controls':results[category]?category:categories.find(([id])=>results[id])?.[0];
  function apply(){
    if(Object.keys(changes).length)updatePrefs(changes);
    draft.apply();
    dismiss();
  }
  return <Dialog title="Settings" dismiss={action?()=>edit(null):dismiss}>
    <div className={'settings-body'+(action?' editing':'')}>
      {!action&&<nav aria-label="Settings categories">
        <label className="settings-search">
          <Search/><input type="search" aria-label="Search settings" placeholder="Search settings" value={filter}
            onChange={e=>search(e.target.value)}/>
        </label>
        <div>{categories.map(([id,label,Icon])=>
          <button key={id} aria-current={id===active?'page':undefined} disabled={!results[id]}
            onClick={()=>select(id)}><Icon/>{label}</button>)}
        </div>
      </nav>}
      <div className="settings-content">
        {active==='interface'&&<Interface prefs={{...prefs,...changes}} rows={fields}
          change={patch=>change(previous=>({...previous,...patch}))}/>}
        {active==='storage'&&<Storage rows={storage} controls={draft}/>}
        {active==='controls'&&<Controls controls={draft} results={inputs} action={action} setAction={edit}/>}
        {!active&&<div className="settings-empty">
          <p role="status">No matching settings or commands.</p>
          <button className="secondary" onClick={()=>search('')}>Clear search</button>
        </div>}
      </div>
    </div>
    {!action&&<footer>
      {temporary||controls.temporary?
        <span className="settings-warning" role="status"><AlertTriangle/>Some changes may last only for this session.</span>:
        <span className="settings-hint">Applies to all workspaces</span>}
      <button onClick={dismiss}>Cancel</button>
      <button className="primary" onClick={apply}>Apply</button>
    </footer>}
  </Dialog>;
}
