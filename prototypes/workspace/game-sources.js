// File objects and paths never leave the browser. Resolve only files explicitly
// supplied in a picker, without interpreting mod contents as scripts or URLs.
import {listDoom,readDoom} from './doom-import.js';
import {listDuke,readDuke} from './duke-import.js';
import {listFlare,readFlare,applyFlareTint} from './flare-import.js';
import {flarePixels} from './flare-png.js';

const limit=16_777_216,MiB=1024*1024;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const basename=name=>name.split('/').at(-1);
const pathOf=file=>file.webkitRelativePath||file.name;
const rank=path=>/(^|\/)empyrean_campaign\//i.test(path)?2:/(^|\/)fantasycore\//i.test(path)?1:0;

export async function pngHeader(file,game=false){
  check(file.size<=32*MiB,'Choose a PNG up to 32 MiB.');
  const header=new Uint8Array(await file.slice(0,24).arrayBuffer());
  check(header.length===24&&header.slice(0,8).join()==='137,80,78,71,13,10,26,10'&&
    String.fromCharCode(...header.slice(12,16))==='IHDR','Choose a valid PNG sheet.');
  const view=new DataView(header.buffer);
  const width=view.getUint32(16),height=view.getUint32(20);
  check(width&&height&&width<=8192&&height<=8192&&width*height<=(game?6144**2:limit),
    game?'The FLARE atlas exceeds 8,192 px per side or 37,748,736 pixels.':
      'Use up to 8,192 px per side and 16,777,216 pixels total.');
  return {width,height};
}

async function archiveBytes(file,kind){
  check(file?.size&&file.size<=128*MiB,'Choose a '+(kind==='duke'?'GRP':'WAD')+' up to 128 MiB.');
  return new Uint8Array(await file.arrayBuffer());
}

export function findImage(files,image){
  const key=image.toLowerCase(),name=basename(key);
  const exact=files.filter(({path})=>path===key||path.endsWith('/'+key));
  if(exact.length){
    const priority=Math.max(...exact.map(f=>rank(f.path)));
    const best=exact.filter(f=>rank(f.path)===priority);
    check(best.length===1,'Multiple matches for '+image+'. Select only one mods folder.');
    return best[0];
  }
  // When selecting individual files the picker supplies no parent paths.
  const loose=files.filter(f=>f.path===name);
  check(loose.length<=1,'Multiple files named '+name+'. Open the mods folder to resolve paths.');
  check(loose.length,'Missing '+image+'. Select the mods folder with images and animation files.');
  return loose[0];
}

function bounds(frames){
  const x=Math.min(...frames.map(f=>f.x)),y=Math.min(...frames.map(f=>f.y));
  return {x,y,width:Math.max(...frames.map(f=>f.x+f.width))-x,height:Math.max(...frames.map(f=>f.y+f.height))-y};
}

// Keep whole timeslices together. Large Empyrean atlases are read in windows
// without scaling the art, splitting directions, or raising PNG editor limits.
export function atlasParts(frames,width,height){
  if(width*height<=limit)return [{first:0,end:frames.length,x:0,y:0,width,height}];
  const parts=[];
  for(let i=0;i<frames.length;){
    const first=i;
    let rect;
    while(i<frames.length){
      let next=i+1;
      while(next<frames.length&&frames[next].source.frame===frames[i].source.frame)next++;
      const window=bounds(frames.slice(first,next));
      if(window.width*window.height>limit)break;
      rect=window;
      i=next;
    }
    check(i>first,'A single pose is too large for the sheet editor.');
    parts.push({first,end:i,...rect});
  }
  return parts;
}

