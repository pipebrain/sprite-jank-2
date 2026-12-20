import React,{useEffect,useRef,useState} from 'react';
import {Search,ChevronRight,Star,X,SquareTerminal,Settings2,CornerDownLeft,Trash2,Play,Clock3,Box,ChevronsUp,ListChecks} from 'lucide-react';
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

function matchingMacros(macros,text){
  const query=text.trim().replace(/^@/,'').toLowerCase();
  const exact=m=>m.name.toLowerCase()===query;
  return macros.filter(m=>m.name.toLowerCase().includes(query))
    .sort((a,b)=>Number(exact(b))-Number(exact(a)));
}

export function CommandLine({session:s,close}){
  const [query,setQuery]=useState(close?s.initialLine:''),[index,highlight]=useState(0);
  const [error,report]=useState('');
  const input=useRef(),list=useRef(),recall=useRef(-1);
  const {commands,entries,stars,shortcut,desk,macros}=s;
  const target=close?s.target:activeView(desk);
  const angle=desk.cameras[target]?.view||'Orbit';
  const parsed=query.trim()?parseLine(commands,query):null;
  const macroSearch=query.startsWith('@');
  const matches=searchCommands(commands,query);
  let results;
  if(macroSearch)results=matchingMacros(macros,query);
  else if(parsed)results=[parsed.command,...matches.filter(c=>c!==parsed.command)];
  else if(query.trim())results=matches;
  else{
    const ids=[...new Set([...stars,...entries.slice(0,5).map(e=>e.command),...recommended])];
    results=matches.sort((a,b)=>(ids.includes(a.id)?ids.indexOf(a.id):100)-(ids.includes(b.id)?ids.indexOf(b.id):100));
  }
  const active=results[index]||results[0];
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  },[index,query]);
  function fill(value,fromHistory=false){
    setQuery(value);highlight(0);report('');
    if(!fromHistory)recall.current=-1;
    input.current?.focus();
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
  const currentError=error||parsed?.error;
  return <div className={'command-ui'+(close?' overlay':' docked')}>
    <div className="command-top">
      <div className="command-target"><Box/>{target?title(target)+' · '+angle:'Workspace'}</div>
      {close&&!s.compact&&<IconButton label="Dock command line" icon={SquareTerminal} onClick={()=>result(commands.find(c=>c.id==='panel.console'))}/>}
      <IconButton label="Open Controls in Settings" icon={Settings2} onClick={()=>s.dialog('controls')}/>
      {close&&<IconButton label="Close omnibar" icon={X} onClick={close}/>}
    </div>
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
      {!results.length&&<p>{macroSearch?'No matching macro. Save steps in Command History.':'No matching command. Try “brush”, “view” or “cursor”.'}</p>}
      {results.map((c,i)=>{
        if(c.lines)return <button key={c.name} role="option" aria-selected={active===c} onMouseMove={()=>highlight(i)} onClick={()=>result(c)}><Play/>@{c.name}</button>;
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
    {currentError?<div className="command-error" role="alert">{currentError}</div>:
      <div className="command-foot"><ChevronsUp/> ↑ ↓ Navigate · Tab Complete · Enter Run · @ Macros</div>}
  </div>;
}

export function CommandHistory({session:s}){
  const [name,rename]=useState(''),[error,report]=useState('');
  const selected=s.entries.filter(e=>e.selected&&e.replay);
  function save(e){
    e.preventDefault();
    // The log is newest first. Selection order must not change playback.
    const problem=s.addMacro(name,selected.map(entry=>entry.line).reverse());
    report(problem||'');
    if(!problem)rename('');
  }
  function recall(entry){
    const target=s.desk.renderers.get(entry.view)?.isVisible()?entry.view:activeView(s.desk);
    s.openBar(target,entry.line);
  }
  return <div className="command-ui command-history" role="region" aria-label="Command History">
    <div className="command-panel-head">
      <span>{selected.length?selected.length+' selected':'Select steps for a macro'}</span>
      {!!selected.length&&<form className="command-save" onSubmit={save}>
        <small>Runs oldest to newest.</small>
        <input placeholder="Macro name" aria-label="Macro name" maxLength="32" value={name}
          onChange={e=>{rename(e.target.value);report('');}}/>
        <button className="secondary" disabled={!name.trim()}>Save as macro</button>
        {error&&<span role="alert">{error}</span>}
      </form>}
      <IconButton icon={ListChecks} label="Open Macros" onClick={()=>s.run('panel.macros')}/>
      <IconButton icon={Trash2} label="Clear command history" disabled={!s.entries.length}
        onClick={()=>{s.clearLog();rename('');report('');}}/>
    </div>
    <div className="command-list">
      {!s.entries.length&&<p>Use a tool or change a view to record a command.</p>}
      {s.entries.map(entry=><div key={entry.number} className="command-item">
        <input type="checkbox" disabled={!entry.replay} aria-label={'Record '+entry.line}
          checked={!!entry.selected} onChange={()=>{s.toggleRecord(entry.number);report('');}}/>
        <button disabled={!entry.replay} aria-label={'Recall '+entry.line} title="Review in command search"
          onClick={()=>recall(entry)}><code>{entry.line}</code></button>
        {entry.view&&<small>{title(entry.view)}</small>}
      </div>)}
    </div>
  </div>;
}

export function Macros({session:s}){
  const [query,filter]=useState(''),[index,highlight]=useState(0);
  const list=useRef();
  const results=matchingMacros(s.macros,query);
  const current=results[index]||results[0];
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  },[query,index]);
  function play(macro){
    if(macro&&!s.playing)s.play(macro,activeView(s.desk));
  }
  function search(value){filter(value);highlight(0);}
  function keys(e){
    if(e.isComposing||s.playing)return;
    if(e.key==='Enter')play(current);
    else if(e.key==='Escape')search('');
    else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      if(results.length)highlight((index+(e.key==='ArrowUp'?-1:1)+results.length)%results.length);
    }else return;
    e.preventDefault();
  }
  return <div className="command-ui macro-panel" role="region" aria-label="Macros">
    <div className="command-panel-head">
      <div className="command-search">
        <Search/><input type="search" aria-label="Filter macros" placeholder="Filter macros…"
          value={query} onKeyDown={keys} onChange={e=>search(e.target.value)}/>
      </div>
      <IconButton icon={Clock3} label="Open Command History" onClick={()=>s.run('panel.commandHistory')}/>
    </div>
    <div className="command-list" ref={list}>
      {!s.macros.length?<p>Select steps in Command History to save a macro. Type @ in command search to run it.</p>:
        !results.length&&<p>No matching macros.</p>}
      <div role="listbox" aria-label="Saved macros">
        {results.map((m,i)=><div className="command-item" key={m.name}>
          <button role="option" aria-selected={current===m} disabled={s.playing} onFocus={()=>highlight(i)} onClick={()=>play(m)}
            aria-label={'Run macro '+m.name} title={m.lines.join(' → ')}>
            <Play/><span>@{m.name}<small>{m.lines.join(' → ')}</small></span>
          </button>
          <IconButton label={'Delete macro '+m.name} icon={Trash2} disabled={s.playing}
            onClick={()=>{s.removeMacro(m.name);highlight(0);}}/>
        </div>)}
      </div>
    </div>
    {s.playing&&<div className="command-foot">Press Esc to stop playback.</div>}
  </div>;
}
