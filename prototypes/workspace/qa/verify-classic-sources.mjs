// Optional, read-only checks for local game files. No artwork in the test suite.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {inflateSync} from 'node:zlib';
import {listDoom,readDoom} from '../doom-import.js';
import {listDuke,readDuke} from '../duke-import.js';
import {defaultSetup} from '../pose-inputs.js';

// Independent readback for the indexed, unfiltered PNG in the Chex 3 release.
// Compare the packed indices as well as RGBA, including transparent pixels.
function checkChex(wad,sheet,f){
  const entry=wad.readUInt32LE(8)+16*f.source.lumpIndex;
  const offset=wad.readUInt32LE(entry);
  const png=wad.subarray(offset,offset+wad.readUInt32LE(entry+4));
  assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
  const chunks=new Map(),packed=[];
  for(let i=8;i<png.length;){
    const length=png.readUInt32BE(i),kind=png.toString('ascii',i+4,i+8);
    const data=png.subarray(i+8,i+8+length);
    if(kind==='IDAT')packed.push(data);
    else chunks.set(kind,data);
    i+=12+length;
  }
  const header=chunks.get('IHDR'),pivot=chunks.get('grAb');
  assert.deepEqual([header[8],header[9],header[12]],[8,3,0]);
  assert.deepEqual([f.width,f.height,f.pivotX,f.pivotY],
    [header.readUInt32BE(),header.readUInt32BE(4),pivot.readInt32BE(),pivot.readInt32BE(4)]);
  const rgb=chunks.get('PLTE'),alpha=chunks.get('tRNS'),stride=f.width+1;
  const pixels=inflateSync(Buffer.concat(packed),{maxOutputLength:stride*f.height});
  assert.equal(pixels.length,stride*f.height);
  for(let y=0;y<f.height;y++){
    assert.equal(pixels[y*stride],0);
    for(let x=0;x<f.width;x++){
      const i=(f.y+y)*sheet.width+f.x+x,k=pixels[y*stride+x+1];
      assert.equal(sheet.indices[i],k);
      assert.deepEqual([...sheet.rgba.subarray(i*4,i*4+4)],[...rgb.subarray(k*3,k*3+3),alpha[k]??255]);
    }
  }
}

async function checkWad(path){
  const bytes=readFileSync(path),catalog=listDoom(bytes);
  let views=0,checked=0;
  for(const {id,count} of catalog){
    const sheet=await readDoom(bytes,id);
    assert.equal(sheet.frames.length,count);
    views+=count;
    for(const f of sheet.frames)if(f.source.lump==='GOR1D0'&&f.source.format==='png'){
      checkChex(bytes,sheet,f);
      checked++;
    }
  }
  if(basename(path).toUpperCase()==='CHEX3.WAD')assert.equal(checked,1);
  console.log(basename(path),{families:catalog.length,views,chexPNGs:checked});
}

function checkDuke(path){
  const bytes=readFileSync(path),catalog=listDuke(bytes);
  const tiles=new Map(),n=bytes.readUInt32LE(12);
  let palette,offset=16+16*n;
  for(let i=16;i<16+16*n;i+=16){
    const name=bytes.toString('ascii',i,i+12).split('\0')[0].toUpperCase();
    const length=bytes.readUInt32LE(i+12),data=bytes.subarray(offset,offset+length);
    offset+=length;
    if(name==='PALETTE.DAT')palette=data.subarray(0,768);
    if(!/^TILES\d{3}\.ART$/.test(name))continue;
    const start=data.readUInt32LE(8),count=1+data.readUInt32LE(12)-start;
    let pos=16+8*count;
    for(let j=0;j<count;j++){
      const width=data.readUInt16LE(16+2*j),height=data.readUInt16LE(16+2*(count+j));
      const a=16+4*(count+j);
      if(width*height)tiles.set(start+j,{width,height,name,x:data.readInt8(a+1),y:data.readInt8(a+2),
        indices:data.subarray(pos,pos+width*height)});
      pos+=width*height;
    }
    assert.equal(pos,length,name);
  }
  const raw=new Set(),actors=new Set();
  let animations=0,mirrored=0,poses=0,pixels=0;
  for(const {id,count} of catalog){
    const sheet=readDuke(bytes,id);
    assert.equal(sheet.frames.length,count,id);
    if(id.startsWith('tile-'))raw.add(Number(id.slice(5)));
    else if(id.startsWith('anim-'))animations++;
    else{
      actors.add(id);
      for(let index=0;index<count;index+=8){
        const setup=defaultSetup({id:1,origin:sheet.origin,plan:sheet},index);
        assert.equal(setup.inputs.length,8,id);
        assert.equal(setup.inputs.filter(v=>v.enabled).length,5,id);
        poses++;
      }
    }
    for(const f of sheet.frames){
      const t=tiles.get(f.source.tile);
      const flip=f.source.mirrored;
      if(flip)mirrored++;
      assert.deepEqual([f.width,f.height,f.source.art,f.source.xOffset,f.source.yOffset],
        [t.width,t.height,t.name,t.x,t.y],id);
      for(let x=0;x<t.width;x++)for(let y=0;y<t.height;y++){
        const i=(y+f.y)*sheet.width+x+f.x;
        const k=t.indices[(flip?t.width-1-x:x)*t.height+y];
        assert.equal(sheet.indices[i],k,id);
        assert.equal(sheet.rgba[4*i+3],k===255?0:255,id);
        if(k!==255)for(let c=0;c<3;c++)assert.equal(sheet.rgba[4*i+c],palette[3*k+c]*4,id);
        pixels++;
      }
    }
  }
  assert.deepEqual(raw,new Set(tiles.keys()));
  assert(actors.has('LIZTROOP'),'Expected a Duke3D base game with an Assault Trooper');
  console.log(basename(path),{tiles:raw.size,animations,actors:actors.size,poses,mirrored,pixels});
}

const paths=process.argv.slice(2);
assert(paths.length,'Supply local WADs or DUKE3D.GRP.');
for(const path of paths){
  if(/\.grp$/i.test(path))checkDuke(path);
  else await checkWad(path);
}
