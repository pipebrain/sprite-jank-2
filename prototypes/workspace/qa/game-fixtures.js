import {crc32,deflateSync} from 'node:zlib';

const colors=Buffer.alloc(768);
colors.set([3,13,23],0);
colors.set([10,20,30],3);
colors.set([10,20,30],6);
colors.set([223,240,251],765);

// Custom indexed fixtures keep duplicate swatches, hidden RGB and partial
// alpha observable. Construct native PNG chunks independently of the reader.
function chunk(type,bytes=Buffer.alloc(0)){
  const out=Buffer.alloc(12+bytes.length);
  out.writeUInt32BE(bytes.length);
  out.write(type,4);
  out.set(bytes,8);
  out.writeUInt32BE(crc32(out.subarray(4,-4)),out.length-4);
  return out;
}
function anchor(x,y){
  const offsets=Buffer.alloc(8);
  offsets.writeInt32BE(x);
  offsets.writeInt32BE(y,4);
  return chunk('grAb',offsets);
}
function indexed({width=3,height=2,depth=8,kind=3,interlace=0,offset=anchor(-1,2),
  palette=colors.subarray(0,12),alpha=[255,90,255,0],raw=[0,1,2,3,1,3,255,254]}={}){
  const info=Buffer.alloc(13);
  info.writeUInt32BE(width);
  info.writeUInt32BE(height,4);
  info.set([depth,kind,0,0,interlace],8);
  const plte=Buffer.from(palette);
  if(plte.length===12)plte.set([53,74,90],9);
  const data=deflateSync(Buffer.from(raw));
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',info),
    ...(offset?[offset]:[]),chunk('PLTE',plte),chunk('tRNS',Buffer.from(alpha)),
    chunk('IDAT',data.subarray(0,4)),chunk('IDAT',data.subarray(4)),chunk('IEND')]);
}

// Synthetic Build files generated in memory. Tests need no installed games.
function grp(entries){
  const dir=Buffer.alloc(16+16*entries.length);
  dir.write('KenSilverman');
  dir.writeUInt32LE(entries.length,12);
  entries.forEach(([name,data],i)=>{
    dir.write(name,16+16*i,12);
    dir.writeUInt32LE(data.length,28+16*i);
  });
  return Buffer.concat([dir,...entries.map(([,data])=>data)]);
}
function art(start,tiles){
  const n=tiles.length,meta=Buffer.alloc(16+n*8);
  meta.writeUInt32LE(1,0);
  meta.writeUInt32LE(start,8);
  meta.writeUInt32LE(start+n-1,12);
  const parts=[meta];
  tiles.forEach((t,i)=>{
    if(!t)return;
    meta.writeUInt16LE(t.width??1,16+i*2);
    meta.writeUInt16LE(t.height??1,16+(i+n)*2);
    const offset=16+4*(n+i);
    meta[offset]=t.animation??0;
    meta.writeInt8(t.x??0,offset+1);
    meta.writeInt8(t.y??0,offset+2);
    meta[offset+3]=t.speed??0;
    parts.push(Buffer.from(t.indices??[i]));
  });
  return Buffer.concat(parts);
}

export {colors,indexed,chunk,anchor,grp,art};
