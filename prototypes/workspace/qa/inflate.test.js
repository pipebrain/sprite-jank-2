import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateMask} from '../inflate.js';

test('a top-left image maps to a Z-up model, with nonzero mask values occupied',()=>{
  const mask=Uint8ClampedArray.of(0,7,0,255,0,1);
  const cells=inflateMask({width:3,height:2,depth:1,mask});
  assert.deepEqual(cells,Uint8Array.of(1,0,1,0,1,0));
  assert.deepEqual([...mask],[0,7,0,255,0,1]);
});

test('the outside border rounds an opaque image and the centre reaches full depth',()=>{
  const cells=inflateMask({width:7,height:7,depth:13,mask:new Uint8Array(49).fill(1)});
  const middle=Array.from({length:7},(_,x)=>{
    let count=0;
    for(let y=0;y<13;y++)count+=cells[x+7*(y+13*3)];
    return count;
  });
  assert.deepEqual(middle,[7,9,11,13,11,9,7]);
});

test('diagonal distances to holes use the Euclidean metric',()=>{
  const mask=new Uint8Array(81).fill(1);
  mask[4*9+4]=0;
  const cells=inflateMask({width:9,height:9,depth:15,mask});
  // The nearest background is sqrt(2) pixels away, and the maximum
  // distance in this mask is sqrt(8). Axis-only distances would give 2.
  const ray=Array.from({length:15},(_,y)=>cells[3+9*(y+15*5)]);
  assert.equal(ray.join(''),'001111111111100');
});

test('odd and even depths preserve a hole and isolated details with contiguous symmetric spans',()=>{
  const width=20,height=17;
  const mask=new Uint8Array(width*height);
  for(let i=0;i<height;i++)mask.fill(1,i*width,i*width+17);
  mask[4*width+2]=0;
  mask[19]=1;
  for(const depth of [2,3,4,5,128]){
    const cells=inflateMask({width,height,depth,mask});
    for(let i=0;i<mask.length;i++){
      const x=i%width,z=height-1-Math.floor(i/width);
      const ray=Array.from({length:depth},(_,y)=>cells[x+width*(y+depth*z)]).join('');
      assert.equal(ray.includes('1'),!!mask[i]);
      assert.match(ray,/^0*1*0*$/);
      assert.equal(ray,[...ray].reverse().join(''));
    }
  }
});

test('empty and singleton masks are well defined and inputs are bounded',()=>{
  const input={width:1,height:1,depth:4,mask:Uint8Array.of(1)};
  assert.deepEqual(inflateMask(input),Uint8Array.of(1,1,1,1));
  assert.deepEqual(inflateMask({...input,mask:Uint8Array.of(0)}),new Uint8Array(4));
  for(const invalid of [{width:129},{height:0},{depth:3.5},{depth:NaN},{mask:new Uint8Array(2)},{mask:new Uint16Array(1)}])
    assert.throws(()=>inflateMask({...input,...invalid}),/dimensions|mask byte/);
});
