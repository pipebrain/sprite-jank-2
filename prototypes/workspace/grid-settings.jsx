import React,{useState} from 'react';
import {Dialog} from './studio.jsx';
import './grid-settings.css';

export const gridDefaults={plane:'auto',spacing:'auto',snap:1};
const steps=[1,2,4,8];
const positive=value=>Number.isSafeInteger(Number(value))&&Number(value)>0;

export function GridSettings({session,dismiss}){
  const {construction,markers,slice}=session;
  const [plane,setPlane]=useState(construction.plane);
  const [spacing,setSpacing]=useState(typeof construction.spacing==='number'&&!steps.includes(construction.spacing)
    ?'custom':construction.spacing);
  const [custom,setCustom]=useState(typeof construction.spacing==='number'?construction.spacing:1);
  const [snap,setSnap]=useState(construction.snap);
  const valid=positive(snap)&&(spacing!=='custom'||positive(custom));
  function reset(){
    setPlane(gridDefaults.plane);setSpacing(gridDefaults.spacing);setCustom(1);setSnap(gridDefaults.snap);
  }
  function apply(e){
    e.preventDefault();
    if(!valid)return;
    session.setConstruction({plane,spacing:spacing==='custom'?Number(custom):spacing,snap:Number(snap)});
    dismiss();
  }
  return <Dialog title="Grid and snap" dismiss={dismiss}>
    <form className="grid-settings" onSubmit={apply}>
      <div className="grid-fields">
        <label>Construction plane
          <select aria-label="Construction plane" value={plane} onChange={e=>setPlane(e.target.value)}>
            <option value="auto">Auto</option>
            {['xy','xz','yz'].map((name,i)=>{
              const axis=2-i;
              return <option key={name} value={name}>{name.toUpperCase()} · {'XYZ'[axis]} = {markers.cursor[axis]}</option>;
            })}
            <option value="off">Off</option>
          </select>
        </label>
        <p>{slice?'The active slice takes priority until you turn it off.':
          plane==='off'?'Place on existing voxels only.':
          'The plane passes through the 3D cursor. Auto follows the camera angle.'}</p>
        <label>Grid spacing
          <select aria-label="Grid spacing" value={spacing}
            onChange={e=>setSpacing(Number(e.target.value)||e.target.value)}>
            <option value="auto">Auto</option>
            <option value="brush">Brush size ({construction.width})</option>
            {steps.map(n=><option key={n} value={n}>{n} {n===1?'voxel':'voxels'}</option>)}
            <option value="custom">Custom</option>
          </select>
        </label>
        {spacing==='custom'&&<label>Custom spacing
          <input type="number" min="1" step="1" required value={custom} onChange={e=>setCustom(e.target.value)}/>
        </label>}
        <p>Spacing changes the grid lines. Each viewport has its own grid visibility button.</p>
        <label>Snap step
          <input type="number" min="1" step="1" required value={snap} onChange={e=>setSnap(e.target.value)}/>
        </label>
        <p>Sets the pointer step in empty space and the default Scale step. Keyboard nudges of the ghost stay at one voxel.</p>
        {!valid&&<p role="alert">Use whole numbers greater than zero.</p>}
      </div>
      <footer>
        <button type="button" onClick={reset}>Restore defaults</button>
        <button type="button" onClick={dismiss}>Cancel</button>
        <button className="primary" disabled={!valid}>Apply</button>
      </footer>
    </form>
  </Dialog>;
}
