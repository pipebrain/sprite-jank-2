import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { makeBundle } from './core/manifest.js';
import { prepare, archive } from './adapters/registry.js';
import { palette, notices } from './generated';
import asset from './core/beacon.json';
import profile from './profiles.json';

type Bundle = Awaited<ReturnType<typeof makeBundle>>;
type Results = Awaited<ReturnType<typeof prepare>>;
type Frame = {id:string;projection:string;sample:number;direction:string;width:number;height:number;pivot:number[]};
const angleLabels = ['South','Southwest','West','Northwest','North','Northeast','East','Southeast'];
const buttons = profile.directions.map(([dir])=>String(dir));
const errorText = (e:unknown) => e instanceof Error ? e.message : String(e);

function save(data:Uint8Array | string,name:string) {
  const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data)]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href=url;
  link.download=name;
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),10000);
}

function Picture({bundle, frame, pass='flat',pixels}:{bundle:Bundle;frame:Frame;pass?:string;pixels?:Uint8ClampedArray}) {
  const ref=useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(()=>{
    const ctx=ref.current!.getContext('2d')!;
    const rgba=new Uint8ClampedArray(pixels ?? bundle.read(frame.id,pass));
    ctx.putImageData(new ImageData(rgba,frame.width,frame.height),0,0);
  },[frame,bundle,pass,pixels]);
  return <canvas ref={ref} width={frame.width} height={frame.height} aria-label={frame.id+' '+pass}/>;
}

function App() {
  const [bundle,setBundle]=useState<Bundle|null>(null);
  const [reports,setReports]=useState<Results|null>(null);
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  const [direction,setDirection]=useState(7);
  const [sample,setSample]=useState(0);
  const [pass,setPass]=useState('flat');
  const [playing,setPlaying]=useState(!matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(()=>{ (async()=>{
    const rendered = await makeBundle(asset,profile);
    const results = await prepare(rendered,profile,palette);
    setBundle(rendered);
    setReports(results);
  })().catch(e=>setError(errorText(e))); },[]);
  useEffect(()=>{
    if (!playing || !bundle) return;
    const timer = window.setInterval(()=>setSample(i=>(i+1)%8),asset.clip.durationMs/8);
    return ()=>clearInterval(timer);
  },[playing,bundle]);

  async function download() {
    if (!bundle || !reports) return;
    setWorking(true);
    try {
      const bytes=await archive(bundle,asset,profile,reports,notices);
      save(bytes,'Beacon-Courier.zip');
    } catch(e){setError(errorText(e));}
    finally {setWorking(false);}
  }
  if (error) return <main role="alert">Export failed. {error}</main>;
  if (!bundle || !reports) return <main role="status">Rendering the two projections…</main>;

  const frames: Frame[] = bundle.manifest.frames;
  const find=(camera:string,d:number,i:number)=>frames.find(f=>f.projection===camera && f.direction===buttons[d] && f.sample===i)!;
  const wad=reports.get('doom').report, mod=reports.get('flare').report;
  const walk = Object.entries<number>(wad.walkSamples).filter(([,index])=>index<=sample).at(-1)!;
  return <>
    <header><div className="container bar">
      <svg viewBox="0 0 32 32" width="29" aria-hidden="true">
        <path fill="#ffcf7e" d="M16 1 30 8.5 16 16 2 8.5Z"/>
        <path fill="#f5af4a" d="m2 12 14 7.5L30 12v5L16 24.5 2 17Z"/>
        <path fill="#bc702d" d="m2 20 14 7.5L30 20v4L16 31.5 2 24Z"/>
      </svg>
      <strong>SpriteJank</strong><span className="sep">/</span>Export lab
      <span className="ready">Ready offline</span>
    </div></header>
    <main className="container" data-ready="true">
      <div className="intro">
        <div><h1>Beacon Courier</h1><p>Walk cycle · 8 directions · 533 ms</p></div>
        <button className="primary" disabled={working} onClick={download}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12l5-5M12 15l-5-5M4 15v5h16v-5"/></svg>
          {working?'Packing…':'Download both targets'}
        </button>
      </div>
      <div className="pair">
        {profile.cameras.map((camera,i)=>{
          const frame=find(camera.id,direction,i ? sample : walk[1]);
          return <section key={camera.id}>
            <div className="title"><h2>{i?'FLARE':'Freedoom'}</h2>
              <span>{i?'Empyrean Campaign':'Phase 2'}</span>
              <code>{camera.pitchDeg}° · {camera.width} × {camera.height}</code>
            </div>
            <div className={'view '+camera.id}>
              <Picture bundle={bundle} frame={frame} pass={i?pass:'flat'}
                pixels={i ? undefined : reports.get('doom').preview.get(frame.id)}/>
              <small>{i?'Raised view':'PLAYPAL · SKEL'+walk[0]}</small>
              <b>{buttons[direction]}</b>
            </div>
            <div className="summary">
              <div><strong>{i?mod.authored+' movement frames':wad.authored+' walk sprites'}</strong>
                {i?<div className="toggle">{['flat','body','gear'].map((p,k)=>
                  <button key={p} aria-pressed={pass===p} onClick={()=>setPass(p)}>{['All','Body','Gear'][k]}</button>)}</div>:
                  <span className="chip">SKEL A–F</span>}</div>
              <p>{i?'Separate body and beacon. Other states hold the first pose.':'Six samples per direction. Other states use stock sprites.'}</p>
            </div>
          </section>;
        })}
      </div>
      <section className="transport">
        <div className="playback">
          <button className="play" onClick={()=>setPlaying(p=>!p)}>{playing?'Pause':'Play'}</button>
          <input aria-label="Walk sample" type="range" min="0" max="7" value={sample} onChange={e=>{setPlaying(false);setSample(Number(e.target.value));}}/>
          <code>{sample+1} / 8</code>
        </div>
        <div className="strip" aria-label="Direction">
          {buttons.map((name,i)=><button key={name} aria-pressed={direction===i} aria-label={angleLabels[i]} onClick={()=>setDirection(i)}>
            <Picture bundle={bundle} frame={find('raised',i,0)}/><span>{name}</span>
          </button>)}
        </div>
      </section>
      <footer>
        <span>Clip preview · Test packages only · Revision <code>{bundle.manifest.revision.slice(0,10)}</code></span>
        <button onClick={()=>save(JSON.stringify(bundle.manifest,null,2)+'\n','manifest.json')}>Manifest</button>
        <button onClick={()=>save(notices,'NOTICES.txt')}>Notices</button>
      </footer>
    </main>
  </>;
}
createRoot(document.getElementById('root')!).render(<App/>);
