import test from 'node:test';
import assert from 'node:assert/strict';
import {listDuke,readDuke} from '../duke-import.js';
import {cropFrame} from '../sheet-io.js';
import {defaultSetup} from '../pose-inputs.js';

import {grp,art} from './game-fixtures.js';

const palette=Buffer.alloc(768);
palette.set([0,0,0,23,12,63,23,12,63,42,27,0]);
palette.set([63,0,63],765);
const pal=['PALETTE.DAT',palette];
const shape={width:3,height:2,x:-1,y:-4,indices:[1,2,3,0,255,1]};
const crop=(sheet,i)=>cropFrame({...sheet,scale:100},sheet.frames[i]);

test('GRP resolves nonzero ART ranges, offsets, column order, transparency and duplicate RGB indices',()=>{
  const group=grp([['unused.bin',Buffer.of(5)],['tiles006.art',art(32,[null,shape])],pal]);
  const padded=Buffer.concat([Buffer.alloc(13),group]).subarray(13);
  assert.deepEqual(listDuke(padded).map(x=>x.id),['tile-33']);
  const sheet=readDuke(padded,'tile-33'),f=sheet.frames[0];
  assert.deepEqual([sheet.width,sheet.height,f.pivotX,f.pivotY,f.angle],[3,2,0,-2,'All']);
  assert.equal(f.source.art,'TILES006.ART');
  assert.deepEqual([f.source.xOffset,f.source.yOffset],[-1,-4]);
  assert.deepEqual([...sheet.indices],[1,3,255,2,0,1]);
  assert.deepEqual([...sheet.rgba.slice(0,12)],[92,48,252,255,168,108,0,255,0,0,0,0]);
  assert.equal(sheet.rgba[19],255); // Palette index zero remains opaque.
  assert.equal(sheet.origin.palette[1],'#5C30FC');
  assert.equal(sheet.origin.palette[1],sheet.origin.palette[2]);
  assert.equal(sheet.origin.transparentIndex,255);
});

test('ART sequences use successive tiles in either direction and keep time separate from view angle',()=>{
  const a=art(99,[{animation:130,speed:5},shape]),b=art(101,[{}, {animation:195},{animation:65},{},{animation:130}]);
  const group=grp([pal,['TILES002.ART',b],['TILES001.ART',a]]);
  assert.deepEqual(listDuke(group).filter(x=>x.id.startsWith('anim-')).map(x=>x.id),['anim-99','anim-102','anim-103']);
  const forward=readDuke(group,'anim-99');
  assert.deepEqual(forward.origin.animation,{type:'forward',frames:3,speed:5});
  assert.deepEqual(forward.frames.map(f=>f.source.tile),[99,100,101]);
  assert.deepEqual([...crop(forward,1).indices],[1,3,255,2,0,1]);
  assert.equal(new Set(forward.frames.map(f=>f.pose)).size,3);
  assert(forward.frames.every(f=>f.angle==='All'));
  assert.deepEqual(readDuke(group,'anim-102').frames.map(f=>f.source.tile),[102,101,100,99]);
  const pingpong=readDuke(group,'anim-103');
  assert.equal(pingpong.origin.animation.type,'oscillating');
  assert.deepEqual(pingpong.frames.map(f=>f.source.tile),[103,104]);
  assert.throws(()=>readDuke(group,'anim-105'),/Choose a tile/);
  assert.equal(readDuke(group,'tile-105').frames.length,1);
});

test('Duke directional sheets require matching definitions and expose five independent drawings per pose',()=>{
  const slots=['TILES006.ART',art(1680,[{},shape,{},{},{}])];
  assert.equal(listDuke(grp([pal,slots])).length,5);
  assert.equal(listDuke(grp([pal,slots,['DEFS.CON',Buffer.from('define LIZTROOP 123')]])).length,5);
  const group=grp([pal,slots,['DEFS.CON',Buffer.from('define LIZTROOP 1680\r\n')]]);
  assert.equal(listDuke(group)[0].id,'LIZTROOP');
  const sheet=readDuke(group,'LIZTROOP');
  const {frames}=sheet;
  assert.deepEqual(frames.map(f=>f.source.tile),[1680,1681,1682,1683,1684,1683,1682,1681]);
  assert.deepEqual([...crop(sheet,7).indices],[255,3,1,1,0,2]);
  assert.deepEqual([frames[1].pivotX,frames[7].pivotX],[0,2]);
  assert.equal(frames[7].source.xOffset,-1);
  const setup=defaultSetup({id:1,origin:sheet.origin,plan:{frames}},7);
  assert.deepEqual(setup.inputs.filter(v=>v.enabled).map(v=>v.angle),['S','SW','W','NW','N']);
});

test('malformed archives, palettes and tile dimensions fail before allocating a sheet',()=>{
  const tiles=['TILES000.ART',art(0,[shape])];
  assert.throws(()=>listDuke(Buffer.alloc(16)),/GRP archive/);
  assert.throws(()=>listDuke(grp([pal]).subarray(0,20)),/directory/);
  assert.throws(()=>listDuke(grp([pal,tiles]).subarray(0,-1)),/outside/);
  assert.throws(()=>listDuke(grp([tiles])),/PALETTE/);
  assert.throws(()=>listDuke(grp([['PALETTE.DAT',Buffer.alloc(768,64)],tiles])),/six-bit/);
  assert.throws(()=>listDuke(grp([pal,pal,tiles])),/Duplicate/);
  assert.throws(()=>listDuke(grp([pal,tiles,['TILES001.ART',art(0,[{}])]])),/Overlapping/);
  assert.throws(()=>readDuke(grp([pal,tiles]),'tile-2'),/Choose a tile/);
  for(const data of [Buffer.alloc(16),tiles[1].subarray(0,-1),art(0,[{width:65535}]),art(0,[{height:0}])]){
    assert.throws(()=>listDuke(grp([pal,['TILES000.ART',data]])),/Invalid Build/);
  }
});
