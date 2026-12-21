import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Archive,FolderOpen,Files,ArrowRight,Check,Search,TriangleAlert} from 'lucide-react';
import {Dialog} from './studio.jsx';
import SheetWorker from './sheet-worker.js?worker&inline';
import './game-import.css';

function request(payload,receive){
  const worker=new SheetWorker();
  const finish=data=>{worker.terminate();receive(data);};
  worker.onerror=e=>{e.preventDefault();finish({error:'Unable to read the selected game data.'});};
  worker.onmessage=e=>finish(e.data);
  worker.postMessage(payload);
  return ()=>worker.terminate();
}

function Sample({sample}){
  const ref=useRef();
  const {width,height,pixels,angle,mirror}=sample;
  useLayoutEffect(()=>{
    ref.current.getContext('2d').putImageData(new ImageData(pixels,width,height),0,0);
  },[sample]);
  return <div className="sp-checker">
    <canvas ref={ref} width={width} height={height}/>
    <span>{angle}{mirror?' · mirror':''}</span>
  </div>;
}
function Preview({entry,error,onResult}){
  const [samples,set]=useState();
  useEffect(()=>{
    let cancel;
    const timer=setTimeout(()=>{
      cancel=request({sample:true,game:entry.game,file:entry.file},data=>{
        set(data.samples);
        onResult(data.error||'');
      });
    },90);
    return ()=>{clearTimeout(timer);cancel?.();};
  },[entry]);
  return <section className="game-preview">
    <strong>{entry.label}</strong>
    <small>{entry.detail}</small>
    {error?<p role="alert">{error}</p>:samples?
      <div className={'game-samples'+(samples.length===1?' single-sample':'')}>
        {samples.map((sample,i)=><Sample sample={sample} key={i}/>)}
      </div>:<p>Reading sprite…</p>}
    <small>{entry.game.entry?.image||entry.file.name}</small>
    <p>{entry.kind==='doom'?'The first pose is shown. Mirrored views retain the source patch and original offsets.':
      entry.kind==='duke'?'Duke3D · The first pose keeps the source tile numbers, offsets and mirrored directions.':
      'The first pose in this sheet is shown. Each time step keeps its own views and pivot offsets.'}</p>
  </section>;
}

function Browse({session:s,catalog,dismiss}){
  const p=s.sheets;
  const [term,search]=useState(''),[active,focus]=useState(null),[selection,mark]=useState(new Set());
  const [count,show]=useState(80),[failure,fail]=useState(null);
  const maximum=64-p.rows.length;
  const list=useRef();
  const filtered=React.useMemo(()=>{
    const tokens=term.toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.entries.filter(item=>{
      const text=[item.label,item.id,item.detail,item.game.entry?.image].join(' ').toLowerCase();
      return tokens.every(word=>text.includes(word));
    });
  },[term,catalog]);
  const current=filtered.find(item=>item===active)||filtered[0];
  const selected=selection.size?[...selection]:current?[current]:[];
  const error=current&&failure?.entry===current?failure.error:'';
  function toggle(item){
    const next=new Set(selection);
    if(next.has(item))next.delete(item);
    else if(next.size<maximum)next.add(item);
    mark(next);
    focus(item);
  }
  function commit(){
    dismiss();
    if(s.desk.current.template!=='processor'||s.compact)s.run('file.processor');
    p.enqueue(selected);
  }
  return <>
    <div className="game-heading"><strong>{catalog.title}</strong>
      <span>{catalog.entries.length.toLocaleString('en-US')} {catalog.kind==='doom'?'sprite families':catalog.kind==='duke'?'actors, animations and tiles':'sheets'}</span>
    </div>
    {!!catalog.warnings.length&&<details className="game-warnings">
      <summary><TriangleAlert size={14}/> {catalog.warnings.length} import warnings</summary>
      {catalog.warnings.map((text,i)=><p key={i}>{text}</p>)}
    </details>}
    <div className="game-search"><Search size={16}/>
      <input type="search" aria-label="Find game sprites" placeholder={catalog.kind==='doom'?'Search by sprite code, e.g. SKEL':catalog.kind==='duke'?'Actor or tile, e.g. LIZTROOP or 1680':'Search for a layer, actor or clip'}
        value={term} onChange={e=>{search(e.target.value);show(80);list.current.scrollTop=0;}}/>
      {selection.size?<button onClick={()=>mark(new Set())}>Clear {selection.size}</button>:
        <button disabled={!filtered.length||filtered.length>maximum} onClick={()=>mark(new Set(filtered))}
          title={'Up to '+maximum+' more sheets fit'}>Select matches</button>}
    </div>
    <div className="game-browse">
      <div ref={list} className="game-results" aria-label="Game sprites">
        {!filtered.length&&<p>No matching sprites</p>}
        {filtered.slice(0,count).map(item=><div className={item===current?'is-current':''} key={item.id}>
          <input type="checkbox" checked={selection.has(item)} aria-label={'Include '+item.label}
            disabled={!selection.has(item)&&selection.size>=maximum} onChange={()=>toggle(item)}/>
          <button aria-label={item.label} aria-pressed={item===current} onClick={()=>focus(item)}>
            <b>{item.label}</b><small>{item.kind==='doom'?item.count+' frames · ':''}{item.detail}</small>
          </button>
        </div>)}
        {count<filtered.length&&<button className="game-more" onClick={()=>show(count+120)}>Show more · {filtered.length-count} left</button>}
      </div>
      {current&&<Preview key={current.id} entry={current} error={error} onResult={error=>fail({entry:current,error})}/>}
    </div>
    <footer>
      <small>{maximum?selection.size?selection.size+' checked · '+maximum+' available':'Check boxes for multiple sheets':'Remove a sheet first · 64 open'}</small>
      <button onClick={dismiss}>Cancel</button>
      <button className="primary" disabled={!selected.length||selected.length>maximum||!!error&&selected.includes(current)} onClick={commit}>
        {selection.size?<Check size={17}/>:<ArrowRight size={17}/>}
        {selection.size?'Import '+selected.length+(selected.length===1?' sheet':' sheets'):'Import sheet'}
      </button>
    </footer>
  </>;
}

