import React,{useEffect,useRef,useState} from 'react';
import {Search,ChevronRight,Star,X,SquareTerminal,Settings2,CornerDownLeft,Trash2,Play,Clock3,Box,ChevronsUp} from 'lucide-react';
import {IconButton} from './studio.jsx';
import {parseLine,searchCommands} from './commands.js';
import {activeView} from './use-commands.js';
import {title} from './layout.js';
import './omnibar.css';

const recommended=['tool.add','brush.size','view.front','cursor.set','mirror.x','controls.open','workspace.new'];
export function Omnibar({session}){
  const ref=useRef();
  useEffect(()=>{
    const node=ref.current;
    node.showModal();
    node.querySelector('input').focus();
    return ()=>node.close();
  },[]);
  const close=()=>session.dialog(current=>current==='commands'?null:current);
  return <dialog ref={ref} className="omnibar" aria-label="Omnibar" onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target===ref.current)close();}}>
    <CommandLine session={session} close={close}/>
  </dialog>;
}

export function CommandLine({session:s,close}){
  const [section,change]=useState('Commands'),[query,setQuery]=useState(''),[index,highlight]=useState(0);
  const [error,report]=useState(''),[selected,select]=useState([]),[name,rename]=useState('');
  const input=useRef(),list=useRef(),recall=useRef(-1);
  const {commands,entries,stars,shortcut,desk,macros}=s;
  const target=close?s.target:activeView(desk);
  const angle=desk.cameras[target]?.view||'Orbit';
  const parsed=query.trim()?parseLine(commands,query):null;
  const macroSearch=query.startsWith('@');
  const saved=macros.filter(m=>m.name.toLowerCase().includes(query.slice(1).toLowerCase()));
  const matches=searchCommands(commands,query);
  let results;
  if(macroSearch)results=saved;
  else if(parsed)results=[parsed.command,...matches.filter(c=>c!==parsed.command)];
  else if(query.trim())results=matches;
  else{
    const ids=[...new Set([...stars,...entries.slice(0,5).map(e=>e.command),...recommended])];
    results=matches.sort((a,b)=>(ids.includes(a.id)?ids.indexOf(a.id):100)-(ids.includes(b.id)?ids.indexOf(b.id):100));
  }
  const active=results[index]||results[0];
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  },[index,query,section]);
  function fill(value,fromHistory=false){
    setQuery(value);highlight(0);report('');
    if(!fromHistory)recall.current=-1;
    input.current?.focus();
  }
  function switchTo(next){
    change(next);fill('');select([]);rename('');
  }
  function result(c){
    if(!c)return report('No command selected.');
    if(c.lines){
      close?.();
      s.play(c,target);
      fill('');return;
    }
    const parsedHere=parsed?.command===c?parsed:null;
    if(parsedHere?.error)return report(parsedHere.error);
    if(c.args&&(!parsedHere||parsedHere.missing)&&!c.defaults)return fill(c.syntax+' ');
    const output=s.runAt(target,c.id,...(parsedHere?.args||[]));
    if(!output.ok)return report(output.error);
    fill('');
    close?.();
  }
  function keys(e){
    if(e.isComposing)return;
    if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();fill('');return;}
    if(e.key==='Enter'){
      e.preventDefault();
      if(query.trim()||index>0)result(active);
      return;
    }
    if(e.key==='Tab'&&query&&!e.shiftKey&&active){
      const value=active.lines?'@'+active.name:active.syntax+(active.args?' ':'');
      if(value!==query&&!parsed?.args?.length){e.preventDefault();fill(value);}
      return;
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    e.preventDefault();
    const up=e.key==='ArrowUp';
    if(entries.length&&((up&&!query&&index===0)||recall.current>=0)){
      recall.current=Math.max(-1,Math.min(entries.length-1,recall.current+(up?1:-1)));
      fill(entries[recall.current]?.line||'',true);
    }else if(results.length)highlight((index+(up?-1:1)+results.length)%results.length);
  }
  function save(){
    const lines=entries.filter(e=>selected.includes(e.number)).reverse().map(e=>e.line);
    const problem=s.addMacro(name,lines);
    if(problem)report(problem);
    else switchTo('Macros');
  }
  const currentError=error||parsed?.error;
  return <div className={'command-ui'+(close?' overlay':' docked')}>
    <div className="command-top">
      <div className="command-target"><Box/>{target?title(target)+' · '+angle:'Workspace'}</div>
      {close&&!s.compact&&<IconButton label="Dock command line" icon={SquareTerminal} onClick={()=>result(commands.find(c=>c.id==='panel.console'))}/>}
      <IconButton label="Open control preferences" icon={Settings2} onClick={()=>s.dialog('controls')}/>
      {close&&<IconButton label="Close omnibar" icon={X} onClick={close}/>}
    </div>
    <div className="command-sections">
      {['Commands','History','Macros'].map(tab=><button key={tab} aria-pressed={section===tab} onClick={()=>switchTo(tab)}>
        {tab}{tab==='History'&&entries.length>0?' ('+entries.length+')':''}</button>)}
    </div>
    {section==='Commands'&&<>
      <div className="command-search">
        {query?<ChevronRight/>:<Search/>}
        <input ref={input} autoComplete="off" spellCheck={false} aria-label="Search or type a command"
          placeholder="Search or type a command…" value={query} onKeyDown={keys} onChange={e=>fill(e.target.value)}/>
        {query&&<IconButton icon={X} label="Clear command" onClick={()=>fill('')}/>}
        <IconButton label="Run command" icon={CornerDownLeft} onClick={()=>result(active)}/>
      </div>
      {parsed?.command.args&&<div className="command-hint">
        <code>{parsed.command.syntax} {parsed.command.args}</code>
        {parsed.command.example&&<button onClick={()=>fill(parsed.command.example)}>Try {parsed.command.example}</button>}
      </div>}
      <div className="command-list" ref={list} role="listbox" aria-label="Available commands">
        {!results.length&&<p>{macroSearch?'No matching macro. Save commands from History.':'No matching command. Try “brush”, “view” or “cursor”.'}</p>}
        {results.map((c,i)=>{
          if(c.lines)return <button key={c.name} role="option" aria-selected={active===c} onClick={()=>result(c)}><Play/>@{c.name}</button>;
          const reason=s.reason(c,target),Icon=c.icon;
          return <div key={c.id} className="command-row">
            <button role="option" aria-selected={active===c} aria-disabled={!!reason}
              onMouseMove={()=>{if(index!==i)highlight(i);}} onClick={()=>result(c)}>
              <Icon/><span><strong>{c.label}</strong><small>{reason||c.description}</small></span>
              <code>{c.syntax}</code>{shortcut(c.id)&&<kbd>{shortcut(c.id)}</kbd>}
            </button>
            <IconButton label={(stars.includes(c.id)?'Unstar ':'Star ')+c.label} icon={Star}
              active={stars.includes(c.id)} onClick={()=>s.toggleStar(c.id)}/>
          </div>;
        })}
      </div>
    </>}
    {section==='History'&&<>
      <div className="command-list">
        {!entries.length&&<p>Use a tool or change a view. Its command will appear here.</p>}
        {entries.map(e=><div key={e.number} className="command-item">
          <input type="checkbox" disabled={!e.replay} aria-label={'Record '+e.line} checked={selected.includes(e.number)}
            onChange={()=>select(old=>old.includes(e.number)?old.filter(n=>n!==e.number):[...old,e.number])}/>
          <button disabled={!e.replay} onClick={()=>{change('Commands');fill(e.line);}}><Clock3/><code>{e.line}</code></button>
          {e.view&&<small>{title(e.view)}</small>}
        </div>)}
      </div>
      {!!entries.length&&<div className="command-save">
        <input placeholder="Name this macro" aria-label="Macro name" maxLength="32" value={name} onChange={e=>rename(e.target.value)}/>
        <button className="secondary" disabled={!selected.length||!name.trim()} onClick={save}>Save ({selected.length})</button>
        <IconButton label="Clear command history" icon={Trash2} onClick={()=>{select([]);s.clearLog();}}/>
      </div>}
    </>}
    {section==='Macros'&&<div className="command-list">
      {!macros.length&&<p>Select commands in History to create a macro or a single-command alias. Type @ and its name to run it.</p>}
      {macros.map(m=><div className="command-item" key={m.name}>
        <button onClick={()=>result(m)}><Play/><span>@{m.name}<small>{m.lines.join(' → ')}</small></span></button>
        <IconButton label={'Delete macro '+m.name} icon={Trash2} onClick={()=>s.removeMacro(m.name)}/>
      </div>)}
    </div>}
    {currentError?<div className="command-error" role="alert">{currentError}</div>:
      <div className="command-foot">{section==='History'?'Select steps to replay in their original order. Model Undo is separate.':
        section==='Macros'?'Macros use the current model and targeted view. Esc stops playback.':
        <><ChevronsUp/> ↑ ↓ Navigate · Tab Complete · Enter Run · @ Macros</>}</div>}
  </div>;
}
