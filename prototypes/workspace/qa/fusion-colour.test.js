import test from 'node:test';
import assert from 'node:assert/strict';
import {axes} from '../registration.js';
import {camera,traceRays} from '../reconstruct.js';
import {projectColours} from '../fusion-colour.js';

const palette=['#00000000','#FF0000','#0000FF','#FFFF00','#4000BF','#800080','#00FF00'];
const basis=[[1,0,0],[0,1,0],[0,0,1]];
function view(size,angle,slot,elevation=0){
  const width=9,height=9,n=width*height;
  const rgb=parseInt(palette[slot].slice(1),16);
  const rgba=new Uint8ClampedArray(4*n);
  for(let i=0;i<n;i++)rgba.set([rgb>>16,(rgb>>8)&255,rgb&255,255],4*i);
  return camera({...axes(angle,elevation),width,height,x:-width/2,y:-height/2,
    mask:new Uint8Array(n).fill(1),rgba,slots:new Uint16Array(n).fill(slot)},
  size.map(s=>-s/2),basis);
}

function point(size=[3,3,3]){
  const [nx,ny,nz]=size;
  const grid=new Uint8Array(nx*ny*nz),field=new Float32Array(grid.length).fill(1);
  const i=(grid.length-1)/2;
  grid[i]=1;field[i]=-.5;
  field[i+1]=4;field[i-nx]=2; // Gradient proportional to (3, -1, 0).
  return {size,i,grid,field,palette};
}

test('Select the most aligned visible ray, or blend positive weights back into the palette',()=>{
  const p=point(),{size,i}=p;
  const cameras=[view(size,'S',1),view(size,'W',2),view(size,'E',3)];
  traceRays(p.grid,size,cameras);
  const crisp=projectColours({...p,cameras});
  assert.equal(crisp.slots[i],2);
  assert.equal(crisp.surface,1);
  assert.equal(crisp.unseen,0);
  assert.equal(crisp.slots.filter(Boolean).length,1);
  assert.equal(projectColours({...p,cameras,blend:true}).slots[i],4);
  p.field[i+1]=2;
  assert.equal(projectColours({...p,cameras}).slots[i],1);
  assert.equal(projectColours({...p,cameras,blend:true}).slots[i],5);
});

test('An elevated diagonal ray can win over all three cardinal views',()=>{
  const p=point(),{size,i}=p;
  p.field[i+1]=2;p.field[i+9]=2;
  const cameras=[view(size,'S',1),view(size,'W',2),view(size,'Top',3),view(size,'SW',6,35)];
  traceRays(p.grid,size,cameras);
  assert.equal(projectColours({...p,cameras}).slots[i],6);
});

test('A second solid on the best ray occludes its colour even in blended mode',()=>{
  const p=point([5,3,3]),{size,i}=p;
  const cameras=[view(size,'W',2),view(size,'S',1)];
  p.grid[i+2]=1;p.field[i+2]=-.5;
  traceRays(p.grid,size,cameras);
  for(const blend of [false,true]){
    const {slots,unseen}=projectColours({...p,cameras,blend});
    assert.equal(slots[i],1);
    assert.equal(unseen,0);
  }
});

test('Clipped or transparent rays never win. Duplicate RGB keeps the exact winning slot',()=>{
  const p=point(),{size,i}=p;
  const cameras=[view(size,'W',1),view(size,'SW',2),view(size,'NW',3),view(size,'S',3)];
  cameras[0].u[3]-=5;
  cameras[1].mask.fill(0);
  cameras[2].slots.fill(256);
  p.palette=[...palette,...Array(257-palette.length).fill(palette[3])];
  traceRays(p.grid,size,cameras);
  // Even if the clipped column aliases a valid ray on the preceding row.
  cameras[0].nearest.fill(0);
  for(const blend of [false,true]){
    const {slots,unseen}=projectColours({...p,cameras,blend});
    assert(slots instanceof Uint16Array);
    assert.equal(slots[i],256);
    assert.equal(unseen,0);
  }
});

test('Interior and unseen cavity voxels receive a swatch while the void remains empty',()=>{
  const size=[5,5,5],grid=new Uint8Array(125).fill(1);
  grid[62]=0;
  const field=Float32Array.from(grid,g=>g?-.5:.5);
  const cameras=['S','W','N','E','Top','Bottom'].map((angle,i)=>view(size,angle,i+1));
  traceRays(grid,size,cameras);
  const options={grid,size,field,cameras,palette};
  const {slots,unseen,surface}=projectColours(options);
  assert.equal(surface,98+6);
  assert.equal(unseen,6);
  assert.equal(slots[62],0);
  assert.equal(slots.filter(Boolean).length,124);
  assert.deepEqual([slots[52],slots[64],slots[72],slots[60],slots[112],slots[12]],[1,2,3,4,5,6]);
  assert.deepEqual(projectColours(options).slots,slots);
});

test('Swatch propagation follows occupied neighbours without wrapping to the next row',()=>{
  const size=[5,2,1],grid=Uint8Array.of(0,0,1,1,1,1,1,0,0,0);
  const field=Float32Array.from(grid,g=>g?-.5:.5);
  const source=Uint16Array.of(0,0,1,0,0,2,0,0,0,0);
  const cameras=[camera({width:5,height:2,x:0,y:0,u:basis[0],v:basis[1],d:basis[2],
    slots:source,mask:Uint8Array.from(source,Boolean)},[0,0,0],basis)];
  traceRays(grid,size,cameras);
  const {slots,unseen}=projectColours({grid,size,field,cameras,palette});
  assert.deepEqual([...slots],[0,0,1,1,1,2,2,0,0,0]);
  assert.equal(unseen,3);
});

test('Flat gradients and entirely unseen components have deterministic fallbacks',()=>{
  const size=[1,1,1],grid=Uint8Array.of(1),field=Float32Array.of(-.5);
  const cameras=[view(size,'W',3),view(size,'S',2)];
  traceRays(grid,size,cameras);
  const options={size,grid,field,cameras,palette,blend:true};
  assert.equal(projectColours(options).slots[0],3);
  for(const c of cameras)c.mask[40]=0;
  assert.deepEqual(projectColours(options),{slots:Uint16Array.of(3),unseen:1,surface:1});
  grid[0]=0;
  assert.deepEqual(projectColours(options),{slots:Uint16Array.of(0),unseen:0,surface:0});
});
