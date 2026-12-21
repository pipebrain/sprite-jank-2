// FLARE 1.15 stores time and direction separately, even on a packed atlas.
// Directions are in map space. The second list is the tested isometric
// projection used in Empyrean Campaign (see ../gate0/FLARE.md).
const world=['SW','W','NW','N','NE','E','SE','S'];
const screen=['W','NW','N','NE','E','SE','S','SW'];
const check=(ok,message)=>{if(!ok)throw Error(message);};
const leaf=path=>path.split('/').at(-1);
const virtualPath=path=>path.replace(/^.*\/animations\//i,'animations/');
const printable=s=>typeof s==='string'&&s.length>0&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s);

function localPath(value,ext){
  check(printable(value)&&value.length<=512&&!value.includes(':')&&!value.includes('#'),'Invalid FLARE path.');
  const path=value.replaceAll('\\','/');
  check(path.toLowerCase().endsWith(ext)&&path.split('/').every(p=>p&&p!=='.'&&p!=='..'),
    'Expected a relative '+ext+' path.');
  return path;
}
function integer(value,min,max){
  const n=Number(value);
  check(/^-?\d+$/.test(value)&&Number.isSafeInteger(n)&&n>=min&&n<=max,
    'Expected a whole number from '+min+' to '+max+'.');
  return n;
}
const fields=value=>value.split(',').map(v=>v.trim());
function tuple(value,n,min,max){
  const parts=fields(value);
  check(parts.length===n,'Expected '+n+' numbers.');
  return parts.map(p=>integer(p,min,max));
}
function milliseconds(value){
  const parts=/^(\d+(?:\.\d+)?)(ms|s)$/.exec(value);
  check(parts,'Expected a duration in ms or s.');
  const ms=Number(parts[1])*(parts[2]==='s'?1000:1);
  check(ms>0&&ms<=2147483647,'Invalid duration.');
  return ms;
}

// INCLUDE only resolves to selected local files. A flat multi-file selection
// has no directories, so accept a bare filename only when it is unambiguous.
function indexFiles(files,warnings){
  const items=[],lookup=new Map();
  for(const [path,text] of files){
    try{
      const clean=localPath(path,'.txt');
      check(typeof text==='string'&&text.length<=1024*1024,'Animation file exceeds 1 MiB.');
      const key=virtualPath(clean);
      const rank=/(^|\/)empyrean_campaign\//.test(clean)?2:/(^|\/)fantasycore\//.test(clean)?1:0;
      const item={path,key,rank,lines:text.replace(/^\uFEFF/,'').split(/\r\n?|\n/)
        .map(line=>line.split('#',1)[0].trim()).filter(Boolean)};
      items.push(item);
      if(!lookup.has(key)||lookup.get(key).rank<rank)lookup.set(key,item);
    }catch(e){warnings.push(leaf(String(path))+': '+e.message);}
  }
  function expand(item){
    const includes=[],lines=[],seen=new Set();
    function visit(file){
      check(!seen.has(file),'Circular or duplicate INCLUDE of '+file.path+'.');
      check(seen.size<32,'Too many nested animation files.');
      seen.add(file);
      for(const line of file.lines){
        if(/^INCLUDE\s/.test(line)){
          const name=localPath(line.slice(7).trim(),'.txt');
          const ref=lookup.get(name)||lookup.get(leaf(name));
          check(ref,'Missing INCLUDE '+name+'. Select its base animation too.');
          includes.push(ref.path);
          visit(ref);
        }else{
          check(lines.length<16384,'Too many animation lines.');
          lines.push(line);
        }
      }
    }
    visit(item);
    return {lines,includes};
  }
  return {items,expand};
}