export function GameImport({session,initial,dismiss}){
  const cache=session.sheets.catalog;
  const [files,read]=useState(initial),[catalog,set]=useState(initial?null:cache.current);
  const [error,fail]=useState('');
  const wad=useRef(),grp=useRef(),folder=useRef(),pair=useRef();
  useEffect(()=>{
    if(!files)return;
    return request({catalog:files},data=>{
      if(data.error)fail(data.error);
      else {cache.current=data.catalog;set(data.catalog);}
      read(null);
    });
  },[files]);
  function choose(e){
    const next=Array.from(e.target.files);
    if(next.length){fail('');read(next);}
    e.target.value='';
  }
  return <Dialog title="Import game sprites" dismiss={dismiss}>
    <div className="game-library" onDragOver={e=>e.preventDefault()}
      onDrop={e=>{e.preventDefault();fail('');read(Array.from(e.dataTransfer.files));}}>
      <div className="game-choices">
        <button className="secondary" onClick={()=>wad.current.click()}><Archive/>Doom / Chex WAD</button>
        <button className="secondary" onClick={()=>grp.current.click()}><Archive/>Duke3D GRP</button>
        <button className="secondary" onClick={()=>folder.current.click()}><FolderOpen/>FLARE folder</button>
        <button className="secondary" onClick={()=>pair.current.click()}><Files/>TXT + PNG</button>
        <input hidden ref={wad} type="file" accept=".wad" aria-label="Open sprite WAD" onChange={choose}/>
        <input hidden ref={grp} type="file" accept=".grp" aria-label="Open Duke3D GRP" onChange={choose}/>
        <input hidden ref={folder} type="file" webkitdirectory="" multiple aria-label="Open FLARE folder" onChange={choose}/>
        <input hidden ref={pair} type="file" multiple accept=".txt,.png" aria-label="Open FLARE files" onChange={choose}/>
      </div>
      {error&&<p role="alert">{error}</p>}
      {files?<p role="status">Indexing game sprites…</p>:catalog?
        <Browse {...{session,catalog,dismiss}}/>:
        <div className="game-instructions">
          <h3>Freedoom, Doom and Chex Quest</h3>
          <p>Open a WAD with sprites and a palette, such as <b>freedoom2.wad</b> or <b>CHEX3.WAD</b>. Browse sprite families, rotations and mirrored views.</p>
          <h3>Duke Nukem 3D</h3>
          <p>Open <b>DUKE3D.GRP</b>. Search for an actor such as <b>LIZTROOP</b>, an animation or an individual tile number.</p>
          <h3>FLARE · Empyrean Campaign</h3>
          <p>Choose the <b>mods</b> folder containing Fantasycore and Empyrean Campaign. For one animation, select its TXT, any included definitions and all referenced PNGs together.</p>
          <small>Files stay on this device. Only the sheets you import enter the processor.</small>
        </div>}
    </div>
  </Dialog>;
}
