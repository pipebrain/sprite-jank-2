import test from 'node:test';
import {colors,indexed,chunk,anchor} from './game-fixtures.js';
import assert from 'node:assert/strict';
import {listDoom,readDoom} from '../doom-import.js';

// Hand-built columns and directory entries are independent of the WAD writer.
function patch(columns,height=3,x=1,y=4){
  const header=Buffer.alloc(8+4*columns.length);
  header.writeUInt16LE(columns.length);
  header.writeUInt16LE(height,2);
  header.writeInt16LE(x,4);
  header.writeInt16LE(y,6);
  let pos=header.length;
  for(const [i,col] of columns.entries()){
    header.writeUInt32LE(pos,8+i*4);
    pos+=col.length;
  }
  return Buffer.concat([header,...columns.map(c=>Buffer.from(c))]);
}
const art=patch([[0,1,0,0,0, 2,1,0,255,0, 255],[255],[1,2,0,1,2,0, 255]]);
function wad(entries,magic='IWAD'){
  const header=Buffer.alloc(12),directory=Buffer.alloc(16*entries.length);
  header.write(magic);
  header.writeUInt32LE(entries.length,4);
  let pos=12;
  const payload=[];
  for(const [i,[name,data=Buffer.alloc(0)]] of entries.entries()){
    directory.writeUInt32LE(pos,16*i);
    directory.writeUInt32LE(data.length,16*i+4);
    directory.write(name,16*i+8,8,'ascii');
    payload.push(data);
    pos+=data.length;
  }
  header.writeUInt32LE(pos,8);
  return Buffer.concat([header,...payload,directory]);
}
const archive=(...entries)=>wad([['PLAYPAL',colors],['S_START'],...entries,['S_END']]);
const at=(sheet,f,x,y)=>(f.y+y)*sheet.width+f.x+x;

test('read sprite namespaces and primary PLAYPAL from an offset view, preserving holes and duplicate slots',async()=>{
  const bytes=wad([['OUTSA0',art],['SS_START'],['demob0',art],['DEMOA0',art],['S_END'],
    ['PLAYPAL',Buffer.concat([colors,Buffer.alloc(768)])],['OUTSB0',art]],'PWAD');
  const input=Buffer.concat([Buffer.alloc(41),bytes]).subarray(41);
  assert.deepEqual(listDoom(input).map(({id,count})=>[id,count]),[['DEMO',2]]);
  const s=await readDoom(input,'DEMO'),f=s.frames[0];
  assert.equal(s.origin.wadType,'PWAD');
  assert.equal(s.origin.palette.length,256);
  assert.equal(s.origin.palette[255],'#DFF0FB');
  assert.equal(s.origin.palette[1],s.origin.palette[2]);
  assert.deepEqual(s.frames.map(f=>f.name),['DEMOA0','DEMOB0']);
  assert.deepEqual([f.pose,f.angle,f.pivotX,f.pivotY,f.width,f.height],['DEMOA','All',1,4,3,3]);
  assert.equal(f.source.lumpIndex,3);
  assert.equal(f.source.rotation,0);
  const pixel=(x,y)=>[...s.rgba.slice(4*at(s,f,x,y),4*at(s,f,x,y)+4)];
  assert.deepEqual(pixel(0,0),[3,13,23,255]);
  assert.deepEqual(pixel(0,1),[0,0,0,0]);
  assert.deepEqual(pixel(0,2),[223,240,251,255]);
  assert.deepEqual(pixel(1,2),[0,0,0,0]);
  assert.deepEqual(pixel(2,1),pixel(2,2));
  assert.equal(s.indices[at(s,f,2,1)],1);
  assert.equal(s.indices[at(s,f,2,2)],2);
  assert.deepEqual(input,bytes);
});