function sections(lines){
  const header={images:new Map(),colorMod:[255,255,255],alphaMod:255};
  const clips=new Map();
  let section;
  for(const line of lines){
    if(line.startsWith('[')){
      const clip=line.slice(1,-1).trim();
      check(line.endsWith(']')&&/^[\w .-]{1,64}$/.test(clip)&&!clips.has(clip),'Invalid or duplicate animation name.');
      section={clip,frames:[]};
      clips.set(clip,section);
      continue;
    }
    const split=line.indexOf('=');
    check(split>0,'Expected key=value in the animation.');
    const key=line.slice(0,split).trim(),value=line.slice(split+1).trim();
    switch(key){
      case 'image':{
        const [image,alias='',...extra]=fields(value);
        check(!extra.length&&!header.images.has(alias)&&/^[\w.-]{0,64}$/.test(alias),'Invalid or duplicate image alias.');
        header.images.set(alias,localPath(image,'.png'));
        break;
      }
      case 'color_mod':header.colorMod=tuple(value,3,0,255);break;
      case 'alpha_mod':header.alphaMod=integer(value,0,255);break;
      case 'render_size':header.renderSize=tuple(value,2,1,8192);break;
      case 'render_offset':header.renderOffset=tuple(value,2,-8192,8192);break;
      case 'frame':
        check(section,'Frame outside an animation.');
        section.frames.push(value);
        break;
      case 'frames':case 'duration':case 'position':case 'type':case 'active_frame':case 'active_sub_frame':
        check(section,'Missing animation name.');
        section[key==='frames'?'count':key]=value;
        break;
    }
  }
  return {header,clips};
}

function packedRow(text,count){
  const [step,dir,x,y,w,h,ox,oy,alias='',...extra]=fields(text);
  check(oy!==undefined&&!extra.length,'Expected eight frame fields and an optional image alias.');
  const direction=world.includes(dir)?world.indexOf(dir):integer(dir,0,7);
  return {alias,row:[integer(step,0,count-1),direction,integer(x,0,8191),integer(y,0,8191),
    integer(w,1,8192),integer(h,1,8192),integer(ox,-8192,8192),integer(oy,-8192,8192)]};
}

