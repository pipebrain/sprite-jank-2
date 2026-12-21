import React,{useLayoutEffect,useRef,useState} from 'react';
import {Download} from 'lucide-react';
import {Dialog,save} from './studio.jsx';
import {palette} from './generated.js';
import {maxSpriteSide,renderSprite} from './viewport.js';
import {cameraLabels} from './navigation.js';
import {projectFilename} from './project-file.js';
import './sprite-export.css';

const presets=[16,32,64,128,256,512,1024,maxSpriteSide];
const views=Object.keys(cameraLabels);
const valid=n=>Number.isInteger(n)&&n>=1&&n<=maxSpriteSide;
const invalidSize='Enter whole pixel dimensions from 1 to '+maxSpriteSide+'.';
const angleName=view=>view==='Side'?'right':view.toLowerCase();
const cameraFor=(source,angle)=>angle==='current'?source:{view:angle==='right'?'Side':views.find(v=>v.toLowerCase()===angle)};

export function parseSprite(text){
  const [w,h,...options]=text.toLowerCase().split(/[\s,]+/);
  if(!/^\d+$/.test(w)||!/^\d+$/.test(h)||!valid(+w)||!valid(+h))throw Error(invalidSize);
  const style=['shaded','palette'].includes(options.at(-1))?options.pop():'shaded';
  const angle=options.shift()??'current';
  if(options.length||!['current','right',...views.map(v=>v.toLowerCase())].includes(angle))
    throw Error('Choose current, front, back, left, right, top, bottom or orbit, then shaded or palette.');
  return [+w,+h,angle,style];
}

function draw(canvas,cells,camera,w,h,style){
  const pixels=renderSprite(cells,palette,camera,w,h,style==='shaded');
  canvas.width=w;canvas.height=h;
  canvas.getContext('2d').putImageData(new ImageData(pixels,w,h),0,0);
}
function filename(project,camera,w,h){
  const stem=projectFilename(project).replace(/\.spritejank\.json$/,'');
  return stem+'-'+angleName(camera.view||'Orbit')+'-'+w+'x'+h+'.png';
}
function download(canvas,name){
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
    if(!blob)return reject(Error('Could not encode this image. Try a smaller size.'));
    try{save(name,blob,'image/png');resolve();}
    catch(e){reject(e);}
  },'image/png'));
}

// Snapshot the selected camera when File opens, including its roll. A preset
// only changes the export projection and never mutates a linked viewport.
export function exportSprite(session,id,w,h,angle,style){
  const {desk,cells,projectName,note}=session;
  const key=id??desk.selectedView;
  const source={...(desk.renderers.get(key)?.getCamera()??desk.cameras[key]??{view:'Orbit'})};
  if(w===undefined)return session.dialog({sprite:source});
  const camera=cameraFor(source,angle),canvas=document.createElement('canvas');
  draw(canvas,cells,camera,w,h,style);
  download(canvas,filename(projectName,camera,w,h)).catch(e=>note(e.message));
}

export function SpriteExport({session,source,dismiss}){
  const {cells,projectName}=session;
  const [width,setWidth]=useState('256'),[height,setHeight]=useState('256');
  const [angle,setAngle]=useState('current'),[style,setStyle]=useState('shaded');
  const [error,report]=useState(''),[saving,setSaving]=useState(false);
  const canvas=useRef(null);
  const w=Number(width),h=Number(height);
  const preset=w===h&&presets.includes(w)?w:'';
  const name=filename(projectName,cameraFor(source,angle),w,h);
  useLayoutEffect(()=>{
    if(!valid(w)||!valid(h))return report(invalidSize);
    try{
      draw(canvas.current,cells,cameraFor(source,angle),w,h,style);
      report('');
    }catch(e){report(e.message);}
  },[source,cells,w,h,angle,style]);
  async function submit(e){
    e.preventDefault();
    if(error||saving)return;
    setSaving(true);
    try{await download(canvas.current,name);dismiss();}
    catch(e){report(e.message);setSaving(false);}
  }
  return <Dialog title="Export Sprite (PNG)" dismiss={saving?null:dismiss}>
    <form className="sprite-export" onSubmit={submit}>
      <div className="sprite-body">
        <div className="sprite-sample">
          <div className="sprite-preview">
            <canvas ref={canvas} hidden={!!error} style={{'--aspect':w&&h?w/h:1}} aria-label="Transparent sprite preview"/>
            {error&&<p role="alert">{error}</p>}
          </div>
          <small>{error?'PNG · Transparent':name}</small>
        </div>
        <div className="sprite-options">
          <label>View
            <select aria-label="Sprite view" value={angle} onChange={e=>setAngle(e.target.value)}>
              <option value="current">Current · {cameraLabels[source.view]??'Orbit'}</option>
              {views.map(v=><option key={v} value={angleName(v)}>{cameraLabels[v]}</option>)}
            </select>
          </label>
          <label>Colours
            <select aria-label="Sprite colours" value={style} onChange={e=>setStyle(e.target.value)}>
              <option value="shaded">Viewport shading</option>
              <option value="palette">Exact palette</option>
            </select>
          </label>
          <label>Size preset
            <select value={preset} onChange={e=>{setWidth(e.target.value);setHeight(e.target.value);}}>
              <option value="" disabled>Custom</option>
              {presets.map(n=><option value={n} key={n}>{n} × {n}</option>)}
            </select>
          </label>
          <div className="sprite-dimensions">
            {[[width,setWidth,'Width'],[height,setHeight,'Height']].map(([v,set,label])=>
              <label key={label}>{label} (px)
                <input type="number" min="1" max={maxSpriteSide} required value={v} onChange={e=>set(e.target.value)}/>
              </label>)}
          </div>
        </div>
        <p>Fits the full model on a transparent background. Grids, references and tool overlays stay out of the PNG.
          {session.precision.spec&&' Apply your pending edit first to include it.'}</p>
      </div>
      <footer>
        <button type="button" onClick={dismiss} disabled={saving}>Cancel</button>
        <button className="primary" disabled={saving||!!error}><Download/>{saving?'Exporting…':'Export PNG'}</button>
      </footer>
    </form>
  </Dialog>;
}
