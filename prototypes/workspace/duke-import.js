import {dukePoses} from './duke-poses.js';

const maxSide=8192,maxPixels=16_777_216;
const check=(ok,message)=>{if(!ok)throw Error(message);};
const nameOf=bytes=>String.fromCharCode(...bytes).split('\0',1)[0].toUpperCase();
const modes=['none','oscillating','forward','backward'];
const directions=['All','S','SW','W','NW','N','NE','E','SE'];

function readArt(view,{name,offset,size},tiles,ranges){
  const invalid='Invalid Build tile data in '+name+'.';
  check(size>=16&&view.getUint32(offset,true)===1,invalid);
  // The legacy total at +4 varies between ART files. Only the inclusive
  // local range determines the number of entries in each of the three arrays.
  const first=view.getUint32(offset+8,true),last=view.getUint32(offset+12,true);
  const count=last-first+1,start=offset+16;
  let pos=start+8*count;
  check(last<32768&&count>0&&pos<=offset+size,invalid);
  for(let i=0;i<count;i++){
    const tile=first+i;
    check(!ranges[tile],'Overlapping ART tile ranges.');
    ranges[tile]=1;
    const width=view.getUint16(start+2*i,true),height=view.getUint16(start+2*(count+i),true);
    if(!width&&!height)continue;
    const pixels=width*height,meta=start+4*(count+i);
    check(width&&height&&width<=maxSide&&height<=maxSide&&pixels<=maxPixels&&pos+pixels<=offset+size,invalid);
    const picanm=view.getUint32(meta,true);
    const xOffset=view.getInt8(meta+1),yOffset=view.getInt8(meta+2);
    const type=modes[(picanm>>6)&3],speed=(picanm>>24)&15;
    const animation={type,frames:type==='none'?1:(picanm&63)+1,speed};
    tiles.set(tile,{tile,art:name,width,height,pos,xOffset,yOffset,picanm,animation});
    pos+=pixels;
  }
}

