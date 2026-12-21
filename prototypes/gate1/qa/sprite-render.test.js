import assert from 'node:assert/strict';
import test from 'node:test';
import {palette} from '../fixture.js';
import {rgba} from '../model.js';
import {maxSpriteSide, renderSprite} from '../viewport.js';

const cells = [[11,10,12,1],[12,10,12,2],[11,11,12,3],[11,10,13,4]];
const front = {view:'Front'};

test('the last PLAYPAL colour is opaque and occludes cells behind it in both rendering modes',()=>{
  const full=['#00000000',...Array(255).fill('#ABCD00'),'#123456'];
  const model=[[0,1,0,1],[0,0,0,256]];
  for(const shaded of [false,true]){
    const image=renderSprite(model,full,front,3,1,shaded);
    assert.deepEqual([...image],[0,0,0,0,18,52,86,255,0,0,0,0]);
  }
  assert.deepEqual([...renderSprite(model,full,{view:'Back'},1,1)],[171,205,0,255]);
});

test('all six cardinal sprites use exact colours, depth order and transparent margins', () => {
  const slots = {
    Front:[4,0,1,2], Back:[0,4,2,3], Side:[4,0,2,3],
    Left:[0,4,3,1], Top:[3,0,4,2], Bottom:[1,2,3,0],
  };
  for (const [view,expected] of Object.entries(slots)) {
    const actual = renderSprite(cells,palette,{view},2,2);
    assert.deepEqual(actual,rgba(expected,palette),view);
    assert.deepEqual(renderSprite([...cells].reverse(),palette,{view},2,2),actual);
  }
  assert.deepEqual(renderSprite(cells,palette,{...front,roll:1},2,2),rgba([1,4,2,0],palette));
  assert.deepEqual(renderSprite(cells,palette,{...front,scale:3,panX:50,panY:-72,grid:true},6,4),
    rgba([0,4,4,0,0,0, 0,4,4,0,0,0, 0,1,1,2,2,0, 0,1,1,2,2,0],palette));
});

test('orbit pixels agree with independent ray and cube intersections', () => {
  const model = [...cells,[10,7,13,9],[9,6,16,6],[11,8,12,7],[13,11,11,10]];
  const w = 53, h = 47;
  const yaw = .729, pitch = -.413;
  const s = Math.sin(yaw), c = Math.cos(yaw), t = Math.sin(pitch), u = Math.cos(pitch);
  const right = [c,s,0], down = [s*t,-c*t,-u], facing = [s*u,-c*u,t];
  const extent = axis => {
    const corners = model.flatMap(([x,y,z])=>Array.from({length:8},(_,n)=>
      axis[0]*(x+(n&1)) + axis[1]*(y+((n>>1)&1)) + axis[2]*(z+(n>>2))));
    return [Math.min(...corners),Math.max(...corners)];
  };
  const [l,r] = extent(right), [a,b] = extent(down);
  const unit = Math.min(w/(r-l),h/(b-a));
  const slots = new Uint8Array(w*h);
  for (let y=0; y<h; y++) for (let x=0; x<w; x++) {
    const px = (x+.5-w/2)/unit + (l+r)/2, py = (y+.5-h/2)/unit + (a+b)/2;
    const start = right.map((v,i)=>px*v+py*down[i]);
    let closest = -Infinity;
    for (const cell of model) {
      let min = -Infinity, max = Infinity;
      for (let i=0; i<3; i++) {
        const lo = (cell[i]-start[i])/facing[i], hi = (cell[i]+1-start[i])/facing[i];
        min = Math.max(min,Math.min(lo,hi));
        max = Math.min(max,Math.max(lo,hi));
      }
      if (max>min && max>closest) {
        closest = max;
        slots[y*w+x] = cell[3];
      }
    }
  }
  const camera = {view:'Orbit',yaw,pitch};
  assert.deepEqual(renderSprite(model,palette,camera,w,h),rgba(slots,palette));
  const rolled = Uint8Array.from(slots,(_,i)=>slots[(h-1-i%h)*w+Math.floor(i/h)]);
  assert.deepEqual(renderSprite(model,palette,{...camera,roll:1},h,w),rgba(rolled,palette));
});

test('optional viewport shading includes face light and ambient occlusion', () => {
  const model = [[0,0,0,1],[1,1,0,7]];
  assert.deepEqual(renderSprite(model,palette,front,2,1),rgba([1,7],palette));
  assert.deepEqual([...renderSprite(model,palette,front,2,1,true)],[16,28,51,255,166,65,34,255]);
  assert.deepEqual([...renderSprite([[0,0,0,1]],palette,{view:'Side'},1,1,true)],[11,21,44,255]);
});

test('512-cell depth exports the correct nearest voxel at the 2048 pixel limit', () => {
  assert.equal(maxSpriteSide,2048);
  const sparse = [[0,0,7,1],[511,511,0,2],[0,511,7,3]];
  const image = renderSprite(sparse,palette,front,2048,2048);
  assert.equal(image.length,2048*2048*4);
  const at = (x,y)=>image.slice((2048*y+x)*4,(2048*y+x+1)*4);
  assert.deepEqual(at(0,1008),rgba([1],palette));
  assert.deepEqual(at(3,1011),rgba([1],palette));
  assert.deepEqual(at(4,1011),rgba([0],palette));
  assert.deepEqual(at(2047,1039),rgba([2],palette));
  assert.deepEqual(at(2047,1040),rgba([0],palette));
});

test('invalid dimensions and empty or invisible output fail explicitly', () => {
  for (const n of [0,1.5,-1,NaN,Infinity,2049]) {
    assert.throws(()=>renderSprite(cells,palette,front,n,64),/2048/);
    assert.throws(()=>renderSprite(cells,palette,front,64,n),/2048/);
  }
  assert.throws(()=>renderSprite([],palette,front,8,8),/Add voxels/);
  assert.throws(()=>renderSprite([[0,0,0,1],[511,0,0,1]],palette,front,1,1),/larger size/);
});
