import test from 'node:test';
import assert from 'node:assert/strict';
import {listFlare,readFlare,applyFlareTint} from '../flare-import.js';

const descriptor=`image=images/enemies/bean.png
[stance]
frames=2
duration=533ms
type=back_forth
frame=1,6,3,4,2,2,3,-1
frame=0,SW,7,0,1,3,-2,7
frame=1,0,3,1,2,2,2,1
frame=0,SE,5,4,2,2,1,1`;

function entries(files){
  const result=listFlare(new Map(Object.entries(files)));
  assert.deepEqual(result.warnings,[]);
  return result.entries;
}

test('FLARE packed animation orders views by time, preserves signed offsets and maps isometric directions',()=>{
  const [entry]=entries({'bean.txt':'\uFEFF# atlas\r\n'+descriptor.replaceAll('\n','\r\n')});
  const {origin,frames,warnings}=readFlare(entry,8,6);
  assert.deepEqual(warnings,[]);
  assert.equal(origin.kind,'flare');
  assert.equal(origin.image,'images/enemies/bean.png');
  assert.equal(origin.frameCount,2);
  assert.equal(origin.durationMs,533);
  assert.equal(origin.type,'back_forth');
  assert.deepEqual(frames.map(f=>[f.source.frame,f.source.direction,f.source.mapDirection,f.angle]),[
    [0,0,'SW','W'],[0,6,'SE','S'],[1,0,'SW','W'],[1,6,'SE','S']
  ]);
  assert.equal(frames[0].pose,frames[1].pose);
  assert.notEqual(frames[1].pose,frames[2].pose);
  assert.equal(frames[0].angle,frames[2].angle);
  assert.deepEqual(frames.map(f=>[f.x,f.y,f.width,f.height,f.pivotX,f.pivotY]),[
    [7,0,1,3,-2,7],[5,4,2,2,1,1],[3,1,2,2,2,1],[3,4,2,2,3,-1]
  ]);
  assert.throws(()=>readFlare(entry,7,6),/exceeds/);
  assert.throws(()=>readFlare(entry,8,5),/exceeds/);
});

test('INCLUDE observes campaign precedence and retains its native tint and alpha',()=>{
  const base='mods/fantasycore/animations/enemies/bean.txt';
  const override='mods/empyrean_campaign/animations/enemies/bean.txt';
  const ghost='mods/empyrean_campaign/animations/enemies/ghost.txt';
  const items=entries({
    [ghost]:'color_mod=191,255,191\nalpha_mod=127\nINCLUDE animations/enemies/bean.txt',
    [override]:descriptor.replace('bean.png','other.png'),
    [base]:descriptor
  });
  assert.equal(items.length,3);
  const {origin}=readFlare(items.find(item=>item.path===ghost),8,6);
  assert.deepEqual(origin.includes,[override]);
  assert.equal(origin.image,'images/enemies/other.png');
  const data=new Uint8ClampedArray([255,64,128,255,255,255,255,0]);
  const input=data.slice();
  assert.equal(applyFlareTint(data,items.find(item=>item.path===base)),data);
  assert.deepEqual(data,input);
  assert.equal(applyFlareTint(data,origin),data);
  assert.deepEqual([...data],[191,64,95,127,191,255,191,0]);
  const bare=entries({'ghost.txt':'INCLUDE animations/enemies/bean.txt','bean.txt':descriptor});
  assert.deepEqual(bare[0].includes,['bean.txt']);
});

test('named atlas fields can point several clips at one image or use a separate boss image',()=>{
  const items=entries({'animations/enemies/giant.txt':`image=images/giant/move.png,run
image=images/giant/fall.png,die
[run]
frames=1
type=looped
duration=1s
frame=0,0,5376,5376,768,768,384,576,run
[die]
frames=1
duration=100ms
type=play_once
frame=0,1,1,2,1,1,3,4,die
[critdie]
frames=1
duration=0.5s
type=play_once
frame=0,1,1,2,1,1,3,4,die`});
  assert.deepEqual(items.map(i=>i.image),['images/giant/move.png','images/giant/fall.png','images/giant/fall.png']);
  assert.deepEqual(items.map(i=>i.durationMs),[1000,100,500]);
  const {origin,frames}=readFlare(items[0],6144,6144);
  assert.equal(origin.atlasWidth,6144);
  assert.equal(frames[0].source.x,5376);
  assert.equal(frames[0].source.offsetY,576);
});

test('unpacked grid positions preserve time and split long clips between poses',()=>{
  const items=entries({'avatar.txt':`image=images/avatar/test.png
render_size=8,6
render_offset=4,5
[run]
position=4
frames=33
duration=2s
type=looped`});
  assert.deepEqual(items.map(e=>e.count),[256,8]);
  assert.notEqual(items[0].id,items[1].id);
  const {frames}=readFlare(items[0],296,48);
  assert.deepEqual(frames.slice(0,8).map(f=>f.angle),['W','NW','N','NE','E','SE','S','SW']);
  assert.equal(frames[0].x,32);
  assert.equal(frames[7].y,42);
  assert.equal(frames[8].x,40);
  const end=readFlare(items[1],296,48);
  assert.equal(end.frames[0].source.frame,32);
  assert.equal(end.frames[0].x,288);
  assert.equal(end.frames[0].pivotX,4);
  assert.equal(end.frames[0].pivotY,5);
});

test('power subframes, active markers and reused cells are kept without assuming camera headings',()=>{
  const [item]=entries({'effect.txt':`image=images/powers/effect.png
[power]
frames=1
duration=50ms
type=play_once
active_frame=0
active_sub_frame=all
frame=0,0,2,3,1,1,1,1
frame=0,1,2,3,1,1,1,1`});
  const {frames,warnings,origin}=readFlare(item,4,4);
  assert.equal(origin.activeFrame,0);
  assert.equal(origin.activeSubFrame,'all');
  assert.deepEqual(frames.map(f=>[f.angle,f.source.direction,f.source.reused]),[['',0,false],['',1,true]]);
  assert.match(warnings[0],/reuse/);
});

test('timing-only parents and commented templates supply no standalone images',()=>{
  assert.deepEqual(entries({'hero.txt':'[run]\nposition=0\nframes=4\nduration=1s',
    'demo.txt':'#image=images/avatar/test.png\nrender_size=8,8\n[run]\nframes=1'}),[]);
});

test('reject unsafe image paths, missing or cyclic includes and ambiguous frame metadata',()=>{
  for(const [bad,pattern] of [
    ['image=../x.png',/relative/],['image=https://example.org/x.png',/path/],
    ['INCLUDE animations/missing.txt',/Missing INCLUDE/],['INCLUDE bad.txt',/Circular/],
    [descriptor+'\nframe=0,0,1,2,1,1,1,1',/Duplicate frame/],
    [descriptor.replace('533ms','oops'),/duration/],
    [descriptor.replace('frame=1,6','frame=2,6'),/whole number/],
    [descriptor.replace('frame=1,6','frame=1,8'),/whole number/],
    [descriptor.replace('3,4,2,2','3,4,0,2'),/whole number/],
    [descriptor.replace('3,4,2,2','3,4,NaN,2'),/whole number/],
    [descriptor.replace('3,-1','3,-1,fly'),/Unknown image alias/],
    ['alpha_mod=256\n'+descriptor,/whole number/]
  ]){
    const {entries,warnings}=listFlare(new Map([['bad.txt',bad],['good.txt',descriptor]]));
    assert.deepEqual(entries.map(item=>item.path),['good.txt']);
    assert.match(warnings[0],pattern);
  }
});