function describe(item,header,includes,state){
  const {clip,frames,type=null}=state;
  check(!type||['back_forth','looped','play_once'].includes(type),'Unknown animation type.');
  const frameCount=integer(state.count,1,1024);
  const durationMs=state.duration==null?null:milliseconds(state.duration);
  const marker=value=>value==null?null:value==='all'?'all':integer(value,0,8191);
  const imageRows=new Map(),seen=new Set();
  function add(alias,row){
    const image=header.images.get(alias);
    check(image,'Unknown image alias '+(alias||'(default)')+'.');
    const key=row[0]*8+row[1];
    check(!seen.has(key),'Duplicate frame and subframe.');
    seen.add(key);
    if(!imageRows.has(image))imageRows.set(image,[]);
    imageRows.get(image).push(row);
  }
  let position;
  if(frames.length){
    for(const raw of frames){
      const {alias,row}=packedRow(raw,frameCount);
      add(alias,row);
    }
  }else{
    check(header.renderSize,'Missing frame rectangles or render_size.');
    const [w,h]=header.renderSize,[ox,oy]=header.renderOffset||[0,0];
    position=integer(state.position??'0',0,8191);
    for(let i=0;i<frameCount;i++)for(let dir=0;dir<8;dir++)
      add('',[i,dir,(position+i)*w,dir*h,w,h,ox,oy]);
  }

  const entries=[];
  const subject=item.key.replace(/^animations\//,'').slice(0,-4);
  for(const [image,all] of imageRows){
    // Split long animations at time boundaries, keeping each pose's views
    // together. Preserve native step numbers across all parts.
    all.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const groups=[];
    for(let start=0;start<all.length;){
      let end=Math.min(start+256,all.length);
      while(end<all.length&&all[end-1][0]===all[end][0])end--;
      groups.push(all.slice(start,end));
      start=end;
    }
    for(const [index,rows] of groups.entries()){
      const suffix=(imageRows.size>1?' · '+image:'')+(groups.length>1?' · part '+(index+1):'');
      const label=subject+' · '+clip+suffix;
      const count=rows.length;
      const detail=[count+' crops',durationMs==null?'':durationMs+' ms',type].filter(Boolean).join(' · ');
      entries.push({id:item.path+'#'+clip+suffix,label,detail,count,image,path:item.path,clip,rows,
        frameCount,durationMs,type,includes,colorMod:header.colorMod,alphaMod:header.alphaMod,
        activeFrame:marker(state.active_frame),activeSubFrame:marker(state.active_sub_frame),
        ...(position==null?{}:{position,renderSize:header.renderSize,renderOffset:header.renderOffset||[0,0]})});
    }
  }
  return entries;
}

export function listFlare(files){
  const entries=[],warnings=[];
  const {items,expand}=indexFiles(files,warnings);
  // The byte size of a descriptor does not limit its expansion. A few lines
  // can generate thousands of grid cells and be referenced by many aliases.
  let remaining=262144,clipsLeft=16384;
  for(const item of items){
    try{
      const {lines,includes}=expand(item);
      const {header,clips}=sections(lines);
      // hero.txt supplies timing to the engine. default_unpacked.txt is a
      // commented template. Neither provides a standalone sprite image.
      if(!header.images.size)continue;
      for(const state of clips.values()){
        try{
          remaining-=state.frames.length||integer(state.count,1,1024)*8;
          if(remaining<0||--clipsLeft<0){
            warnings.push('Showing a partial FLARE catalog. Select fewer files to fit 16,384 clips and 262,144 crops.');
            return {entries,warnings};
          }
          entries.push(...describe(item,header,includes,state));
        }
        catch(e){warnings.push(item.path+' ['+state.clip+']: '+e.message);}
      }
    }catch(e){warnings.push(item.path+': '+e.message);}
  }
  return {entries,warnings};
}

export function readFlare(entry,width,height){
  const {id,label,path,image,clip,rows,frameCount,durationMs,type,colorMod,alphaMod,includes,
    activeFrame,activeSubFrame,position,renderSize,renderOffset}=entry;
  check(Number.isInteger(width)&&width>0&&width<=8192&&Number.isInteger(height)&&height>0&&height<=8192,
    'Use a FLARE PNG up to 8,192 pixels per side.');
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=256,'Use 1 to 256 crops per FLARE sheet.');
  const origin={kind:'flare',id,label,path,image,clip,frameCount,durationMs,type,colorMod,alphaMod,includes,
    activeFrame,activeSubFrame,atlasWidth:width,atlasHeight:height,
    ...(position==null?{}:{position,renderSize,renderOffset})};
  // Powers and loot use the second frame field for effects and variants.
  // Never supply invented angles for these subframes.
  const directional=clip!=='power'&&!/(^|\/)(powers|loot)\//i.test(image);
  const actor=leaf(path).slice(0,-4).slice(0,42);
  const used=new Set(),warnings=[];
  const frames=rows.map(([frame,direction,x,y,w,h,offsetX,offsetY])=>{
    check([frame,direction,x,y,w,h,offsetX,offsetY].every(Number.isInteger)&&
      frame>=0&&frame<frameCount&&direction>=0&&direction<8&&Math.abs(offsetX)<=8192&&Math.abs(offsetY)<=8192,
      'Invalid FLARE frame metadata.');
    check(x>=0&&y>=0&&w>0&&h>0&&x+w<=width&&y+h<=height,'Frame '+frame+' / '+direction+' exceeds '+image+'.');
    const mapDirection=directional?world[direction]:null;
    const screenDirection=directional?screen[direction]:null;
    const key=[x,y,w,h].join(',');
    const reused=used.has(key);
    used.add(key);
    const pose=clip+'-'+String(frame+1).padStart(2,'0');
    const name=actor+'-'+pose+'-'+(screenDirection||('slot'+direction));
    return {name,pose,angle:screenDirection||'',x,y,width:w,height:h,pivotX:offsetX,pivotY:offsetY,enabled:true,
      source:{frame,direction,mapDirection,screenDirection,x,y,width:w,height:h,offsetX,offsetY,reused}};
  });
  if(used.size<frames.length)warnings.push('Some slots reuse the same source pixels. Check them before combining views.');
  return {frames,origin,warnings};
}

// FLARE's colour and alpha multipliers apply to unpremultiplied channels.
// Give the caller control over when to apply the descriptor to its PNG.
export function applyFlareTint(rgba,{colorMod=[255,255,255],alphaMod=255}){
  const [r,g,b]=colorMod;
  if(r===255&&g===255&&b===255&&alphaMod===255)return rgba;
  for(let i=0;i<rgba.length;i+=4){
    rgba[i]=Math.floor(rgba[i]*r/255);
    rgba[i+1]=Math.floor(rgba[i+1]*g/255);
    rgba[i+2]=Math.floor(rgba[i+2]*b/255);
    rgba[i+3]=Math.floor(rgba[i+3]*alphaMod/255);
  }
  return rgba;
}
