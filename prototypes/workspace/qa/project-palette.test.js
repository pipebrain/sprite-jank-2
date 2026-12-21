import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quantize} from '../../gate1/model.js';
import {extractPalette,maxPaletteBytes,readPalette,remapPalette,removeSwatch,writeGPL,writePLAYPAL} from '../project-palette.js';

const bytes=s=>new TextEncoder().encode(s);
const colours=(...entries)=>({palette:['#00000000',...entries],names:['Empty',...entries]});

test('a PNG set shares one histogram across frames and skips transparent padding',()=>{
  const a=Uint8ClampedArray.of(31,64,91,255,0,0,0,0);
  const b=Uint8ClampedArray.of(0,0,0,255,31,64,91,255);
  assert.deepEqual(extractPalette([a,b]),{...colours('#1F405B','#000000'),count:2});
  assert.throws(()=>extractPalette([a,Uint8Array.of(1)]),/RGBA/);
});

test('removing an unrelated slot keeps duplicate colours tied to their own names',()=>{
  const doc={palette:['#00000000','#0000FF','#CC0000','#CC0000'],names:['Empty','Blue','Cloth','Metal'],
    base:[[0,0,0,2],[1,0,0,3]],edits:new Map([[1,[1,0,0,2]]]),
    refs:[{slots:Uint8Array.of(0,2,3),rgba:new Uint8ClampedArray(12)}]};
  const result=removeSwatch(doc,1);
  assert.deepEqual(result.names,['Empty','Cloth','Metal']);
  assert.deepEqual(result.base,[[0,0,0,1],[1,0,0,2]]);
  assert.equal(result.edits.get(1)[3],1);
  assert.deepEqual([...result.refs[0].slots],[0,1,2]);
  assert.throws(()=>removeSwatch(doc,0),/slot/);
  assert.throws(()=>removeSwatch(colours('#FF0000'),1),/1–256/);
});

test('GPL preserves duplicate RGB entries, Unicode labels and black independently of empty',()=>{
  const input='\uFEFFGIMP Palette\r\nName: Test\r\nColumns: 2\r\n# comment\r\n'+
    '  0  0  0\tNoir\r\n 10 153 254\tÉmail #1\r\n10 153 254\tBlue trim\r\n255 255 255';
  const result=readPalette('Test.GPL',bytes(input));
  assert.deepEqual(result.palette,['#00000000','#000000','#0A99FE','#0A99FE','#FFFFFF']);
  assert.deepEqual(result.names,['Empty','Noir','Émail #1','Blue trim','Index 3']);
  assert.deepEqual(readPalette('copy.gpl',bytes(writeGPL(result,'My colours'))),result);
});

test('the shipped 256-entry PLAYPAL survives raw, multi-bank and GPL round trips',()=>{
  const original=new Uint8Array(readFileSync(new URL('../../../src/sprite_gen/data/playpal.lmp',import.meta.url)));
  const data=readPalette('PLAYPAL.lmp',original);
  assert.equal(data.palette.length,257);
  assert.deepEqual(data.names.slice(0,2),['Empty','Index 0']);
  assert.equal(data.names[256],'Index 255');
  assert.deepEqual(writePLAYPAL(data),original);
  assert.deepEqual(readPalette('copy.PAL',original),data);
  const banks=new Uint8Array(14*768);
  banks.set(original);
  assert.deepEqual(readPalette('all.lmp',banks),data);
  assert.deepEqual(readPalette('doom.gpl',bytes(writeGPL(data))),data);
});

test('JASC-PAL import accepts 0100, verifies row count and distinguishes it from raw PAL',()=>{
  const text='JASC-PAL\r\n0100\r\n2\r\n0 10 15\r\n0 10 16\r\n';
  assert.deepEqual(readPalette('example.pal',bytes(text)).palette,['#00000000','#000A0F','#000A10']);
  for(const invalid of [text.replace('0100','0200'),text.replace('2','3'),text+'255 0 0\n',text.replace('15','256')])
    assert.throws(()=>readPalette('example.pal',bytes(invalid)));
});

