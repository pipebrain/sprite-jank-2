import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Search,ChevronRight,Star,X,SquareTerminal,CornerDownLeft,Trash2,Play,Clock3,ListChecks,
  Ellipsis,PanelBottom,PanelsTopLeft,Check,ChevronDown
} from 'lucide-react';
import {IconButton} from './studio.jsx';
import {cameraLabels,parseLine,searchCommands} from './commands.js';
import {title} from './layout.js';
import './omnibar.css';

const recommended=['tool.add','brush.size','view.front','cursor.set','mirror.x','controls.open','workspace.new'];
function matchingMacros(macros,text){
  const query=text.trim().replace(/^@/,'').toLowerCase();
  const exact=m=>m.name.toLowerCase()===query;
  return macros.filter(m=>m.name.toLowerCase().includes(query))
    .sort((a,b)=>Number(exact(b))-Number(exact(a)));
}

function useRequestedFocus(signal,consume){
  const input=useRef();
  useLayoutEffect(()=>{
    if(!signal)return;
    const field=input.current;
    field.focus({preventScroll:true});
    if(field.type==='search')field.select();
    else field.setSelectionRange(field.value.length,field.value.length);
    consume?.();
  },[signal]);
  return input;
}

// A dock can be just one line high. Keep completion outside its clipping
// rectangle and choose the side of the input with room for five rows.
function Completions({anchor,children}){
  const popup=useRef();
  useLayoutEffect(()=>{
    const node=popup.current,input=anchor.current;
    function place(){
      const r=input.getBoundingClientRect();
      const width=Math.min(innerWidth-12,Math.max(280,Math.min(450,r.width+38)));
      const above=r.top>innerHeight-r.bottom;
      Object.assign(node.style,{
        width:width+'px',left:Math.max(6,Math.min(r.left-18,innerWidth-width-6))+'px',
        maxHeight:Math.max(0,(above?r.top:innerHeight-r.bottom)-12)+'px',
        top:above?'auto':(r.bottom+5)+'px',bottom:above?(innerHeight-r.top+5)+'px':'auto'
      });
    }
    place();
    const resize=new ResizeObserver(place);
    resize.observe(input);
    window.addEventListener('resize',place);
    return ()=>{resize.disconnect();window.removeEventListener('resize',place);};
  },[anchor]);
  return createPortal(<div className="completions" ref={popup}
    onMouseDown={e=>e.preventDefault()}>{children}</div>,document.body);
}

