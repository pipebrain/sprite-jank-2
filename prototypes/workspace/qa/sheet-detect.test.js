import test from 'node:test';
import assert from 'node:assert/strict';
import {detectSheet} from '../sheet-detect.js';

const clear=[0,0,0,0],red=[180,20,40,255],white=[255,255,255,255];
function sheet(width,height,colour=clear){
  const rgba=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++)rgba.set(colour,i*4);
  return {width,height,rgba};
}
function paint(image,x,y,w,h,colour=red){
  for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)image.rgba.set(colour,4*(j*image.width+i));
}
const boxes=result=>result.frames.map(r=>[r.x,r.y,r.width,r.height]);

test('Auto keeps original coordinates and surviving alpha, including a frame touching the edge',()=>{
  const image=sheet(18,12);
  paint(image,0,2,4,4);
  paint(image,12,0,6,6,[40,60,80,128]);
  paint(image,9,9,2,1);
  paint(image,2,8,4,4);
  paint(image,17,11,1,1,[10,10,10,127]);
  const original=image.rgba.slice();
  const result=detectSheet(image);
  assert.deepEqual(boxes(result),[[0,2,4,4],[12,0,6,6],[2,8,4,4],[9,9,2,1]]);
  assert.equal(result.rgba[12*4+3],128);
  assert.equal(result.rgba.at(-1),0);
  assert.equal(result.owners,undefined);
  assert.deepEqual(image.rgba,original);
  assert.deepEqual(detectSheet(image,{background:'none'}).rgba,original);
  assert.equal(detectSheet(image,{background:'alpha',alpha:127}).rgba.at(-1),127);
});

test('sampled matte removes border and holes but retains a glint, explicit key removes it everywhere',()=>{
  const image=sheet(20,10,white);
  paint(image,2,1,7,8);
  paint(image,3,2,3,3,white);
  paint(image,6,6,1,1,white);
  paint(image,14,1,5,8);
  paint(image,14,1,1,1,[240,242,246,255]);
  const result=detectSheet(image);
  assert.deepEqual(boxes(result),[[2,1,7,8],[14,1,5,8]]);
  const alpha=(result,x,y)=>result.rgba[4*(image.width*y+x)+3];
  assert.equal(alpha(result,0,0),0);
  assert.equal(alpha(result,4,3),0);
  assert.equal(alpha(result,6,6),255);
  assert.equal(alpha(result,14,1),0);
  const exact=detectSheet(image,{background:'key',key:'#FFFFFF',tolerance:0});
  assert.equal(alpha(exact,6,6),0);
  assert.equal(alpha(exact,14,1),255);
  assert.equal(alpha(detectSheet(image,{background:'corner'}),0,0),0);
});

test('a baked checkerboard can be removed automatically without erasing the frames',()=>{
  const image=sheet(24,12,white);
  for(let y=0;y<12;y+=2)for(let x=y%4;x<24;x+=4)paint(image,x,y,2,2,[218,219,219,255]);
  paint(image,2,2,7,7);
  paint(image,13,2,8,8);
  const result=detectSheet(image);
  assert.deepEqual(boxes(result),[[2,2,7,7],[13,2,8,8]]);
  assert.match(result.warnings.join(' '),/repeating/);
  assert.equal(result.rgba[3],0);
  assert.equal(result.rgba[11],0);
});

test('nearby disconnected details follow their figure while a distant small sprite stays separate',()=>{
  const image=sheet(38,22);
  paint(image,2,4,8,14);
  paint(image,4,1,2,2);
  paint(image,13,4,9,14);
  paint(image,32,8,3,4);
  assert.deepEqual(boxes(detectSheet(image)),[[2,1,8,17],[13,4,9,14],[32,8,3,4]]);
  const large=sheet(138,100);
  paint(large,0,0,100,100);
  paint(large,101,0,1,1); // Close enough to belong to the main figure.
  paint(large,125,0,1,1); // Isolated scan noise.
  assert.deepEqual(boxes(detectSheet(large)),[[0,0,102,100]]);
});