test('paired rotations share the native offset, mirror real pixels and retain each pose letter',async()=>{
  const s=await readDoom(archive(['TESTA2D8',art]),'TEST');
  const [a,d]=s.frames;
  assert.equal(s.frames.length,2);
  assert.match(s.warnings.join(' '),/Missing rotations/);
  assert.deepEqual([a.name,a.angle,a.pose,a.pivotX,a.source.mirrored],['TESTA2','SW','TESTA',1,false]);
  assert.deepEqual([d.name,d.angle,d.pose,d.pivotX,d.source.mirrored],['TESTD8','SE','TESTD',2,true]);
  assert.equal(d.source.lump,'TESTA2D8');
  assert.equal(d.source.leftOffset,1);
  assert.equal(d.source.topOffset,4);
  for(let y=0;y<3;y++)for(let x=0;x<3;x++){
    const i=at(s,a,x,y),j=at(s,d,2-x,y);
    assert.equal(s.indices[i],s.indices[j]);
    assert.deepEqual(s.rgba.slice(4*i,4*i+4),s.rgba.slice(4*j,4*j+4));
  }
});

test('same-pose directions sort by rotation, with a separate row for the next pose',async()=>{
  const entries=['A1','A5','A2A8','A3A7','A4A6','B0'].map(code=>['TEST'+code,art]);
  const bytes=archive(...entries),s=await readDoom(bytes,'TEST');
  assert.deepEqual(s.frames.map(f=>f.angle),['S','SW','W','NW','N','NE','E','SE','All']);
  assert.equal(listDoom(bytes)[0].count,9);
  assert.deepEqual(s.warnings,[]);
  assert.equal(s.frames[0].y,s.frames[7].y);
  assert(s.frames[8].y>s.frames[7].y);
});

test('extended pose letters, signed anchors and relative tall-patch deltas survive import',async()=>{
  const tall=patch([[254,0,0,0, 16,1,0,255,0, 255]],271,-140,-48);
  const s=await readDoom(archive(['VILE]0',art],['VILE\\0',art],['VILE[0',tall]),'VILE');
  assert.deepEqual(s.frames.map(f=>f.source.frame),['[','\\',']']);
  const first=s.frames[0];
  assert.deepEqual([first.pivotX,first.pivotY],[-140,-48]);
  assert.equal(s.indices[at(s,first,0,270)],255);
  assert.equal(s.rgba[4*at(s,first,0,16)+3],0);
});

test('duplicate logical views resolve to the final definition with a warning',async()=>{
  const s=await readDoom(archive(['TESTA2A8',art],['TESTA8',art]),'TEST');
  assert.equal(s.frames.length,2);
  assert.equal(s.frames[1].source.mirrored,false);
  assert.match(s.warnings.join(' '),/Duplicate/);
  await assert.rejects(readDoom(archive(['TESTA0',art],['TESTA1',art]),'TEST'),/Conflicting/);
});

test('reject untrusted WAD extents, missing markers, palette and family errors',async()=>{
  assert.throws(()=>listDoom(Buffer.alloc(4)),/IWAD/);
  assert.throws(()=>listDoom(wad([],'NONE')),/IWAD/);
  const truncated=archive(['TESTA1',art]).subarray(0,-1);
  assert.throws(()=>listDoom(truncated),/directory/);
  const corrupt=archive(['TESTA1',art]);
  corrupt.writeUInt32LE(0xffffffff,corrupt.readUInt32LE(8)+32);
  assert.throws(()=>listDoom(corrupt),/outside/);
  assert.throws(()=>listDoom(wad([['PLAYPAL',colors],['TESTA0',art]])),/markers/);
  assert.throws(()=>listDoom(wad([['S_START']])),/end marker/);
  assert.throws(()=>listDoom(wad([['PLAYPAL',colors.subarray(1)]])),/PLAYPAL/);
  await assert.rejects(readDoom(archive(['TESTA0',art]),'NONE'),/family/);
});

