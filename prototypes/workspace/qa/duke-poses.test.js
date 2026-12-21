import test from 'node:test';
import assert from 'node:assert/strict';
import {dukePoses} from '../duke-poses.js';
import {defaultSetup} from '../pose-inputs.js';

const five=base=>[base,base+1,base+2,base+3,base+4];
const tiles=numbers=>new Map(numbers.map(i=>[i,{width:8,height:12}]));

test('Duke poses preserve physical tile IDs and mark only the three reflected directions',()=>{
  const [actor]=dukePoses(tiles(five(1680)));
  assert.equal(actor.id,'LIZTROOP');
  assert.equal(actor.base,1680);
  assert.deepEqual(actor.frames.map(f=>f.tile),[1680,1681,1682,1683,1684,1683,1682,1681]);
  assert.deepEqual(actor.frames.map(f=>f.angle),['S','SW','W','NW','N','NE','E','SE']);
  assert.deepEqual(actor.frames.filter(f=>f.mirrored).map(f=>f.angle),['NE','E','SE']);
  assert.ok(actor.frames.every(f=>f.pose==='Walk 1'));
});

test('Duke reconstruction starts with five original directions for just the selected pose',()=>{
  const [actor]=dukePoses(tiles([...five(2000),...five(2005)]));
  const frames=actor.frames.map(f=>({...f,enabled:true,source:{mirrored:f.mirrored}}));
  const row={id:1,origin:{kind:'duke'},plan:{frames}};
  const {inputs,primary}=defaultSetup(row,14);
  assert.equal(inputs.length,8);
  assert.ok(inputs.every(i=>frames[i.index].pose==='Walk 2'));
  assert.deepEqual(inputs.filter(i=>i.enabled).map(i=>i.angle),['S','SW','W','NW','N']);
  assert.equal(primary,inputs[0].key);
});

test('missing Duke rotations leave a gap without shifting the surviving pose labels',()=>{
  const art=tiles([...five(2630),2635,2637,2638,2639,...five(2640),...five(1915)]);
  const actors=dukePoses(art);
  assert.deepEqual(actors.map(a=>a.id),['COMMANDER','BOSS1']);
  assert.equal(actors[0].base,1920);
  assert.equal(actors[0].frames[0].tile,1915);
  assert.deepEqual([...new Set(actors[1].frames.map(f=>f.pose))],['Run 1','Run 3']);
  assert.deepEqual(dukePoses(tiles([1680,1681,1682,1683,1685])),[]);
});
