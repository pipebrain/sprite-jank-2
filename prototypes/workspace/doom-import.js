import {inspectWad} from '../../web/src/engine/browser-wad.js';
import {hasPNGSignature,parsePNG,inflateRows} from './png-rows.js';

// Same screen-facing convention as the Gate 0 Doom writer. Rotation zero
// supplies one image for every viewpoint. It is never eight observations.
const directions=['All','S','SW','W','NW','N','NE','E','SE'];
const maxSide=8192,maxPixels=16_777_216;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const byName=(a,b)=>a.name<b.name?-1:a.name>b.name?1:0;

function catalog(bytes){
  check(bytes instanceof Uint8Array&&bytes.length>=12,'Choose an IWAD or PWAD file.');
  const wadType=String.fromCharCode(...bytes.subarray(0,4));
  check(wadType==='IWAD'||wadType==='PWAD','Choose an IWAD or PWAD file.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const count=view.getUint32(4,true),offset=view.getUint32(8,true);
  check(count<=65536&&offset>=12&&offset+16*count<=bytes.length,'Invalid or oversized WAD directory.');
  const families=new Map();
  let palette,inside=false;
  for(const lump of inspectWad(bytes)){
    const {size,filepos}=lump;
    check(!size||(filepos>=12&&filepos+size<=bytes.length),'A WAD lump falls outside the file.');
    const name=lump.name.toUpperCase();
    if(name==='PLAYPAL'){palette=lump;continue;}
    if(name==='S_START'||name==='SS_START'){inside=true;continue;}
    if(name==='S_END'||name==='SS_END'){inside=false;continue;}
    // The three pose codes after Z are real frames, including Freedoom's VILE.
    if(!inside||!/^[A-Z0-9_]{4}(?:[A-Z\[\\\]][0-8]){1,2}$/.test(name))continue;
    const id=name.slice(0,4);
    if(!families.has(id)){
      check(families.size<4096,'Too many sprite families in this WAD.');
      families.set(id,{views:new Map(),duplicates:0});
    }
    const family=families.get(id);
    // Each second pair references reflected pixels. It can name a different
    // pose entirely, e.g. SKELA2D8 links pose A, view 2 to pose D, view 8.
    for(let i=4;i<name.length;i+=2){
      const frame=name[i],rotation=Number(name[i+1]),key=id+frame+rotation;
      if(family.views.has(key))family.duplicates++;
      family.views.set(key,{name:key,lump,frame,rotation,mirrored:i===6});
    }
  }
  check(!inside,'Missing WAD sprite end marker.');
  check(palette?.size>=768,'Choose a self-contained WAD with a PLAYPAL palette.');
  check(families.size,'No sprite families found between WAD sprite markers.');
  return {wadType,families,colors:bytes.subarray(palette.filepos,palette.filepos+768)};
}

export function listDoom(bytes){
  const {families}=catalog(bytes);
  return [...families.keys()].sort().map(id=>{
    const views=[...families.get(id).views.values()];
    const poses=new Set(views.map(v=>v.frame)).size;
    const mirrors=views.filter(v=>v.mirrored).length;
    return {id,label:id,count:views.length,
      detail:poses+(poses===1?' pose':' poses')+(mirrors?' · '+mirrors+' mirrored':'')};
  });
}

function header(bytes,{name,lump,frame,rotation,mirrored},pngs){
  const invalid='Invalid Doom patch '+lump.name+'.';
  check(lump.size>=8,invalid);
  const patch=new DataView(bytes.buffer,bytes.byteOffset+lump.filepos,lump.size);
  const data=bytes.subarray(lump.filepos,lump.filepos+lump.size);
  let image,width,height,leftOffset,topOffset;
  if(hasPNGSignature(data)){
    // A pair of rotations may refer to one image. Parse the private copy
    // once, without overwriting any bytes shared with other WAD entries.
    const key=lump.filepos+':'+lump.size;
    image=pngs.data.get(key);
    if(!image){
      pngs.total+=lump.size;
      check(lump.size<=32*1024*1024&&pngs.total<=128*1024*1024,'Embedded PNG data exceeds the sheet limits.');
      image=parsePNG(new Uint8Array(data),true);
      pngs.data.set(key,image);
    }
    ({width,height}=image);
    [leftOffset,topOffset]=image.offset??[0,0];
  }else{
    width=patch.getUint16(0,true); height=patch.getUint16(2,true);
    leftOffset=patch.getInt16(4,true); topOffset=patch.getInt16(6,true);
    check(patch.byteLength>=8+4*width,invalid);
  }
  check(width&&height&&width<=maxSide&&height<=maxSide&&width*height<=maxPixels,invalid);
  // An editable pivot is a pixel boundary on the materialized crop. Keep
  // the native patch offsets separately for original-engine placement.
  const pivotX=mirrored?width-leftOffset:leftOffset;
  check(Math.abs(pivotX)<=maxSide&&Math.abs(topOffset)<=maxSide,'Patch pivot exceeds the sheet limits.');
  const angle=directions[rotation];
  return {patch,image,frame:{name,pose:name.slice(0,5),angle,enabled:true,width,height,pivotX,pivotY:topOffset,
    source:{lump:lump.name,lumpIndex:lump.index,frame,rotation,mirrored,leftOffset,topOffset,direction:angle,
      ...(image?{format:'png'}:{})}}};
}

// Group rotations by pose so the review sheet reads in the same order as
// the filmstrip. Keep each patch's full bounds, including transparent rows.
function arrange(frames,warnings){
  const rows=[];
  const columns=Math.min(8,Math.ceil(Math.sqrt(frames.length)));
  for(const f of frames){
    const row=rows.at(-1),first=row?.[0];
    if(!first||(f.source.rotation?first.pose!==f.pose:first.source.rotation||row.length===columns))rows.push([f]);
    else row.push(f);
  }
  const gap=8;
  let width=0,height=0;
  const incomplete=[];
  for(const row of rows){
    if(row[0].source.rotation&&row.length<8)incomplete.push(row[0].pose);
    const h=Math.max(...row.map(f=>f.height));
    let x=0;
    for(const f of row){
      f.x=x;f.y=height+h-f.height;
      x+=f.width+gap;
    }
    width=Math.max(width,x-gap);
    height+=h+gap;
  }
  height-=gap;
  if(incomplete.length)warnings.push('Missing rotations for '+incomplete.join(', ')+'. Only supplied views were imported.');
  check(width<=maxSide&&height<=maxSide&&width*height<=maxPixels,'This sprite family exceeds the sheet size limit.');
  return {width,height};
}

function decode({patch,frame:f},atlas,colors){
  const {width,rgba,indices}=atlas;
  const invalid='Invalid column in Doom patch '+f.source.lump+'.';
  for(let col=0;col<f.width;col++){
    let at=patch.getUint32(8+4*col,true),previous=-1,end=0,posts=0;
    check(at>=8+4*f.width,invalid);
    const x=f.x+(f.source.mirrored?f.width-1-col:col);
    for(;;){
      check(at<patch.byteLength,invalid);
      const delta=patch.getUint8(at);
      if(delta===255)break;
      // Tall patches use relative top deltas and can contain empty posts.
      // Bound the traversal even when many columns share one post stream.
      check(at+4<=patch.byteLength&&++posts<=2*f.height+1,invalid);
      const count=patch.getUint8(at+1);
      const top=delta<=previous?previous+delta:delta;
      check(top>=end&&top+count<=f.height&&at+4+count<=patch.byteLength,invalid);
      let dest=(f.y+top)*width+x;
      for(let j=0;j<count;j++,dest+=width){
        const slot=patch.getUint8(at+3+j);
        indices[dest]=slot;
        rgba[4*dest]=colors[3*slot];
        rgba[4*dest+1]=colors[3*slot+1];
        rgba[4*dest+2]=colors[3*slot+2];
        rgba[4*dest+3]=255;
      }
      at+=count+4;
      previous=top;
      end=top+count;
    }
  }
}

async function decodePNG({image,frame:f},{width,rgba,indices},colors){
  const {palette,alpha,depth,packed}=image;
  const mask=(1<<depth)-1;
  // The PNG can reserve a different RGB value for a transparent slot.
  // Visible slots must agree with the sheet's single PLAYPAL bank.
  const matches=Array.from({length:palette.length/3},(_,i)=>{
    const p=3*i;
    return alpha?.[i]===0||palette[p]===colors[p]&&palette[p+1]===colors[p+1]&&palette[p+2]===colors[p+2];
  });
  const invalid='Embedded PNG colour outside PLAYPAL in '+f.source.lump+'.';
  await inflateRows(packed,Math.ceil(f.width*depth/8),f.height,1,(y,row)=>{
    let dest=(f.y+y)*width+f.x+(f.source.mirrored?f.width-1:0);
    const step=f.source.mirrored?-1:1;
    for(let x=0;x<f.width;x++,dest+=step){
      const bit=x*depth,slot=(row[bit>>>3]>>>(8-depth-(bit&7)))&mask;
      check(matches[slot],invalid);
      indices[dest]=slot;
      rgba[dest*4]=palette[slot*3];
      rgba[dest*4+1]=palette[slot*3+1];
      rgba[dest*4+2]=palette[slot*3+2];
      rgba[dest*4+3]=alpha?.[slot]??255;
    }
  });
}

export async function readDoom(bytes,id){
  const {wadType,families,colors}=catalog(bytes);
  const family=families.get(id);
  check(family,'Choose a sprite family from this WAD.');
  const {views,duplicates}=family,warnings=[];
  if(duplicates)warnings.push('Duplicate sprite views. Using the last definition for each view.');
  check(views.size<=256,'Use up to 256 frames per sprite family.');
  const pngs={data:new Map(),total:0};
  const patches=[...views.values()].sort(byName).map(v=>header(bytes,v,pngs));
  const frames=patches.map(item=>item.frame);
  for(const f of frames)check(!f.source.rotation||!views.has(f.pose+'0'),
    'Conflicting single and directional views for '+f.pose+'.');
  const {width,height}=arrange(frames,warnings);
  const atlas={width,height,rgba:new Uint8ClampedArray(4*width*height),indices:new Uint8Array(width*height)};
  for(const item of patches){
    if(item.image)await decodePNG(item,atlas,colors);
    else decode(item,atlas,colors);
  }
  const palette=Array.from({length:256},(_,i)=>{
    const rgb=colors[3*i]*65536+colors[3*i+1]*256+colors[3*i+2];
    return '#'+rgb.toString(16).padStart(6,'0').toUpperCase();
  });
  const origin={kind:'doom',id,label:id,wadType,palette,paletteIndex:0};
  return {...atlas,frames,origin,warnings};
}