export async function gameCatalog(files){
  check(files.length>0&&files.length<=32768,'Select a WAD, Duke3D GRP, FLARE files or one mods folder.');
  const archive=files.find(f=>/\.(wad|grp)$/i.test(f.name)&&!f.webkitRelativePath);
  if(archive){
    const duke=/\.grp$/i.test(archive.name),kind=duke?'duke':'doom';
    check(files.length===1,'Open one '+(duke?'GRP':'WAD')+' at a time.');
    const bytes=await archiveBytes(archive,kind);
    const entries=(duke?listDuke(bytes):listDoom(bytes)).map(item=>({...item,file:archive,
      kind,name:item.id+'.png',game:{kind,id:item.id}}));
    check(entries.length,duke?'No usable Duke3D tiles were found.':'No sprite families were found in this WAD.');
    return {title:archive.name,kind,entries,warnings:[]};
  }
  const descriptors=new Map(),images=[];
  let bytes=0;
  for(const file of files){
    const path=pathOf(file);
    if(/(^|\/)\./.test(path))continue;
    if(/\.png$/i.test(path))images.push({file,path:path.toLowerCase()});
    else if(/\.txt$/i.test(path)&&(!file.webkitRelativePath||/(^|\/)animations\//i.test(path))){
      bytes+=file.size;
      check(bytes<=16*MiB&&file.size<=MiB&&descriptors.size<2048,'Too much animation data. Select only the FLARE mods folder.');
      check(!descriptors.has(path),'Duplicate '+path+'. Choose the mods folder to preserve paths.');
      descriptors.set(path,file);
    }
  }
  check(descriptors.size&&images.length,'Choose a FLARE mods folder or select animation TXT and PNG files together.');
  const paths=[...descriptors.keys()];
  for(let i=0;i<paths.length;i+=16)await Promise.all(paths.slice(i,i+16).map(async path=>{
    descriptors.set(path,await descriptors.get(path).text());
  }));
  const parsed=listFlare(descriptors);
  const warnings=new Set(parsed.warnings),entries=[],sizes=new Map();
  const references=[];
  for(const entry of parsed.entries){
    try{
      const {file}=findImage(images,entry.image);
      references.push({entry,file});
      sizes.set(file,null);
    }catch(error){warnings.add(error.message);}
  }
  const pngs=[...sizes.keys()];
  for(let i=0;i<pngs.length;i+=16)await Promise.all(pngs.slice(i,i+16).map(async file=>{
    try{sizes.set(file,await pngHeader(file,true));}
    catch(error){warnings.add(file.name+' · '+error.message);}
  }));
  for(const {entry,file} of references){
    const dimensions=sizes.get(file);
    if(!dimensions)continue;
    try{
      const {width,height}=dimensions;
      const {frames}=readFlare(entry,width,height);
      const parts=atlasParts(frames,width,height);
      const stem=entry.path.replace(/\.txt$/i,'').split('/').slice(-2).filter(s=>s!=='animations').join('-');
      parts.forEach((part,index)=>{
        const suffix=parts.length===1?'':' · '+(index+1)+'/'+parts.length;
        const name=stem+'-'+entry.clip+(suffix?'-part'+(index+1):'')+'.png';
        const count=part.end-part.first;
        const detail=entry.detail.replace(/^\d+ crops/,count+' crops');
        entries.push({kind:'flare',file,name,id:entry.id+suffix,label:entry.label+suffix,
          detail,count,game:{kind:'flare',entry,index}});
      });
    }catch(error){warnings.add(entry.label+' · '+error.message);}
  }
  check(entries.length,[...warnings][0]||'No readable FLARE animations. Check your PNG and TXT files.');
  return {title:'FLARE · '+(files[0].webkitRelativePath?.split('/')[0]||'Selected files'),kind:'flare',
    entries,warnings:[...warnings]};
}

export async function decodePNG(file,size,window={x:0,y:0,...size}){
  const {x,y,width,height}=window;
  const image=await createImageBitmap(file);
  const surface=new OffscreenCanvas(width,height);
  const ctx=surface.getContext('2d',{willReadFrequently:true});
  try{
    check(image.width===size.width&&image.height===size.height,'Image orientation changed the sheet size.');
    ctx.drawImage(image,x,y,width,height,0,0,width,height);
  }finally{image.close();}
  const rgba=ctx.getImageData(0,0,width,height).data;
  surface.width=surface.height=1;
  return rgba;
}

export async function gameSheet(file,game){
  let data;
  if(game.kind==='doom'||game.kind==='duke'){
    const bytes=await archiveBytes(file,game.kind);
    data=game.kind==='duke'?readDuke(bytes,game.id):await readDoom(bytes,game.id);
  }else{
    const size=await pngHeader(file,true);
    const clip=readFlare(game.entry,size.width,size.height);
    const parts=atlasParts(clip.frames,size.width,size.height);
    const window=parts[game.index];
    check(window,'The source changed. Select the clip again.');
    const {x,y,width,height,first,end}=window;
    const frames=clip.frames.slice(first,end).map(f=>({...f,x:f.x-x,y:f.y-y}));
    const rgba=await flarePixels(file,size,window)??await decodePNG(file,size,window);
    applyFlareTint(rgba,clip.origin);
    data={...clip,width,height,rgba,frames,origin:{...clip.origin,atlas:size,window,part:game.index+1,parts:parts.length}};
  }
  data.origin={...data.origin,filename:file.name};
  data.frames=data.frames.map((frame,nativeIndex)=>({...frame,nativeIndex}));
  return data;
}