test('palette readers and writers reject unbounded or invalid data without truncating it',()=>{
  for(const line of ['','256 0 0','0 -1 0','0 0 1.5','1 2','0 0 1 unsafe\0name','1 2 3 '+'x'.repeat(129),
    '1 2 3\n'.repeat(257)])
    assert.throws(()=>readPalette('x.gpl',bytes('GIMP Palette\n'+line)));
  for(const size of [0,767,769,maxPaletteBytes+1])
    assert.throws(()=>readPalette('x.lmp',new Uint8Array(size)));
  assert.throws(()=>readPalette('x.txt',new Uint8Array(768)));
  assert.throws(()=>readPalette('x.gpl',Uint8Array.of(255)));
  assert.throws(()=>writeGPL(colours('#12345Z')));
  assert.throws(()=>writeGPL(colours('#008080'),'sample\n255 0 0'));
  assert.throws(()=>writePLAYPAL(colours('#123456')),/256/);
});

test('image extraction uses alpha 128, merges repeated RGBs and bounds large images by frequency',()=>{
  const rgba=Uint8ClampedArray.of(100,0,20,127,1,2,3,128,0,0,0,255,1,2,3,255);
  assert.deepEqual(extractPalette(rgba),{...colours('#010203','#000000'),count:2});
  assert.throws(()=>extractPalette(rgba.slice(0,4)),/visible/);
  assert.throws(()=>extractPalette(rgba.slice(1)),/RGBA/);
  assert.throws(()=>extractPalette(new Uint8ClampedArray(512*512*4+4)),/512/);
  const pixels=[];
  for(let i=0;i<256;i++)pixels.push(0,0,i,255);
  pixels.push(1,0,0,255,1,0,0,255);
  const data=extractPalette(Uint8ClampedArray.from(pixels));
  assert.equal(data.count,257);
  assert.equal(data.palette.length,257);
  assert.deepEqual(data.palette.slice(1,3),['#010000','#000000']);
  assert.equal(data.palette[256],'#0000FE');
});

test('replacement maps nearest colours once per slot, retaining edits, holes and duplicate identities',()=>{
  const doc={...colours('#00FF00','#FF0000','#FF0000','#0000FB'),base:[[0,0,0,1],[1,0,0,2],[2,0,0,3]],
    edits:new Map([[0,[0,0,0,0]],[1,[1,0,0,4]],[3,[3,0,0,1]]]),
    refs:[{slots:Uint8Array.of(0,1,2,3,4),enabled:false}]};
  const original=structuredClone(doc);
  const next=remapPalette(doc,colours('#FF0000','#FF0000','#00FF00','#0000FF'));
  assert.deepEqual(next.base,[[0,0,0,3],[1,0,0,2],[2,0,0,1]]);
  assert.deepEqual([...next.edits],[[0,[0,0,0,0]],[1,[1,0,0,4]],[3,[3,0,0,3]]]);
  assert.deepEqual(next.refs[0],{slots:Uint8Array.of(0,3,2,1,4),enabled:false});
  assert.deepEqual(doc,original);
});

test('a formerly approximated guide is quantized from its saved pixels, including edited masks',()=>{
  const rgba=Uint8ClampedArray.of(255,0,0,255,0,255,0,255,0,0,0,0);
  const doc={...colours('#000000'),base:[],edits:new Map(),
    refs:[{slots:Uint8Array.of(1,1,0),modified:true,rgba}]};
  const next=remapPalette(doc,extractPalette(rgba),quantize);
  assert.deepEqual([...next.refs[0].slots],[1,2,0]);
  assert.equal(next.refs[0].rgba,rgba);
  assert.deepEqual([...doc.refs[0].slots],[1,1,0]);
});

test('slot 256 and the empty slot remain distinct through expansion and reduction',()=>{
  const doc={...colours('#000000'),base:[[1,0,0,1]],edits:new Map([[0,[0,0,0,1]]]),
    refs:[{slots:Uint8Array.of(1,0)}]};
  const expanded=remapPalette(doc,colours(...Array(255).fill('#FFFFFF'),'#000000'));
  assert.deepEqual(expanded.base,[[1,0,0,256]]);
  assert.deepEqual(expanded.edits.get(0),[0,0,0,256]);
  assert.deepEqual(expanded.refs[0].slots,Uint16Array.of(256,0));
  assert.deepEqual(remapPalette(expanded,doc),doc);
});