test('validate patch dimensions, pivots, column addresses, post lengths and terminators before reading',async()=>{
  const read=data=>readDoom(archive(['TESTA0',data]),'TEST');
  await assert.rejects(read(Buffer.alloc(0)),/patch/);
  await assert.rejects(read(patch([[255]],8193)),/patch/);
  await assert.rejects(read(patch([[255]],2,32000)),/pivot/);
  const badAddress=Buffer.from(art);
  badAddress.writeUInt32LE(0,8);
  await assert.rejects(read(badAddress),/column/);
  for(const posts of [[0,3],[0,1,0,1,0],[2,2,0,1,2,0,255],[0,1,0,1,0,0,1,0,2,0,255]]){
    await assert.rejects(read(patch([posts])),/column/);
  }
  const large=patch(Array.from({length:3000},()=>[255]),3000);
  await assert.rejects(readDoom(archive(['TESTA0',large],['TESTB0',large]),'TEST'),/sheet size/);
});

test('embedded PNGs preserve signed grAb, indices and exact alpha in mixed and mirrored WAD families',async()=>{
  const bytes=archive(['TESTA0',art],['TESTB2B8',indexed()]);
  const original=Buffer.from(bytes);
  const sheet=await readDoom(bytes,'TEST');
  assert.deepEqual(bytes,original);
  const [first,native,mirror]=sheet.frames;
  assert.equal(first.source.format,undefined);
  assert.equal(native.source.format,'png');
  assert.equal(native.source.lump,'TESTB2B8');
  assert.deepEqual([native.pivotX,native.pivotY,mirror.pivotX,mirror.pivotY],[-1,2,4,2]);
  assert.deepEqual([mirror.source.leftOffset,mirror.source.topOffset],[-1,2]);
  const slots=[1,2,3,3,2,0];
  const table=[[3,13,23,255],[10,20,30,90],[10,20,30,255],[53,74,90,0]];
  for(let i=0;i<slots.length;i++){
    const x=i%3,y=Math.floor(i/3);
    for(const dest of [at(sheet,native,x,y),at(sheet,mirror,2-x,y)]){
      assert.equal(sheet.indices[dest],slots[i]);
      assert.deepEqual([...sheet.rgba.slice(4*dest,4*dest+4)],table[slots[i]]);
    }
  }
});

test('packed palette samples use high bits first and discard row padding',async()=>{
  for(const [depth,packed] of [[1,[0x5f]],[2,[0x13]],[4,[0x01,0x0f]]]){
    const data=indexed({depth,height:1,raw:[0,...packed],offset:null,palette:colors.subarray(0,6),alpha:[255]});
    const sheet=await readDoom(archive(['TESTA0',data]),'TEST');
    assert.deepEqual([...sheet.indices],[0,1,0]);
    assert.deepEqual([sheet.frames[0].pivotX,sheet.frames[0].pivotY],[0,0]);
  }
});

test('reject invalid PNG location, palette, scanlines and unsupported formats',async()=>{
  const read=opts=>readDoom(archive(['TESTA0',indexed(opts)]),'TEST');
  const corrupt=anchor(0,1);
  corrupt[8]^=1;
  await assert.rejects(read({offset:corrupt}),/grAb checksum/);
  await assert.rejects(read({offset:anchor(0,-90000)}),/pivot/);
  await assert.rejects(read({offset:chunk('grAb')}),/grAb offset/);
  await assert.rejects(read({width:9000}),/patch/);
  await assert.rejects(read({height:1,raw:[0,0,4,0]}),/PLAYPAL/);
  await assert.rejects(read({alpha:[255,255,255,255]}),/PLAYPAL/);
  await assert.rejects(read({alpha:[0,1,2,3,4]}),/transparency/);
  await assert.rejects(read({raw:[0,1]}),/truncated image/);
  await assert.rejects(read({raw:Buffer.alloc(128*1024)}),/too much image/);
  await assert.rejects(read({interlace:1}),/non-interlaced/);
  await assert.rejects(read({kind:6}),/indexed PNG/);
});