function catalog(bytes){
  check(bytes instanceof Uint8Array&&bytes.length>=16&&nameOf(bytes.subarray(0,12))==='KENSILVERMAN',
    'Choose a Duke Nukem 3D GRP archive.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const count=view.getUint32(12,true);
  let offset=16+16*count;
  check(count&&count<=65536&&offset<=bytes.length,'Invalid or oversized GRP directory.');
  const files=new Map();
  for(let i=0;i<count;i++){
    const at=16+16*i,name=nameOf(bytes.subarray(at,at+12)),size=view.getUint32(at+12,true);
    check(offset+size<=bytes.length,'A GRP entry falls outside the archive.');
    if(name==='PALETTE.DAT'||name==='DEFS.CON'||/^TILES\d{3}\.ART$/.test(name)){
      check(!files.has(name),'Duplicate GRP entry '+name+'.');
      files.set(name,{name,offset,size});
    }
    offset+=size;
  }
  const pal=files.get('PALETTE.DAT');
  check(pal?.size>=768,'Choose a self-contained Duke3D GRP with PALETTE.DAT.');
  const colors=bytes.subarray(pal.offset,pal.offset+768);
  check(colors.every(c=>c<64),'Expected a six-bit VGA palette in PALETTE.DAT.');
  const tiles=new Map(),ranges=new Uint8Array(32768);
  for(const file of files.values())if(file.name.endsWith('.ART'))readArt(view,file,tiles,ranges);
  check(tiles.size,'This GRP contains no readable TILESnnn.ART tiles.');

  // A different Build title may use the same tile IDs. Recognize stock
  // actor numbers only from literal definitions, without executing CON.
  const defs=files.get('DEFS.CON'),numbers=new Map();
  if(defs&&defs.size<=1_048_576){
    const text=new TextDecoder().decode(bytes.subarray(defs.offset,defs.offset+defs.size));
    for(const hit of text.matchAll(/^[ \t]*define[ \t]+(\w+)[ \t]+(\d+)\b/gim)){
      numbers.set(hit[1].toUpperCase(),Number(hit[2]));
    }
  }
  const actors=dukePoses(tiles).filter(a=>numbers.get(a.id)===a.base);
  return {actors,tiles,colors};
}

function animationTiles(tiles,item){
  const {frames,type}=item.animation;
  if(frames===1)return;
  const sequence=[];
  for(let i=0;i<frames;i++){
    const tile=item.tile+(type==='backward'?-i:i);
    if(!tiles.has(tile))return;
    sequence.push(tile);
  }
  // An oscillating animation reuses the same drawings in reverse.
  // Retain its playback type and present each distinct frame once.
  return sequence;
}

export function listDuke(bytes){
  const {actors,tiles}=catalog(bytes);
  const entries=actors.map(({id,label,base,frames})=>{
    const poses=frames.length/8;
    return {id,label,count:frames.length,detail:'Tile '+base+' · '+poses+(poses===1?' pose':' poses')+' · '+poses*3+' mirrored'};
  });
  const ordered=[...tiles.values()].sort((a,b)=>a.tile-b.tile);
  for(const item of ordered){
    const sequence=animationTiles(tiles,item);
    if(sequence)entries.push({id:'anim-'+item.tile,label:'Animation '+item.tile,count:sequence.length,
      detail:item.animation.type+' · '+sequence.length+' frames · '+item.art});
  }
  for(const {tile,art,width,height} of ordered){
    entries.push({id:'tile-'+tile,label:'Tile '+tile,count:1,detail:art+' · '+width+' × '+height});
  }
  return entries;
}

function sheet(actors,tiles,id){
  const actor=actors.find(item=>item.id===id);
  if(actor)return actor;
  const match=/^(tile|anim)-(\d+)$/.exec(id);
  const item=match&&tiles.get(Number(match[2]));
  const isSequence=match?.[1]==='anim';
  const sequence=item&&(isSequence?animationTiles(tiles,item):[item.tile]);
  check(sequence,'Choose a tile, animation or actor from this GRP.');
  const label=(isSequence?'Animation ':'Tile ')+item.tile;
  return {label,frames:sequence.map((tile,i)=>({tile,angle:'All',mirrored:false,
    pose:isSequence?'Frame '+(i+1):label})),animation:isSequence?item.animation:undefined};
}

function arrange(frames){
  const columns=frames[0].source.rotation?8:Math.ceil(Math.sqrt(frames.length));
  let width=0,height=0;
  for(let i=0;i<frames.length;i+=columns){
    const row=frames.slice(i,i+columns),h=Math.max(...row.map(f=>f.height));
    let x=0;
    for(const f of row){
      f.x=x;f.y=height+h-f.height;
      x+=f.width+8;
    }
    width=Math.max(width,x-8);
    height+=h+8;
  }
  height-=8;
  check(width<=maxSide&&height<=maxSide&&width*height<=maxPixels,
    'This Duke3D sheet exceeds the editor limits. Open individual tiles instead.');
  return {width,height};
}

export function readDuke(bytes,id){
  const {actors,tiles,colors}=catalog(bytes);
  const group=sheet(actors,tiles,id);
  const frames=group.frames.map(({tile,pose,angle,mirrored},index)=>{
    const {width,height,art,xOffset,yOffset,picanm,animation}=tiles.get(tile);
    // Build face sprites use an integer centre and a floor anchor. A
    // horizontal flip changes the offset sign, including on odd widths.
    const pivotX=Math.floor(width/2)+(mirrored?-xOffset:xOffset),pivotY=height+yOffset;
    check(Math.abs(pivotX)<=maxSide&&Math.abs(pivotY)<=maxSide,'Tile pivot exceeds the sheet limits.');
    const rotation=directions.indexOf(angle);
    const name=rotation?id+' '+pose+' '+angle:'Tile '+tile;
    return {width,height,pivotX,pivotY,name,pose,angle,enabled:true,
      source:{art,tile,xOffset,yOffset,picanm,animation,mirrored,rotation,direction:angle,
        frame:rotation?Math.floor(index/8):index}};
  });
  const {width,height}=arrange(frames);
  const indices=new Uint8Array(width*height).fill(255),rgba=new Uint8ClampedArray(width*height*4);
  for(const f of frames){
    let src=tiles.get(f.source.tile).pos;
    for(let col=0;col<f.width;col++){
      const x=f.x+(f.source.mirrored?f.width-1-col:col);
      let at=f.y*width+x;
      for(let row=0;row<f.height;row++,at+=width){
        const slot=bytes[src++];
        if(slot===255)continue;
        indices[at]=slot;
        for(let c=0;c<3;c++)rgba[4*at+c]=colors[3*slot+c]*4;
        rgba[4*at+3]=255;
      }
    }
  }
  const palette=Array.from({length:256},(_,i)=>{
    const rgb=(colors[3*i]*65536+colors[3*i+1]*256+colors[3*i+2])*4;
    return '#'+rgb.toString(16).padStart(6,'0').toUpperCase();
  });
  const origin={kind:'duke',id,label:group.label,palette,paletteIndex:0,transparentIndex:255};
  if(group.animation)origin.animation=group.animation;
  return {width,height,frames,rgba,indices,origin,warnings:[]};
}
