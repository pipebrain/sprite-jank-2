import React,{useState} from 'react';
import {PanelsTopLeft,Keyboard,HardDrive,Search,RotateCcw,Download,Box,AlertTriangle,
  PanelBottom,Terminal,Axis3D} from 'lucide-react';
import {Dialog} from './studio.jsx';
import {Controls,controlRows,useControlDraft} from './controls.jsx';
import './settings.css';
import './density.css';

export const interfaceDefaults=Object.freeze({
  status:true,exportButton:false,searchButton:false,historyButtons:false,density:'comfortable'
});
export const statusDefaults=Object.freeze({
  statusVoxels:true,statusTool:true,statusGhost:true,statusStorage:true,
  statusEngine:false,statusDimensions:false,statusEdits:false,statusColour:false,statusCursor:false,statusFps:false
});
export const viewportDefaults=Object.freeze({
  gizmoVisible:true,gizmoStyle:'hybrid',gizmoSize:'M',gizmoCorner:'top-right',gizmoOpacity:.85
});
const defaults={...interfaceDefaults,contextMenus:false,...statusDefaults,...viewportDefaults};
const key='spritejank.preferences.v1';
const choices={
  density:{comfortable:'Comfortable',compact:'Compact'},
  gizmoStyle:{hybrid:'Hybrid',axes:'Axes',cube:'Cube'},
  gizmoSize:{S:'S',M:'M',L:'L'},
  gizmoCorner:{'top-right':'Top right','top-left':'Top left','bottom-right':'Bottom right','bottom-left':'Bottom left'}
};

function validate(fields,raw){
  const result={};
  for(const field of Object.keys(fields)){
    const value=raw?.[field];
    const valid=choices[field]?typeof value==='string'&&Object.hasOwn(choices[field],value):
      field==='gizmoOpacity'?Number.isFinite(value)&&value>=.1&&value<=1:typeof value==='boolean';
    if(valid)result[field]=value;
  }
  return result;
}
export const viewportOverrides=raw=>validate(viewportDefaults,raw);
function read(){
  try{
    const saved=validate(defaults,JSON.parse(localStorage.getItem(key)));
    return {prefs:{...defaults,...saved},temporary:false};
  }catch{return {prefs:defaults,temporary:true};}
}
export function usePreferences(){
  const [state,setState]=useState(read);
  function updatePrefs(changes){
    const prefs={...state.prefs,...validate(defaults,changes)};
    let temporary=false;
    try{localStorage.setItem(key,JSON.stringify(prefs));}catch{temporary=true;}
    setState({prefs,temporary});
  }
  return {...state,updatePrefs};
}

const categories=[
  ['interface','Interface',PanelsTopLeft],['status','Status Bar',PanelBottom],['viewport','Viewport',Axis3D],
  ['commands','Commands',Terminal],['controls','Controls',Keyboard],['storage','Storage',HardDrive]
];
const options=[
  ['density','Interface density','Compact reduces spacing and toolbar sizes without switching workspace layouts.'],
  ['status','Status bar','Show the information strip below the workspace. Choose its fields in Status Bar.'],
  ['exportButton','Export button','Add Export JSON to the top bar. Export is always available in File.'],
  ['searchButton','Search button','Add a button to search commands and open the command line.'],
  ['historyButtons','Undo and redo buttons','Show editing history controls in the top bar.'],
  ['contextMenus','Right-click menus','Open context menus on workspace tabs and the canvas. An assigned right mouse button takes priority on the canvas.']
];
const statusOptions=[
  ['statusEngine','Engine status'],['statusDimensions','Model dimensions'],
  ['statusVoxels','Voxel count'],['statusEdits','Edited voxel count'],
  ['statusTool','Active tool'],['statusColour','Active colour'],
  ['statusGhost','Ghost voxel coordinates'],['statusCursor','3D cursor coordinates'],
  ['statusFps','FPS','Measure browser animation frames per second.'],['statusStorage','Storage state']
];
export const viewportOptions=[
  ['gizmoVisible','Show orientation gizmo','Use the gizmo to see and change the viewing angle.'],
  ['gizmoStyle','Gizmo style'],['gizmoSize','Gizmo size'],['gizmoCorner','Gizmo corner'],['gizmoOpacity','Gizmo opacity']
];
const placements=[
  ['quick','Quick','Open a temporary Command Line on demand.'],
  ['anchored','Anchored','Keep the Command Line below the editor, above the status bar.'],
  ['docked','Docked','Use a Command Line window that can be moved or grouped with other windows.']
];
const storageInfo=[
  ['Workspace layouts',PanelsTopLeft,'This browser keeps your workspace tabs, panels, cameras and preferences when local storage is available. Clearing site data can remove them.'],
  ['Model snapshots',Box,'File → Save stores voxels, edits, palette and reference images. Open Recent lists local snapshots and recovery copies when available. Clearing browser data removes local copies. Undo history lasts for this session.'],
  ['Control profiles',Keyboard,'A profile file contains device settings and command bindings. Use Import profile in Controls to add a copy. Export downloads the current draft, including unapplied changes.']
];