test('overlapping crop rectangles retain distinct masks without changing source pixels',()=>{
  const image=sheet(7,6);
  paint(image,0,0,5,1);
  paint(image,0,1,1,4);
  paint(image,6,1,1,5);
  paint(image,2,5,4,1);
  // Each figure reaches into the other's rectangle.
  paint(image,2,1,1,2);
  paint(image,4,3,1,2);
  const {frames,owners,rgba}=detectSheet(image);
  assert.deepEqual(boxes({frames}),[[0,0,5,5],[2,1,5,5]]);
  assert(owners instanceof Uint16Array);
  assert.notEqual(frames[0].owner,frames[1].owner);
  assert.equal(owners[2+7*2],frames[0].owner);
  assert.equal(owners[4+7*3],frames[1].owner);
  assert.equal(owners[3+7*3],0);
  assert.deepEqual(rgba,image.rgba);
});

test('Strip splits a thin contact, warns about uncertain cuts and never clones missing poses',()=>{
  const image=sheet(15,8);
  for(const x of [0,6,12])paint(image,x,1,3,6);
  paint(image,0,4,15,1);
  assert.equal(detectSheet(image).frames.length,1);
  const strip=detectSheet(image,{mode:'strip',columns:3});
  assert.equal(strip.frames.length,3);
  assert.match(strip.warnings.join(' '),/touching/);
  const [a,b,c]=strip.frames;
  assert.equal(a.x+a.width,b.x);
  assert.equal(b.x+b.width,c.x);
  assert.equal(c.x+c.width,15);
  const missing=detectSheet(image,{mode:'strip',columns:4});
  assert.equal(missing.frames.length,3);
  assert.match(missing.warnings.join(' '),/Expected 4 frames, found 3/);
  const blank=detectSheet(sheet(12,8),{mode:'strip',columns:4});
  assert.deepEqual(blank.frames,[]);
  assert.match(blank.warnings.join(' '),/No foreground/);
});

test('Grid keeps whole cells including blank frames, margins, gutters and row order',()=>{
  const image=sheet(12,11);
  paint(image,2,2,1,1);
  paint(image,9,2,1,1);
  paint(image,3,9,1,1);
  const result=detectSheet(image,{mode:'grid',columns:2,rows:2,margin:1,gap:1});
  assert.deepEqual(boxes(result),[[1,1,4,4],[6,1,4,4],[1,6,4,4],[6,6,4,4]]);
  assert.match(result.warnings.join(' '),/Uneven/);
  assert.match(result.warnings.join(' '),/Empty grid cells: 1/);
  assert.deepEqual(boxes(detectSheet(image,{mode:'grid'})),[[0,0,12,11]]);
});

test('invalid pixel buffers, options and impossible grids fail explicitly',()=>{
  const image=sheet(12,10);
  assert.throws(()=>detectSheet({...image,width:8193}),/8192/);
  assert.throws(()=>detectSheet({...image,width:8192,height:2049}),/16,777,216/);
  assert.throws(()=>detectSheet({...image,width:13}),/RGBA/);
  for(const options of [{alpha:-1},{tolerance:256},{mode:'invalid'},{background:'invalid'},
    {background:'key',key:'123'},{mode:'strip',columns:0},{mode:'grid',gap:1.2},
    {mode:'grid',margin:5},{mode:'grid',columns:9,gap:1},{mode:'grid',columns:20,rows:16}]){
    assert.throws(()=>detectSheet(image,options));
  }
});

test('an excessive component count still allows the user to switch to Grid',()=>{
  for(const [side,pattern] of [[34,/256 frames/],[182,/fragments/]]){
    const busy=sheet(side,side);
    for(let y=0;y<side;y+=2)for(let x=0;x<side;x+=2)paint(busy,x,y,1,1);
    const result=detectSheet(busy);
    assert.deepEqual(result.frames,[]);
    assert.match(result.warnings.join(' '),pattern);
    assert.deepEqual(result.rgba,busy.rgba);
    assert.equal(detectSheet(busy,{mode:'grid',rows:2,columns:2}).frames.length,4);
  }
});
