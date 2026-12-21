import {playpal} from './generated.js';
import {palette,names} from './fixture.js';
import {quantize,rgba,views} from './model.js';
import {extractPalette,readPalette,remapPalette} from './project-palette.js';

const presets={kestrel:{palette,names},doom:readPalette('PLAYPAL.lmp',playpal)};

export function sourcePalette(doc,key){
  if(key==='doom'||key==='kestrel')return presets[key];
  const i=views.findIndex(v=>v.label.toLowerCase()===key);
  const ref=doc.refs[i];
  if(!ref)throw Error('Import a reference image for this view first.');
  return extractPalette(ref.rgba??rgba(ref.slots,doc.palette));
}

// Replacing a whole palette matches the old colours. Editing a swatch
// leaves all indices intact and deliberately changes every use of that slot.
export function replacePalette(doc,values){
  return {...remapPalette(doc,values,quantize),label:'Replace project palette'};
}
export function editSwatch(doc,slot,hex,name=doc.names[slot]){
  if(!Number.isInteger(slot)||slot<1||slot>=doc.palette.length)throw Error('Choose a project palette slot.');
  if(!/^#[\da-f]{6}$/i.test(hex))throw Error('Enter a six-digit hex colour such as #FF7426.');
  if(!name?.trim()||name.length>128||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))
    throw Error('Use 1–128 printable characters for the swatch name.');
  if(doc.palette[slot]===hex.toUpperCase()&&doc.names[slot]===name.trim())return doc;
  const palette=[...doc.palette],names=[...doc.names];
  palette[slot]=hex.toUpperCase();names[slot]=name.trim();
  return {...doc,palette,names,label:'Edit swatch '+slot+' · '+names[slot]};
}

export function commitPalette(session,next,convert=false){
  const {doc}=session;
  if(next===doc)return;
  if(doc.example&&next.palette.length!==13){
    if(!convert)throw Error('Use Edit → Project Palette to switch Kestrel out of reconstruction.');
    if(doc.blocked)throw Error('Resolve the reconstruction before converting it.');
    next={...next,example:null};
  }
  // Appending colour 256 can widen a mask without changing any indices.
  if(next.palette.length===257&&next.refs.some(r=>r.slots.BYTES_PER_ELEMENT===1))
    next={...next,refs:next.refs.map(r=>({...r,slots:Uint16Array.from(r.slots)}))};
  session.applyPalette(next);
}
