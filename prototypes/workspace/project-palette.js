// Project slot zero is empty. File indices 0..255 are all real colours.
export const maxPaletteBytes=256*1024;
const bankSize=256*3;
const hex=value=>'#'+value.toString(16).toUpperCase().padStart(6,'0');
const rgb=value=>[1,3,5].map(i=>parseInt(value.slice(i,i+2),16));
const check=(ok,message)=>{if(!ok)throw Error(message);};
const validName=s=>typeof s==='string'&&s.length<=128&&s.trim().length>0&&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);
const countError='Choose a palette with 1–256 colours.';

function validate({palette,names}){
  check(Array.isArray(palette)&&palette.length>=2&&palette.length<=257,countError);
  check(Array.isArray(names)&&names.length===palette.length,'Each colour needs a name.');
  for(const [i,value] of palette.entries()){
    check(typeof value==='string'&&(i?/^#[0-9a-f]{6}$/i:/^#[0-9a-f]{6}00$/i).test(value),
      'Expected a transparent slot followed by RGB colours.');
    check(validName(names[i]),'Use 1–128 printable characters for each colour name.');
  }
}

function fromRows(rows){
  check(rows.length>=1&&rows.length<=256,countError);
  const palette=['#00000000'],names=['Empty'];
  for(const [r,g,b,name] of rows){
    palette.push(hex((r<<16)|(g<<8)|b));
    names.push(name||'Index '+(names.length-1));
  }
  validate({palette,names});
  return {palette,names};
}

function textPalette(bytes,jasc){
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{throw Error('Choose a UTF-8 palette file.');}
  const lines=text.split(/\r\n?|\n/).map(s=>s.trim());
  let expected;
  if(jasc){
    check(lines.shift()==='JASC-PAL'&&lines.shift()==='0100'&&/^\d{1,3}$/.test(lines[0]),
      'Invalid JASC palette header.');
    expected=Number(lines.shift());
  }else check(lines.shift()==='GIMP Palette','Choose a GIMP palette (.gpl).');
  const rows=[];
  for(const line of lines){
    if(!line||(!jasc&&line.startsWith('#')))continue;
    if(!jasc&&!rows.length&&(/^Name:/.test(line)||/^Columns:\s*\d+$/.test(line)))continue;
    const match=/^(\d{1,3})[ \t]+(\d{1,3})[ \t]+(\d{1,3})(?:[ \t]|$)/.exec(line);
    check(match&&match.slice(1).every(n=>Number(n)<=255),'Expected RGB values from 0 to 255.');
    const name=line.slice(match[0].length).trim();
    check(!jasc||!name,'JASC rows must contain three RGB values.');
    check(rows.length<256,countError);
    rows.push([+match[1],+match[2],+match[3],name]);
  }
  check(!jasc||rows.length===expected,'JASC palette size differs from its header.');
  return fromRows(rows);
}

export function readPalette(filename,bytes){
  check(bytes instanceof Uint8Array&&bytes.length&&bytes.length<=maxPaletteBytes,
    'Choose a nonempty palette file up to 256 KiB.');
  if(/\.gpl$/i.test(filename))return textPalette(bytes,false);
  check(/\.(pal|lmp)$/i.test(filename),'Choose a .gpl, .pal or .lmp palette.');
  if(/\.pal$/i.test(filename)&&new TextDecoder().decode(bytes.subarray(0,11)).startsWith('JASC-PAL'))
    return textPalette(bytes,true);
  // Doom PLAYPAL lumps can include additional banks for damage and pickup effects.
  check(bytes.length%bankSize===0,'Each PLAYPAL bank must contain 768 bytes.');
  const rows=[];
  for(let i=0;i<bankSize;i+=3)rows.push([bytes[i],bytes[i+1],bytes[i+2]]);
  return fromRows(rows);
}

export function writeGPL({palette,names},title='SpriteJank'){
  validate({palette,names});
  check(validName(title),'Use 1–128 printable characters for the palette title.');
  const rows=['GIMP Palette','Name: '+title,'Columns: 16','#'];
  for(let i=1;i<palette.length;i++)
    rows.push(rgb(palette[i]).map(n=>String(n).padStart(3)).join(' ')+'\t'+names[i]);
  return rows.join('\n')+'\n';
}

export function writePLAYPAL({palette,names}){
  validate({palette,names});
  check(palette.length===257,'A PLAYPAL bank needs exactly 256 colours.');
  return Uint8Array.from(palette.slice(1).flatMap(rgb));
}

// When reducing a painted sprite, frequent shades alone can all be close
// together. Start with the most common colour. Repeatedly add a source
// colour far from its nearest match, giving common shades extra weight.
function spreadColours(colours,counts){
  const weights=Float64Array.from(colours,c=>Math.sqrt(counts.get(c)));
  const nearest=new Float64Array(colours.length).fill(Infinity);
  let next=0;
  for(let i=1;i<weights.length;i++)if(weights[i]>weights[next])next=i;
  const selected=[];
  while(selected.length<256){
    const c=colours[next],r=c>>16,g=c>>8&255,b=c&255;
    selected.push(c);
    let best=0;
    for(let i=0;i<colours.length;i++){
      const v=colours[i];
      const d=((v>>16)-r)**2+((v>>8&255)-g)**2+((v&255)-b)**2;
      nearest[i]=Math.min(nearest[i],d);
      const score=nearest[i]*weights[i];
      if(score>best){best=score;next=i;}
    }
  }
  return selected;
}

export function extractPalette(images,{spread=false}={}){
  const counts=new Map();
  for(const rgba of Array.isArray(images)?images:[images]){
    check((rgba instanceof Uint8ClampedArray||rgba instanceof Uint8Array)&&
      rgba.length%4===0&&rgba.length<=512*512*4,'Choose RGBA pixels from a guide up to 512 × 512.');
    for(let i=0;i<rgba.length;i+=4){
      if(rgba[i+3]<128)continue;
      const key=(rgba[i]<<16)|(rgba[i+1]<<8)|rgba[i+2];
      counts.set(key,(counts.get(key)||0)+1);
    }
  }
  check(counts.size,'The image has no visible colours.');
  // Map insertion order and stable sort break frequency ties by first appearance.
  let colours=[...counts.keys()];
  if(counts.size>256){
    if(spread)colours=spreadColours(colours,counts);
    else colours.sort((a,b)=>counts.get(b)-counts.get(a));
  }
  const selected=colours.slice(0,256).map(hex);
  return {palette:['#00000000',...selected],names:['Empty',...selected],count:counts.size};
}

function slotMap(before,after){
  const colours=after.map(rgb),used=new Set(),map=new Uint16Array(before.length);
  // Reserve unchanged entries first so duplicate PLAYPAL colours keep their indices.
  for(let i=1;i<before.length;i++){
    if(before[i].toUpperCase()===after[i]?.toUpperCase()){map[i]=i;used.add(i);}
  }
  for(let i=1;i<before.length;i++){
    if(map[i])continue;
    const [r,g,b]=rgb(before[i]);
    let best=Infinity;
    for(let j=1;j<colours.length;j++){
      const [x,y,z]=colours[j],d=(r-x)**2+(g-y)**2+(b-z)**2;
      if(d<best||(d===0&&used.has(map[i])&&!used.has(j))){
        best=d;map[i]=j;
      }
    }
    if(best===0)used.add(map[i]);
  }
  return map;
}

export function remapPalette(doc,{palette,names},quantize){
  validate({palette,names});
  return mappedDocument(doc,palette,names,slotMap(doc.palette,palette),quantize);
}

export function removeSwatch(doc,index){
  check(Number.isInteger(index)&&index>0&&index<doc.palette.length,'Choose a project palette slot.');
  const omit=items=>items.filter((_,i)=>i!==index);
  const palette=omit(doc.palette),names=omit(doc.names);
  validate({palette,names});
  // Equal colours can have different meanings. Only the deleted entry
  // needs a nearest match. All other identities shift with their names.
  const map=Uint16Array.from(doc.palette,(_,i)=>i>index?i-1:i);
  map[index]=slotMap([doc.palette[0],doc.palette[index]],palette)[1];
  return {...mappedDocument(doc,palette,names,map),label:'Remove swatch '+index};
}

function mappedDocument(doc,palette,names,map,quantize){
  const remap=slot=>{
    check(slot<map.length&&Number.isInteger(slot)&&slot>=0,'Invalid source palette index.');
    return map[slot];
  };
  const cell=c=>{
    const slot=remap(c[3]);
    return slot===c[3]?c:[c[0],c[1],c[2],slot];
  };
  const SlotArray=palette.length>256?Uint16Array:Uint8Array;
  const refs=doc.refs.map(ref=>({...ref,slots:ref.rgba&&quantize?
    quantize(ref.rgba,palette):SlotArray.from(ref.slots,remap)}));
  let base=doc.base,edits=doc.edits;
  if(map.some((slot,i)=>slot!==i)){
    base=doc.base.map(cell);
    edits=new Map();
    for(const [id,c] of doc.edits)edits.set(id,cell(c));
  }
  return {...doc,palette:[...palette],names:[...names],base,edits,refs};
}
