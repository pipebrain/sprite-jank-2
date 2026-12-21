import assert from 'node:assert/strict';
import test from 'node:test';
import { makeTruth, names, palette } from '../fixture.js';
import {
  compare, configureGrid, editCell, editCells, editPatch, example, history, inside, key, materialize, measurements,
  quantize, rebuild, registered, registeredRGBA, renderView, requestFor, rgba, size, views,
} from '../model.js';

const truth = makeTruth();
const rasters = views.map(v => ({width:v.width, height:v.height, slots:renderView(truth, v)}));
const refs = example(rasters);

// Test-only occupancy oracle. Decode the worker's actual character grids using
// independent axes. Keep the first view's colour for editing tests. The browser
// suite exercises the real Rust worker and its surface-distance colour rule.
function intersect({size:[nx,ny,nz],views}) {
  const cells = [];
  for (let x = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++) {
    const samples = views.map(({view, rows, legend}) => {
      let pixel;
      if (view === 'front') pixel = rows[nz-1-z][x];
      else if (view === 'left') pixel = rows[nz-1-z][y];
      else if (view === 'top') pixel = rows[ny-1-y][x];
      else throw Error('Unexpected camera ' + view);
      return legend[pixel] || 0;
    });
    if (samples.every(Boolean)) cells.push([x,y,z,samples[0]]);
  }
  return {cells};
}

test('the original fixture has unique cells, 12 materials and two asymmetric landmarks', () => {
  assert.deepEqual(makeTruth(), truth);
  assert.deepEqual(size, [32,20,48]);
  assert.equal(palette.length, 13);
  assert.equal(palette.length, names.length);
  assert.equal(new Set(palette).size, palette.length);
  assert.equal(truth.length, 7006);
  assert.equal(new Set(truth.map(key)).size, truth.length);
  assert.ok(truth.every(c => inside(c) && c[3] > 0 && palette[c[3]]));
  assert.equal(new Set(truth.map(c => c[3])).size, 12);
  assert.deepEqual(size.map((_,i) => {
    const axis = truth.map(c => c[i]);
    return [Math.min(...axis), Math.max(...axis)];
  }), [[1,30],[2,17],[0,44]]);
  assert.ok(truth.some(c => c.join() === '11,10,44,10'));
  assert.ok(truth.some(c => c.join() === '28,4,17,10'));
});

test('raster rays select the frontmost colour in each camera regardless of traversal order', () => {
  const objects = [[11,10,12,1],[11,3,12,2],[27,10,12,3],[11,10,35,4]];
  const pixels = [35*32+11,35*20+10,9*32+11];
  for (const [i,v] of views.entries()) {
    const image = renderView(objects, v);
    assert.equal(image[pixels[i]], i+2);
    assert.deepEqual(renderView([...objects].reverse(), v), image);
  }
  const front = rasters[0].slots;
  for (const x of [12,19]) assert.equal(front[15*32+x], 12);
});

test('all three projection axes can see depth 511 and resolve occlusion past 255', t=>{
  const original=size.slice();
  t.after(()=>configureGrid(original,true));
  for(const [axis,viewIndex] of [[0,1],[1,0],[2,2]]){
    const dims=[1,1,1];
    dims[axis]=512;
    configureGrid(dims);
    const at=(depth,slot)=>{
      const cell=[0,0,0,slot];
      cell[axis]=axis===1?depth:511-depth;
      return cell;
    };
    const far=at(511,5),middle=at(256,6),near=at(255,7);
    const view=views[viewIndex];
    assert.equal(renderView([far],view)[0],5);
    assert.equal(renderView([far,middle],view)[0],6);
    assert.equal(renderView([middle,near,far],view)[0],7);
    assert.equal(renderView([far,near,middle],view)[0],7);
  }
});

test('large-grid brush edits preserve the first and last base colours',t=>{
  const original=size.slice();
  t.after(()=>configureGrid(original,true));
  configureGrid([512,512,8]);
  const points=[[0,0,0],[511,511,7]];
  const doc={base:[[0,0,0,12],[511,511,7,12]],edits:new Map()};
  const painted=editCells(doc,points,7);
  assert.deepEqual([...painted.edits.keys()],[0,2_097_151]);
  assert.deepEqual(materialize(painted),[[0,0,0,7],[511,511,7,7]]);
  assert.equal(editCells(painted,points,12).edits.size,0);
});

test('palette slots round-trip through RGBA and the alpha threshold is inclusive at 128', () => {
  const slots = Uint8Array.from(palette.keys());
  const bytes = rgba(slots, palette);
  assert.deepEqual([...bytes.slice(0,4)], [0,0,0,0]);
  assert.deepEqual(quantize(bytes, palette), slots);
  const nearRed = [241,50,81];
  assert.deepEqual([...quantize([...nearRed,127,...nearRed,128], palette)], [0,10]);
});

const fullPalette=['#00000000',...Array.from({length:256},(_,i)=>'#ABCD'+i.toString(16).padStart(2,'0'))];

