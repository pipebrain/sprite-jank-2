import React,{useRef,useState} from 'react';
import {Download,Upload,Plus,Trash2} from 'lucide-react';
import {Dialog,Palette,IconButton,save} from './studio.jsx';
import {views} from './model.js';
import {readPNG} from './runtime.js';
import {maxGridAxis,maxGridCells,maxPaletteColours,projectFilename} from './project-file.js';
import {extractPalette,maxPaletteBytes,readPalette,removeSwatch,writeGPL,writePLAYPAL} from './project-palette.js';
import {commitPalette,editSwatch,replacePalette,sourcePalette} from './palette-actions.js';
import './palette-editor.css';

export function ProjectPalette({session,dismiss}){
  const {doc,projectName}=session;
  const [draft,change]=useState(doc),[source,setSource]=useState('project');
  const [slot,pick]=useState(session.slot),[hex,setHex]=useState(doc.palette[slot]),[name,setName]=useState(doc.names[slot]);
  const [error,report]=useState(''),[invalid,setInvalid]=useState(''),[reading,busy]=useState(false);
  const [info,describe]=useState(''),[convert,allowConversion]=useState(false);
  const file=useRef(null);
  const count=draft.palette.length-1;
  const conversion=!!doc.example&&count!==12;
  const stem=projectFilename(projectName).replace(/\.spritejank\.json$/,'');
  function select(next,index){
    change(next);pick(index);setHex(next.palette[index]);setName(next.names[index]);
    setInvalid('');report('');
  }
  function edit(value,title){
    if(title===draft.palette[slot]&&title===draft.names[slot]&&/^#[\da-f]{6}$/i.test(value))title=value.toUpperCase();
    setHex(value);setName(title);report('');
    try{
      change(editSwatch(draft,slot,value,title));
      setInvalid('');
    }catch(e){setInvalid(e.message);}
  }
  function load(key,values,filename=''){
    const next=key==='project'?doc:replacePalette(doc,values);
    select(next,Math.min(session.slot,next.palette.length-1));
    setSource(key);allowConversion(false);
    const reduced=values?.count>maxPaletteColours;
    describe([filename,reduced?'Using the 256 most frequent of '+values.count.toLocaleString('en-US')+' colours.':''].filter(Boolean).join(' · '));
  }
  function preset(key){
    try{load(key,key==='project'?null:sourcePalette(doc,key));}
    catch(e){report(e.message);}
  }
  async function read(e){
    const files=Array.from(e.target.files),input=files[0];
    if(!input)return;
    e.target.value='';busy(true);report('');
    try{
      let values;
      if(files.every(f=>/\.png$/i.test(f.name))){
        const images=[];
        let pixels=0;
        for(const item of files){
          if(!file.current)return;
          const {rgba}=await readPNG(item,0,maxGridAxis);
          pixels+=rgba.length/4;
          if(pixels>maxGridCells)throw Error('Choose PNGs with up to '+maxGridCells.toLocaleString('en-US')+' pixels combined.');
          images.push(rgba);
        }
        values=extractPalette(images);
      }else{
        if(files.length!==1)throw Error('Choose a single palette file or a set of PNG images.');
        if(input.size>maxPaletteBytes)throw Error('Choose a palette up to 256 KiB.');
        values=readPalette(input.name,new Uint8Array(await input.arrayBuffer()));
      }
      if(file.current)load('file',values,files.length===1?input.name:files.length+' PNGs');
    }catch(error){report(error.message);}
    finally{busy(false);}
  }
  function add(){
    const next={...draft,palette:[...draft.palette,'#FFFFFF'],names:[...draft.names,'Colour '+(count+1)],label:'Add swatch'};
    select(next,count+1);
  }
  function remove(){
    select(removeSwatch(draft,slot),Math.min(slot,count-1));
  }
  function apply(e){
    e.preventDefault();
    try{
      commitPalette(session,draft,convert);
      session.setSlot(slot);
      dismiss();
    }catch(error){report(error.message);}
  }
  function download(binary){
    try{
      if(binary)save(stem+'.lmp',writePLAYPAL(draft),'application/octet-stream');
      else save(stem+'.gpl',writeGPL(draft,projectName),'text/plain');
    }catch(e){report(e.message);}
  }
  return <Dialog title="Project Palette" dismiss={dismiss}>
    <form className="palette-editor" onSubmit={apply}>
      <fieldset disabled={reading}>
        <div className="palette-source">
          <label>Palette source
            <select value={source} onChange={e=>preset(e.target.value)}>
              <option value="project">Current project</option>
              <optgroup label="Presets">
                <option value="kestrel">Kestrel · 12</option>
                <option value="doom">Doom PLAYPAL · 256</option>
              </optgroup>
              {doc.refs.some(r=>r.slots.some(Boolean))&&<optgroup label="Extract from reference">
                {doc.refs.map((ref,i)=>ref.slots.some(Boolean)&&<option key={i} value={views[i].label.toLowerCase()}>
                  {views[i].label} · {ref.filename||'Mask'}</option>)}
              </optgroup>}
              {source==='file'&&<option value="file">Imported file</option>}
            </select>
          </label>
          <button type="button" className="secondary" onClick={()=>file.current.click()}><Upload/>Import…</button>
          <input hidden ref={file} type="file" multiple accept=".png,.gpl,.pal,.lmp" onChange={read}/>
        </div>
        <small>{reading?'Reading…':info||'Import a GPL, PAL or LMP palette, or select one or more PNGs.'}</small>
        <div className="palette-count"><strong>{count} {count===1?'colour':'colours'}</strong><small>Slot {slot} of {count}</small></div>
        <Palette label="Palette swatches" colours={draft.palette} labels={draft.names} slot={slot}
          choose={i=>select(draft,i)}/>
        <div className="swatch-edit">
          <label className="sample" title="Choose colour"><input aria-label="Swatch colour" type="color" value={draft.palette[slot]}
            onChange={e=>edit(e.target.value.toUpperCase(),name)}/></label>
          <label>Hex<input type="text" spellCheck="false" maxLength="7" value={hex} onChange={e=>edit(e.target.value,name)}/></label>
          <label>Name<input type="text" maxLength="128" value={name} onChange={e=>edit(hex,e.target.value)}/></label>
          <IconButton label="Add swatch" icon={Plus} disabled={count>=maxPaletteColours||!!invalid} onClick={add}/>
          <IconButton label="Remove swatch" icon={Trash2} disabled={count===1||!!invalid} onClick={remove}/>
        </div>
        <p>Editing a swatch recolours every voxel using it. Replacing a palette or removing a colour matches voxels to the nearest available colour. PNG guides keep their own colours.</p>
        {conversion&&<label className="extract-option"><input type="checkbox" checked={convert} onChange={e=>allowConversion(e.target.checked)}/>
          Keep Kestrel’s voxels and switch its 12-colour reconstruction to an editable scene with guides.</label>}
        {(invalid||error)&&<p role="alert">{invalid||error}</p>}
      </fieldset>
      <footer>
        <button type="button" disabled={reading||!!invalid} onClick={()=>download(false)} title="Export GIMP palette"><Download/>GPL</button>
        <button type="button" disabled={reading||!!invalid||count!==256} onClick={()=>download(true)} title="Export a 256-colour PLAYPAL bank (.lmp)"><Download/>LMP</button>
        <button type="button" onClick={dismiss}>Cancel</button>
        <button className="primary" disabled={reading||!!invalid||(conversion&&!convert)}>Apply</button>
      </footer>
    </form>
  </Dialog>;
}
