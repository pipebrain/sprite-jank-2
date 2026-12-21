// Optional integration check for the original Freedoom 0.13.0 IWADs and
// FLARE 1.15 mods directory. Read local fixtures in place, write nothing.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,openSync,readSync,closeSync,openAsBlob} from 'node:fs';
import {join,basename,sep} from 'node:path';

// Read the original patch columns into a signed index plane. Both IWADs use
// short patches, so no extended tall-post convention is needed in this check.
function checkPatch(sheet,frame,patch,playpal,mirrored){
  const {x,y,width,height,pivotX,pivotY,source,name}=frame;
  const left=patch.readInt16LE(4),top=patch.readInt16LE(6);
  assert.deepEqual([width,height],[patch.readUInt16LE(),patch.readUInt16LE(2)],name);
  assert.deepEqual([source.leftOffset,source.topOffset,pivotX,pivotY],[left,top,mirrored?width-left:left,top],name);
  assert(x>=0&&y>=0&&x+width<=sheet.width&&y+height<=sheet.height&&height<255,name);
  const expected=new Int16Array(width*height).fill(-1);
  for(let col=0;col<width;col++){
    let p=patch.readUInt32LE(8+col*4);
    while(patch.readUInt8(p)!==255){
      const row=patch[p],length=patch[p+1];
      assert(row+length<=height,name);
      expected.set(patch.subarray(p+3,p+3+length),col*height+row);
      p+=length+4;
    }
  }
  for(let dx=0;dx<width;dx++)for(let dy=0;dy<height;dy++){
    const slot=expected[(mirrored?width-1-dx:dx)*height+dy];
    const i=(y+dy)*sheet.width+x+dx;
    assert.equal(sheet.rgba[4*i+3],slot<0?0:255,name);
    if(slot<0)continue;
    assert.equal(sheet.indices[i],slot,name);
    for(let c=0;c<3;c++)assert.equal(sheet.rgba[4*i+c],playpal[slot*3+c],name);
  }
}

async function checkWad(path){
  const {listDoom,readDoom}=await import('../doom-import.js');
  const wad=readFileSync(path),directory=wad.readUInt32LE(8);
  assert.equal(wad.toString('ascii',0,4),'IWAD');
  const lumps=Array.from({length:wad.readUInt32LE(4)},(_,index)=>{
    const p=directory+16*index,start=wad.readUInt32LE(p);
    return {index,name:wad.toString('ascii',p+8,p+16).replace(/\0+$/,''),
      data:wad.subarray(start,start+wad.readUInt32LE(p+4))};
  });
  const playpal=lumps.find(l=>l.name==='PLAYPAL').data;
  const colours=Array.from({length:256},(_,i)=>'#'+playpal.toString('hex',3*i,3*i+3));
  const sprites=lumps.slice(lumps.find(l=>l.name==='S_START').index+1,lumps.find(l=>l.name==='S_END').index);
  const expected=new Map();
  for(const sprite of sprites){
    expected.set(sprite.name.slice(0,6),{sprite,mirrored:false});
    if(sprite.name.length===8)expected.set(sprite.name.slice(0,4)+sprite.name.slice(6),{sprite,mirrored:true});
  }
  const bytes=new Uint8Array(wad.buffer,wad.byteOffset,wad.length),catalog=listDoom(bytes);
  const directions=['All','S','SW','W','NW','N','NE','E','SE'];
  const views=expected.size;
  assert(views>0,'Empty sprite namespace');
  let pixels=0;
  for(const {id,count} of catalog){
    const sheet=await readDoom(bytes,id);
    assert.deepEqual(sheet.origin.palette.map(c=>c.toLowerCase()),colours,id);
    assert.equal(sheet.frames.length,count,id);
    for(const frame of sheet.frames){
      const {name,source}=frame;
      assert(name.startsWith(id)&&expected.has(name),name);
      const {sprite,mirrored}=expected.get(name);
      assert.deepEqual([source.lumpIndex,source.lump,source.mirrored],[sprite.index,sprite.name,mirrored],name);
      assert.deepEqual([source.frame,source.rotation,frame.pose,frame.angle],
        [name[4],+name[5],name.slice(0,5),directions[+name[5]]],name);
      checkPatch(sheet,frame,sprite.data,playpal,mirrored);
      pixels+=frame.width*frame.height;
      expected.delete(name);
    }
  }
  assert.equal(expected.size,0,'Missing '+[...expected.keys()].slice(0,5).join(', '));
  console.log(basename(path),{families:catalog.length,patches:sprites.length,views,mirrored:views-sprites.length,pixels});
}

function pngSize(path){
  const fd=openSync(path,'r'),header=Buffer.alloc(24);
  try{assert.equal(readSync(fd,header),24,path);}finally{closeSync(fd);}
  assert.equal(header.toString('hex',0,8),'89504e470d0a1a0a',path);
  return [header.readUInt32BE(16),header.readUInt32BE(20)];
}