test('all 256 opaque slots survive quantization independently of empty slot 0',()=>{
  const ids=Uint16Array.from(fullPalette.keys());
  assert.deepEqual(quantize(rgba(ids,fullPalette),fullPalette),ids);
  const compact=fullPalette.slice(0,-1);
  assert.deepEqual(quantize([171,205,254,255],compact),Uint8Array.of(255));
  const pixels=[171,206,255,128,171,206,255,127,171,206,255,255];
  assert.deepEqual(quantize(pixels,fullPalette),Uint16Array.of(256,0,256));
  const duplicates=['#00000000','#000000','#000002','#000000'];
  assert.deepEqual(quantize([0,0,0,255,0,0,1,255,0,0,2,255],duplicates),Uint8Array.of(1,1,2));
});

test('edits, transforms and projections distinguish slot 256 from empty space',()=>{
  const doc={base:[[0,0,0,256],[1,0,0,255]],edits:new Map(),palette:fullPalette};
  const points=[[0,0,0],[1,0,0]];
  const painted=editCells(doc,points,256);
  assert.deepEqual([...painted.edits.values()],[[1,0,0,256]]);
  const cleared=editCells(painted,points,0);
  assert.deepEqual(materialize(cleared),[]);
  assert.equal(editPatch(cleared,doc.base).edits.size,0);
  const added=editCell(cleared,[1,0,0],256);
  assert.deepEqual(materialize(added),[[1,0,0,256]]);
  assert.equal(editCell(added,[0,0,0],257),added);
  assert.equal(editPatch(doc,[[0,0,0,0],[1,0,0,257]]),doc);
  const small={...doc,base:[],palette:fullPalette.slice(0,2)};
  assert.equal(editCell(small,[0,0,0],2),small);
  const cells=[[1,0,0,255],[0,1,0,3],[0,0,0,256]];
  assert.deepEqual(renderView(cells,views[0]).slice(-32,-30),Uint16Array.of(256,255));
  const ref={width:2,height:1,enabled:true,x:0,y:0,slots:Uint16Array.of(0,256)};
  assert.equal(registered(ref,views[0]).slots[47*32+16],256);
  assert.throws(()=>requestFor([ref,refs[1]]),/palette slot/);
});

test('RGBA references retain source colour and alpha at the same clipped offsets as masks',()=>{
  const pixels=Uint8ClampedArray.of(1,2,3,255,4,5,6,64,7,8,9,255,10,11,12,128,13,14,15,255,16,17,18,0);
  const source={width:3,height:2,rgba:pixels,slots:quantize(pixels,palette)};
  for(const [axis,x,y,start,offset] of [['front',-2,1,1,18],['top',3,-2,3,4]]){
    const ref={...source,x,y},view={view:axis,width:6,height:4};
    const expected=new Uint8ClampedArray(6*4*4);
    expected.set(pixels.slice(4*start,4*(start+2)),4*offset);
    const registeredPixels=registeredRGBA(ref,view);
    assert.deepEqual(registeredPixels,expected);
    assert.deepEqual(quantize(registeredPixels,palette),registered(ref,view).slots);
    assert.ok(!registeredRGBA({...ref,x:6},view).some(Boolean));
    assert.ok(!registeredRGBA({...ref,y:-4},view).some(Boolean));
  }
});

test('registration centres cropped rasters, grounds vertical views and counts clipped ink', () => {
  const ref = {width:3,height:1,slots:Uint8Array.of(4,0,5),x:0,y:0};
  const front = registered(ref, views[0]);
  const top = registered(ref, views[2]);
  assert.equal(front.slots[47*32+14], 4);
  assert.equal(top.slots[9*32+16], 5);
  const clipped = registered({...ref,x:-15}, views[0]);
  assert.equal(clipped.clipped, 1);
  assert.equal(clipped.slots[47*32+1], 5);
  assert.deepEqual(registered(ref, views[0]), front);
});

test('the worker payload only contains grid settings and enabled character masks', () => {
  const request = requestFor(refs);
  assert.deepEqual(Object.keys(request).sort(), ['cellsPerPixel','coverage','origin','size','views']);
  assert.deepEqual(request.views.map(v => v.view), ['front','left','top']);
  for (const {view,rows,legend,...extra} of request.views) {
    assert.deepEqual(extra, {});
    assert.equal(rows.length, view === 'top' ? 20 : 48);
    assert.ok(rows.every(row => row.length === (view === 'left' ? 20 : 32)));
    for (const s of rows.join('')) if (s !== '.') assert.equal(legend[s], parseInt(s,16));
  }
  const bad = example(rasters);
  bad[1].slots[0] = 13;
  assert.throws(() => requestFor(bad), /palette/);
  bad[1].enabled = bad[2].enabled = false;
  assert.throws(() => requestFor(bad), /two references/);
});

const clean = await rebuild(null, refs, intersect);