function Target({session:s,input}){
  const ids=[...s.desk.renderers.keys()].filter(id=>s.desk.renderers.get(id).isVisible()).sort(
    (a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const label=id=>{
    const view=s.desk.cameras[id]?.view||'Orbit';
    return title(id)+' · '+cameraLabels[view];
  };
  const id=ids.includes(s.target)?s.target:null;
  return <label className="command-target" title={id?label(id):'Workspace'}
    data-short={id?'V'+(id.split('-')[1]||1):'All'}>
    <span>{id?label(id):'Workspace'}</span><ChevronDown/>
    <select aria-label="Target viewport" value={id||''} disabled={!ids.length} onChange={e=>{
      s.activateView(e.target.value);
      input.current.focus();
    }}>
      {!id&&<option value="" disabled>Workspace</option>}
      {ids.map(key=><option value={key} key={key}>{label(key)}</option>)}
    </select>
  </label>;
}

function lineMenu(e,s,mode){
  const items=[['quick','Quick entry',SquareTerminal],['anchored','Anchored',PanelBottom],['docked','Docked',PanelsTopLeft]]
    .map(([key,label,Icon])=>[label,Icon,()=>s.setLineMode(key),false,key===mode?<Check/>:null]);
  s.popup(e,[...items,null,['Command List',Search,()=>s.run('panel.commandList'),false,s.shortcut('panel.commandList')],
    ['Command History',Clock3,()=>s.run('panel.commandHistory')],['Macros',ListChecks,()=>s.run('panel.macros')]]);
}

const syntax=c=>c.lines?'@'+c.name:c.syntax;
const completion=c=>syntax(c)+(c.args?' ':'');
export function CommandLine({session:s,mode}){
  const {line,commands,entries,target}=s;
  const input=useRequestedFocus(s.lineFocus,s.consumeLineFocus),id=useId(),recall=useRef(-1);
  const [index,highlight]=useState(0),[error,report]=useState(''),[focused,focus]=useState(false);
  useEffect(()=>{highlight(0);report('');recall.current=-1;},[s.lineFocus]);
  const query=line.trim(),macro=query.startsWith('@');
  const parsed=query&&!macro?parseLine(commands,line):null;
  const matches=!query?[]:macro?matchingMacros(s.macros,query):searchCommands(commands,query);
  const results=(parsed?[parsed.command,...matches.filter(c=>c!==parsed.command)]:matches).slice(0,5);
  const active=results[index]||results[0];
  const problem=error||parsed?.error;
  const show=focused&&!!query;
  const complete=c=>parsed?.command===c&&parsed.args?.length?line:completion(c);
  function fill(value,fromHistory=false){
    s.setLine(value);highlight(0);report('');
    if(!fromHistory)recall.current=-1;
  }
  function submit(){
    if(!query)return;
    if(!active)return report(macro?'No matching macro.':'No matching command.');
    if(active.lines)s.play(active,target);
    else{
      const parsedHere=parsed?.command===active?parsed:null;
      if(parsedHere?.error)return report(parsedHere.error);
      if(parsedHere?.missing)return report('Enter '+active.args+' after '+active.syntax+'.');
      if(active.args&&!parsedHere&&!active.defaults){
        fill(completion(active));
        return;
      }
      const result=s.runAt(target,active.id,...(parsedHere?.args||[]));
      if(!result.ok)return report(result.error);
    }
    fill('');
    if(mode==='quick')s.dismissLine();
  }
  function keys(e){
    if(e.nativeEvent.isComposing)return;
    const key=e.key;
    if(key==='Escape'){
      if(s.playing)return;
      input.current.blur();
      report('');highlight(0);recall.current=-1;
      s.dismissLine();
    }else if(key==='Enter')submit();
    else if(key==='Tab'&&!e.shiftKey&&active&&complete(active)!==line&&!parsed?.error){
      fill(complete(active));
    }else if(key==='ArrowDown'||key==='ArrowUp'){
      const up=key==='ArrowUp';
      if(entries.length&&((up&&!query)||recall.current>=0)){
        recall.current=Math.max(-1,Math.min(entries.length-1,recall.current+(up?1:-1)));
        fill(entries[recall.current]?.line||'',true);
      }else if(results.length){
        report('');
        highlight((index+(up?-1:1)+results.length)%results.length);
      }
    }else return;
    e.preventDefault();
  }
  return <div className={'command-ui command-line '+mode} role="region" aria-label="Command Line">
    <div className="line-row">
      <Target session={s} input={input}/>
      <div className="line-field">
        <ChevronRight/>
        <input ref={input} role="combobox" aria-label="Command input" aria-autocomplete="list"
          aria-controls={show?id:undefined} aria-expanded={show&&!!results.length}
          aria-activedescendant={show&&active?id+'-'+results.indexOf(active):undefined}
          aria-invalid={!!problem} aria-describedby={show&&problem?id+'-error':undefined}
          placeholder="Enter command…" autoComplete="off" spellCheck={false} value={line}
          onFocus={()=>focus(true)} onBlur={()=>focus(false)} onKeyDown={keys} onChange={e=>fill(e.target.value)}/>
        <IconButton label="Run command" icon={CornerDownLeft} disabled={!query} onMouseDown={e=>e.preventDefault()}
          onClick={()=>{input.current.focus();submit();}}/>
      </div>
      <IconButton label="Command Line menu" icon={Ellipsis} aria-haspopup="menu" onClick={e=>lineMenu(e,s,mode)}/>
      {mode==='quick'&&<IconButton label="Close quick entry" icon={X} onClick={()=>s.dismissLine()}/>}
    </div>
    {show&&<Completions anchor={input}>
      {(problem||!results.length)&&<p id={id+'-error'} role="alert">
        {problem||(macro?'No matching macro.':'No matching command.')}
      </p>}
      <div role="listbox" id={id} aria-label="Command suggestions">
        {results.map((c,i)=><button key={syntax(c)} role="option" id={id+'-'+i} tabIndex={-1}
          aria-selected={active===c} onClick={()=>{fill(complete(c));input.current.focus();}}>
          <code>{syntax(c)} {c.args}</code><span>{c.lines?c.lines.length+' steps':c.label}</span>
        </button>)}
      </div>
    </Completions>}
  </div>;
}

export function CommandList({session:s}){
  const [query,filter]=useState(''),[index,highlight]=useState(0),[favourites,onlyStars]=useState(false);
  const input=useRequestedFocus(s.focusList,s.consumeListFocus),list=useRef(),id=useId();
  const {commands,stars,entries,target}=s;
  let results=searchCommands(commands,query);
  const text=query.trim().toLowerCase();
  if(text){
    // Examples and key bindings are part of the searchable reference.
    const extra=commands.filter(c=>!c.hidden&&!results.includes(c)&&
      [s.shortcut(c.id),c.example,c.args].some(value=>value?.toLowerCase().includes(text)));
    results.push(...extra);
  }
  if(favourites)results=results.filter(c=>stars.includes(c.id));
  if(!text){
    const recent=entries.slice(0,5).map(e=>e.command).filter(key=>key!=='panel.commandList');
    const ids=[...new Set([...stars,...recent,...recommended])];
    const rank=c=>ids.includes(c.id)?ids.indexOf(c.id):ids.length;
    results.sort((a,b)=>rank(a)-rank(b));
  }
  const active=results[index]||results[0];
  useEffect(()=>{
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'});
  },[index,query,favourites]);
  function search(value){filter(value);highlight(0);}
  function choose(c){
    if(!c||s.reason(c,target))return;
    if(c.args&&!c.defaults)s.openBar(target,completion(c));
    else s.runAt(target,c.id);
  }
  function keys(e){
    if(e.nativeEvent.isComposing)return;
    if(e.key==='Enter')choose(active);
    else if(e.key==='Escape'){
      if(s.playing)return;
      if(query)search('');
      else input.current.blur();
    }else if(e.key==='ArrowUp'||e.key==='ArrowDown'){
      if(results.length)highlight((index+(e.key==='ArrowUp'?-1:1)+results.length)%results.length);
    }else return;
    e.preventDefault();
  }
  return <div className="command-ui command-browser" role="region" aria-label="Command List">
    <div className="command-panel-head">
      <div className="command-search">
        <Search/><input ref={input} type="search" autoComplete="off" aria-label="Find commands" placeholder="Find commands…"
          value={query} onKeyDown={keys} onChange={e=>search(e.target.value)}
          aria-controls={id} aria-activedescendant={active?id+'-'+active.id:undefined}/>
      </div>
      <IconButton label="Show favourites only" icon={Star} active={favourites} aria-pressed={favourites}
        onClick={()=>{onlyStars(!favourites);highlight(0);}}/>
      <IconButton label="Enter command" icon={SquareTerminal} onClick={()=>s.openBar(target)}/>
    </div>
    <div className="command-list" ref={list} id={id} role="listbox" aria-label="Available commands">
      {!results.length&&<p>{favourites&&!stars.length?'Star commands to keep them here.':'No matching commands.'}</p>}
      {results.map(c=>{
        const reason=s.reason(c,target),Icon=c.icon,star=stars.includes(c.id),shortcut=s.shortcut(c.id);
        return <div key={c.id} className="command-row">
          <button role="option" id={id+'-'+c.id} aria-selected={active===c} aria-disabled={!!reason}
            onClick={()=>choose(c)}>
            <Icon/><span><strong>{c.label}</strong>{shortcut&&<kbd>{shortcut}</kbd>}
              <small>{c.description}</small>
              {reason&&<small className="command-reason">{reason}</small>}
            </span>
          </button>
          <IconButton label={(star?'Unstar ':'Star ')+c.label} icon={Star} active={star}
            aria-pressed={star} onClick={()=>s.toggleStar(c.id)}/>
          <div className="command-usage">
            <button title="Insert into Command Line" onClick={()=>s.openBar(target,completion(c))}>
              <code>{c.syntax} {c.args}</code>
            </button>
            {c.example&&<button onClick={()=>s.openBar(target,c.example)}>Try <code>{c.example}</code></button>}
          </div>
        </div>;
      })}
    </div>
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
    s.openBar(s.target,entry.line);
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
        <button disabled={!entry.replay} aria-label={'Recall '+entry.line} title="Review in Command Line"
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
    if(macro&&!s.playing)s.play(macro,s.target);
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
      {!s.macros.length?<p>Select steps in Command History to save a macro. Type @ in Command Line to run it.</p>:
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