// This oracle targets the shipped, packed descriptors. Includes in these
// releases are one level deep. Keep the raw frame tuples for comparison.
async function checkFlare(root){
  const {listFlare,readFlare}=await import('../flare-import.js');
  const {gameCatalog,atlasParts}=await import('../game-sources.js');
  const files=new Map(),paths=new Map(),sizes=new Map(),handles=[];
  for(const mod of ['fantasycore','empyrean_campaign']){
    for(const local of readdirSync(join(root,mod),{recursive:true})){
      const relative=local.split(sep).join('/');
      if(relative.includes('/.')||!/^(animations\/.*\.txt|images\/.*\.png)$/.test(relative))continue;
      const key='mods/'+mod+'/'+relative;
      paths.set(relative,key);
      const blob=await openAsBlob(join(root,mod,local));
      handles.push(Object.assign(blob,{name:basename(local),webkitRelativePath:key}));
      if(relative.endsWith('.txt'))files.set(key,readFileSync(join(root,mod,local),'utf8'));
    }
  }
  const {entries}=listFlare(files),remaining=new Map(entries.map(e=>[e.path+'#'+e.clip,e]));
  assert.equal(remaining.size,entries.length,'Duplicate FLARE clips');
  let frames=0,reused=0;
  for(const [path,raw] of files){
    const text=raw.replace(/^INCLUDE (\S+)\s*$/gm,(_,file)=>files.get(paths.get(file)));
    const images=new Map([...text.matchAll(/^image=([^,\s]+)(?:,(\w+))?/gm)].map(([,image,tag])=>[tag,image]));
    if(!images.size)continue;
    const tint=(text.match(/^color_mod=(.+)/m)?.[1]||'255,255,255').split(',').map(Number);
    const alpha=Number(text.match(/^alpha_mod=(\d+)/m)?.[1]||255);
    for(const section of text.split(/^\[/m).slice(1)){
      const clip=section.split(']')[0],key=path+'#'+clip,entry=remaining.get(key);
      assert(entry,key);
      remaining.delete(key);
      const native=[...section.matchAll(/^frame=(.+)/gm)].map(match=>match[1].split(','));
      for(const row of native)assert.equal(entry.image,images.get(row[8]),key);
      const [,n,unit]=section.match(/^duration=(\d+)(ms|s)/m);
      const duration=Number(n)*(unit==='s'?1000:1);
      const type=section.match(/^type=(\w+)/m)[1],steps=Number(section.match(/^frames=(\d+)/m)[1]);
      const file=paths.get(entry.image);
      assert(file,key);
      if(!sizes.has(file))sizes.set(file,pngSize(join(root,file.slice(5))));
      const [w,h]=sizes.get(file),sheet=readFlare(entry,w,h);
      const meta=sheet.origin;
      assert.deepEqual([meta.frameCount,meta.durationMs,meta.type,meta.colorMod,meta.alphaMod],
        [steps,duration,type,tint,alpha],key);
      assert.equal(meta.activeFrame?.toString(),section.match(/^active_frame=(\w+)/m)?.[1],key);
      assert.equal(meta.activeSubFrame?.toString(),section.match(/^active_sub_frame=(\w+)/m)?.[1],key);
      const slots=new Map(sheet.frames.map(f=>[f.source.frame+','+f.source.direction,f]));
      assert.deepEqual([sheet.frames.length,slots.size,entry.count],[native.length,native.length,native.length],key);
      const poses=new Map(),rects=new Set(native.map(row=>row.slice(2,6).join(',')));
      assert.equal(sheet.frames.filter(f=>f.source.reused).length,native.length-rects.size,key);
      reused+=native.length-rects.size;
      for(const row of native){
        const [time,dir,x,y,width,height,px,py]=row.map(Number);
        const f=slots.get(time+','+dir);
        assert(f&&x>=0&&y>=0&&x+width<=w&&y+height<=h,key);
        assert.deepEqual([f.x,f.y,f.width,f.height,f.pivotX,f.pivotY],[x,y,width,height,px,py],key);
        const actor=/\/animations\/(enemies|npcs|avatar)\//.test(path);
        assert.equal(f.source.screenDirection,actor?['W','NW','N','NE','E','SE','S','SW'][dir]:null,key);
        assert.equal(f.source.mapDirection,actor?['SW','W','NW','N','NE','E','SE','S'][dir]:null,key);
        if(!poses.has(time))poses.set(time,f.pose);
        assert.equal(f.pose,poses.get(time),key);
        frames++;
      }
      assert.equal(new Set(poses.values()).size,steps,key);
    }
  }
  assert.equal(remaining.size,0,'Unexpected FLARE clips');
  const result={descriptors:files.size,images:sizes.size,clips:entries.length,frames};
  assert.deepEqual(result,{descriptors:330,images:296,clips:1980,frames:70897},'Expected the complete 1.15 mods folder');

  // Exercise the same picker path as the browser, including the campaign's
  // image overrides and the multi-part windows of the large wyvern sheets.
  const catalog=await gameCatalog(handles),seen=new Map();
  for(const {file,game:{entry,index},count} of catalog.entries){
    const key=entry.path+'#'+entry.clip;
    assert.equal(file.webkitRelativePath,paths.get(entry.image),key);
    const [w,h]=sizes.get(file.webkitRelativePath);
    const {frames}=readFlare(entry,w,h);
    const part=atlasParts(frames,w,h)[index];
    assert.equal(part.first,seen.get(key)??0,key);
    assert.equal(part.end-part.first,count,key);
    assert(part.width*part.height<=16_777_216,key);
    if(part.first)assert.notEqual(frames[part.first-1].source.frame,frames[part.first].source.frame,key);
    for(const f of frames.slice(part.first,part.end))
      assert(f.x>=part.x&&f.y>=part.y&&f.x+f.width<=part.x+part.width&&f.y+f.height<=part.y+part.height,key);
    seen.set(key,part.end);
  }
  for(const entry of entries)assert.equal(seen.get(entry.path+'#'+entry.clip),entry.count,entry.id);
  console.log('FLARE 1.15',{...result,reused,sheets:catalog.entries.length});
}

const sources=process.argv.slice(2);
assert(sources.length,'Supply one or more Freedoom IWAD paths or the FLARE mods folder.');
for(const path of sources)await (/\.wad$/i.test(path)?checkWad(path):checkFlare(path));