test('a perfect three-mask intersection still overfills hidden space', () => {
  const score = measurements(clean.base, refs, truth);
  assert.deepEqual(score.masks.map(m => m.hit), [764,469,382]);
  assert.deepEqual([score.hit,score.missing,score.excess,score.iou], [1615,0,0,1]);
  assert.equal(clean.base.length, 8321);
  assert.deepEqual(score.volume, {hit:7006,missing:0,excess:1315,iou:7006/8321});
  const custom = example(rasters);
  custom[0].custom = true;
  assert.equal(measurements(clean.base, custom, truth).volume, null);
  assert.deepEqual(compare([[2,0,4],[1,1,0]],1), {hit:1,missing:2,excess:1,iou:0.25});
});

test('the shifted side loses coverage, then Y +3 restores the original request and hull', async () => {
  const shifted = example(rasters, true);
  const first = await rebuild(clean, shifted, intersect);
  const score = measurements(first.base, shifted, truth);
  assert.equal(first.base.length, 7789);
  assert.deepEqual(score.masks.map(m => m.missing), [42,7,0]);
  assert.deepEqual([score.excess,score.iou], [0,1566/1615]);
  const corrected = shifted.with(1, {...shifted[1], y:3});
  assert.deepEqual(requestFor(corrected), requestFor(refs));
  const recovered = await rebuild(first, corrected, intersect);
  assert.deepEqual(recovered.base, clean.base);
  const over = shifted.with(1, {...shifted[1], y:4});
  const clipped = measurements(intersect(requestFor(over)).cells, over, truth);
  assert.equal(clipped.clipped, 13);
  assert.equal(clipped.missing, 16);
  assert.deepEqual(refs, example(rasters));
});

test('excluding the damaged side restores active coverage while preserving its diagnostic', () => {
  const shifted = example(rasters, true);
  shifted[1].enabled = false;
  const request = requestFor(shifted);
  assert.deepEqual(request.views.map(v => v.view), ['front','top']);
  const {cells} = intersect(request);
  const score = measurements(cells, shifted, truth);
  assert.equal(cells.length, 10479);
  assert.deepEqual([score.hit,score.iou], [1146,1]);
  assert.deepEqual([score.masks[1].enabled,score.masks[1].excess], [false,256]);
});

test('blank, disjoint and rejected masks cannot silently erase the current model', async () => {
  const previous = editCell(clean,[0,0,0],6);
  const blank = example(rasters);
  blank[0].slots.fill(0);
  const blocked = await rebuild(previous, blank, () => assert.fail('empty mask reached solver'));
  assert.equal(blocked.blocked, true);
  assert.equal(editCell(blocked,[0,0,0],2), blocked);
  assert.deepEqual(materialize(blocked), materialize(previous));
  const disjoint = example(rasters);
  disjoint[0].slots.fill(0);
  disjoint[0].slots[0] = 1;
  const conflict = await rebuild(previous, disjoint, intersect);
  assert.equal(conflict.blocked, true);
  assert.equal(conflict.base, previous.base);
  assert.equal(conflict.edits, previous.edits);
  await assert.rejects(rebuild(null, disjoint, intersect), /no intersection/);
  await assert.rejects(rebuild(previous, refs, () => ({error:'worker failure'})), /worker failure/);
  assert.deepEqual(await rebuild(conflict, refs, intersect), previous);
  assert.deepEqual(await rebuild(conflict, refs, intersect, true), clean);
});

test('edits add, paint and erase by coordinate, undo and redo without mutating the base', () => {
  const initial = {base:[[2,3,4,1],[6,3,4,9]], edits:new Map()};
  let state = {past:[],present:initial,future:[]};
  for (const [p,s] of [[[3,3,4],5],[[2,3,4],10],[[6,3,4],0]]) {
    state = history(state, doc => editCell(doc,p,s));
  }
  const result = [[2,3,4,10],[3,3,4,5]];
  assert.deepEqual(materialize(state.present), result);
  for (let i=0;i<3;i++) state = history(state,'undo');
  assert.equal(state.present, initial);
  assert.deepEqual(materialize(initial), [[2,3,4,1],[6,3,4,9]]);
  assert.equal(history(state,'undo'), state);
  for (let i=0;i<3;i++) state = history(state,'redo');
  assert.deepEqual(materialize(state.present), result);
  assert.equal(history(state,'redo'), state);
  const branch = history(history(state,'undo'), doc => editCell(doc,[3,3,4],0));
  assert.equal(branch.future.length, 0);
  assert.equal(branch.present.edits.size, 1);
  assert.equal(editCell(branch.present,[2,3,4],1).edits.size, 0);
});

test('invalid edits and no-ops preserve identity, and history retains 64 steps', () => {
  const doc = {base:[[1,1,1,5]],edits:new Map()};
  for (const point of [[-1,0,0],[32,0,0],[0,20,0],[0,0,48],[1.5,0,0],[1,1,1,3]]) {
    assert.equal(editCell(doc,point,2), doc);
  }
  for (const slot of [-1,1.5,5,13,NaN]) assert.equal(editCell(doc,[1,1,1],slot), doc);
  let state = {past:[],present:doc,future:[]};
  assert.equal(history(state, d => editCell(d,[1,1,1],5)), state);
  for (let i=0;i<100;i++) state = history(state, d => editCell(d,[1,1,1],1+i%2));
  assert.equal(state.past.length, 64);
});