export function Options({title,rows,prefs,change,reset,children}){
  return <div className="settings-page">
    <div className="settings-heading">
      <h3>{title}</h3>
      <button className="secondary" onClick={()=>change(reset)}><RotateCcw/>Restore defaults</button>
    </div>
    {children}
    {rows.map(([field,label,hint])=><label className="setting-option" key={field}>
      <span><strong>{label}</strong>{hint&&<span id={'hint-'+field}>{hint}</span>}</span>
      {choices[field]?<select aria-label={label} value={prefs[field]} onChange={e=>change({[field]:e.target.value})}>
        {Object.entries(choices[field]).map(([key,text])=><option key={key} value={key}>{text}</option>)}
      </select>:field==='gizmoOpacity'?<span className="setting-slider">
        <input type="range" aria-label={label} min={10} max={100} step={1} value={Math.round(prefs[field]*100)}
          onChange={e=>change({[field]:e.target.valueAsNumber/100})}/>
        <output>{Math.round(prefs[field]*100)}%</output>
      </span>:<input type="checkbox" checked={prefs[field]} aria-label={label}
        aria-describedby={hint?'hint-'+field:undefined} onChange={e=>change({[field]:e.target.checked})}/>}
    </label>)}
  </div>;
}
function Commands({mode,select}){
  return <div className="settings-page">
    <div className="settings-heading"><h3>Commands</h3></div>
    <fieldset className="settings-placements">
      <legend>Command Line placement</legend>
      {placements.map(([id,label,hint])=><label key={id} className="setting-option">
        <span><strong>{label}</strong><span>{hint}</span></span>
        <input type="radio" name="placement" value={id} checked={mode===id} aria-label={label}
          onChange={()=>select(id)}/>
      </label>)}
    </fieldset>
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

export function Settings({controls,commands,prefs,updatePrefs,temporary,initial='interface',dismiss,
  commandMode='quick',setCommandMode}){
  const [category,select]=useState(initial);
  const [mode,setMode]=useState(commandMode);
  const [filter,search]=useState('');
  const [changes,change]=useState({});
  const [action,edit]=useState(null);
  const draft=useControlDraft(controls);
  const query=filter.toLowerCase().trim();
  const matches=(section,title,text)=>(section+' '+title+' '+text).toLowerCase().replaceAll('-',' ')
    .includes(query.replaceAll('-',' '));
  const fields=(section,rows)=>rows.filter(([field,title,text=''])=>
    matches(section,title,[text,...Object.values(choices[field]||{})].join(' ')));
  const ui=fields('interface',options),status=fields('status bar',statusOptions);
  const viewport=fields('viewport',viewportOptions),placement=fields('commands command line placement',placements);
  const storage=storageInfo.filter(([title,,text])=>matches('storage',title,text));
  const inputs=controlRows(commands,draft.profile,query);
  const results={interface:ui.length,status:status.length,viewport:viewport.length,
    commands:placement.length,controls:inputs.rows.length,storage:storage.length};
  const active=action?'controls':results[category]?category:categories.find(([id])=>results[id])?.[0];
  const form={prefs:{...prefs,...changes},change:patch=>change(previous=>({...previous,...patch}))};
  function apply(){
    if(Object.keys(changes).length)updatePrefs(changes);
    draft.apply();
    if(mode!==commandMode)setCommandMode(mode);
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
      <div className="settings-content" key={active} data-category={active}>
        {active==='interface'&&<Options {...form} title="Interface" rows={ui} reset={{...interfaceDefaults,contextMenus:false}}/>}
        {active==='status'&&<Options {...form} title="Status Bar" rows={status} reset={statusDefaults}>
          <p className="settings-note">{form.prefs.status?'Critical warnings remain visible when fields are hidden.':
            'The status bar is hidden. Enable it under Interface.'}</p>
        </Options>}
        {active==='viewport'&&<Options {...form} title="Viewport" rows={viewport} reset={viewportDefaults}>
          <p className="settings-note">These defaults apply to viewports without a local override.</p>
        </Options>}
        {active==='commands'&&<Commands mode={mode} select={setMode}/>}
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
        <span className="settings-hint">{active==='commands'||mode!==commandMode?
          'Command Line placement applies to this workspace.':'Applies to all workspaces'}</span>}
      <button onClick={dismiss}>Cancel</button>
      <button className="primary" onClick={apply}>Apply</button>
    </footer>}
  </Dialog>;
}
