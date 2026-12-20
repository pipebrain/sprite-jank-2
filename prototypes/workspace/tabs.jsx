import React,{useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {
  PanelsTopLeft,Scan,LayoutGrid,PanelRight,Plus,ChevronDown,Copy,Pencil,Trash2,
  ArrowLeft,ArrowRight,RotateCcw,HardDrive,TriangleAlert
} from 'lucide-react';
import {Dialog,IconButton} from './studio.jsx';
import {Session} from './panels.jsx';
import {templates,suggestName} from './layout.js';

const icons={layout:PanelRight,reconstruction:PanelsTopLeft,quad:LayoutGrid,single:Scan};
const descriptions={
  layout:'Model, tools, properties and history',
  reconstruction:'Reference images, editing and alignment',
  quad:'Orbit, front, side and top views',
  single:'One full-size 3D viewport'
};

export function WorkspaceTabs(){
  const {desk,popup,run}=useContext(Session);
  const list=useRef(),drag=useRef(null);
  const [over,setOver]=useState(null);
  const {active,items}=desk;
  const index=items.indexOf(desk.current);
  useLayoutEffect(()=>{
    list.current.querySelector('.current')?.scrollIntoView({block:'nearest',inline:'nearest'});
  },[active,index,desk.current.name]);

  function options(e,id){
    e.preventDefault();
    desk.switchTo(id);
    const i=items.indexOf(desk.current);
    popup(e,[
      ['Rename workspace',Pencil,()=>run('workspace.rename')],
      ['Duplicate workspace',Copy,()=>run('workspace.duplicate')],
      null,['Move left',ArrowLeft,()=>desk.move(id,i-1),i===0],
      ['Move right',ArrowRight,()=>desk.move(id,i+1),i===items.length-1],
      null,['Reset to template',RotateCcw,()=>run('workspace.reset')],
      ['Delete workspace',Trash2,()=>run('workspace.delete'),items.length===1]
    ]);
  }
  function keys(e,i){
    const next={ArrowLeft:(i+items.length-1)%items.length,ArrowRight:(i+1)%items.length,Home:0,End:items.length-1}[e.key];
    if(next===undefined)return;
    e.stopPropagation();
    e.preventDefault();
    run('workspace.switch',items[next].name);
    list.current.querySelectorAll('[role=tab]')[next]?.focus();
  }
  function endDrag(){drag.current=null;setOver(null);}
  return <div className="workspace-strip">
    <div ref={list} className="workspace-tabs" role="tablist" aria-label="Workspaces"
      onWheel={e=>{if(!e.deltaX&&!e.ctrlKey)list.current.scrollLeft+=e.deltaY;}}>
      {items.map(({id,name,template},i)=>{
        const Icon=icons[template],selected=id===active;
        return <div className={'workspace-entry'+(selected?' current':'')+(over===id?' drop':'')} key={id}
          onDragOver={e=>{
            if(!drag.current)return;
            e.preventDefault();
            setOver(id);
          }}
          onDrop={e=>{
            if(!drag.current)return;
            e.preventDefault();
            desk.move(drag.current,i);
            endDrag();
          }}>
          <button role="tab" aria-selected={selected} tabIndex={selected?0:-1} draggable
            title={name+' · Double-click to rename · Drag to reorder'}
            onKeyDown={e=>keys(e,i)} onClick={()=>{if(!selected)run('workspace.switch',name);}}
            onDoubleClick={()=>run('workspace.rename')} onContextMenu={e=>options(e,id)}
            onDragStart={e=>{
              drag.current=id;
              e.dataTransfer.effectAllowed='move';
              e.dataTransfer.setData('text/plain',name);
            }}
            onDragEnd={endDrag}>
            <Icon/><span>{name}</span>
          </button>
          {selected&&<IconButton icon={ChevronDown} label="Workspace options" aria-haspopup="menu"
            onClick={e=>options(e,id)}/>}
        </div>;
      })}
    </div>
    <IconButton icon={Plus} label="New workspace" onClick={()=>run('workspace.new')}/>
    <span className={'storage-state'+(desk.temporary?' warning':'')} role="status"
      title={desk.temporary?'Local storage unavailable. Layouts will be lost on reload.':'Export JSON to keep a copy of model edits.'}>
      {desk.temporary?<><TriangleAlert/><span>Session layouts only</span></>:<><HardDrive/>Layouts saved locally</>}
    </span>
  </div>;
}

const forms={
  create:['New workspace','Create'],rename:['Rename workspace','Rename'],
  duplicate:['Duplicate workspace','Duplicate'],delete:['Delete workspace','Delete'],
  reset:['Reset workspace','Reset']
};
export function WorkspaceDialog({action,dismiss}){
  const {desk}=useContext(Session);
  const {current,items}=desk;
  const [template,setTemplate]=useState(current.template);
  const [draft,setDraft]=useState(action==='rename'?current.name:suggestName(items,
    action==='create'?templates[template]:current.name.slice(0,27)+' copy'));
  const [edited,mark]=useState(false);
  const name=draft.trim(),field=useRef();
  const [heading,submit]=forms[action];
  const needsName=['create','rename','duplicate'].includes(action);
  // Wait for the shared dialog to open before selecting the suggested name.
  useEffect(()=>{field.current?.focus();},[]);
  const taken=items.some(t=>(action!=='rename'||t.id!==current.id)&&t.name.toLowerCase()===name.toLowerCase());
  const error=needsName&&(!name?'Enter a workspace name.':taken?'That name is in use. Choose another.':'');
  function save(e){
    e.preventDefault();
    if(error)return;
    if(action==='delete')desk.remove();
    else if(action==='reset')desk.reset();
    else if(action==='rename')desk.rename(name);
    else desk.create(name,template,action==='duplicate');
    dismiss();
  }
  return <Dialog title={heading} dismiss={dismiss}>
    <form onSubmit={save} className="workspace-form">
      <div className="bodytext">
        {needsName&&<label>Workspace name<input name="layoutName" value={draft}
          maxLength="32" ref={field} onFocus={()=>field.current.select()}
          onChange={e=>{mark(true);setDraft(e.target.value);}}/></label>}
        {error&&<p role="alert">{error}</p>}
        {action==='create'&&<fieldset><legend>Start from a template</legend>
          {Object.entries(templates).map(([id,label])=>{
            const Icon=icons[id];
            return <label key={id}>
              <input type="radio" name="template" value={id} checked={id===template} onChange={()=>{
                setTemplate(id);
                if(!edited)setDraft(suggestName(items,label));
              }}/>
              <Icon size={17}/><span>{label}<small>{descriptions[id]}</small></span>
            </label>;
          })}
        </fieldset>}
        {action==='duplicate'&&<p>Copy the panels, cameras and links in <b>{current.name}</b>. Both workspaces edit the same model.</p>}
        {action==='delete'&&<p>Delete the saved layout for <b>{current.name}</b>? Your model and edit history will stay open.</p>}
        {action==='reset'&&<p>Replace the panels and cameras in <b>{current.name}</b> with the <b>{templates[template]}</b> template? Your model and edit history will stay open.</p>}
      </div>
      <footer><button type="button" onClick={dismiss}>Cancel</button>
        <button className="primary" type="submit" disabled={!!error}>{submit}</button>
      </footer>
    </form>
  </Dialog>;
}
