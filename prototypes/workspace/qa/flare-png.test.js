import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,deflateSync} from 'node:zlib';
import {flarePixels} from '../flare-png.js';

const signature=Buffer.from('89504e470d0a1a0a','hex');
function chunk(name,data=Buffer.alloc(0)){
  const bytes=Buffer.alloc(12+data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(name,4);
  bytes.set(data,8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4,-4)),bytes.length-4);
  return bytes;
}
function header({width,height},depth=8,type=6,interlace=0){
  const data=Buffer.alloc(13);
  data.writeUInt32BE(width);
  data.writeUInt32BE(height,4);
  data.set([depth,type,0,0,interlace],8);
  return chunk('IHDR',data);
}
const tiny={width:1,height:1};
const end=chunk('IEND');
const data=raw=>chunk('IDAT',deflateSync(Buffer.from(raw)));
const png=(...chunks)=>new Blob([signature,header(tiny),...chunks,end]);

// Encode by looking at the original pixels, independently of row buffers.
function filtered(pixels,{width,height}){
  const stride=width*4,raw=Buffer.alloc(height*(stride+1));
  let n=0;
  for(let y=0;y<height;y++){
    const mode=y%5;
    raw[n++]=mode;
    for(let x=0;x<stride;x++){
      const i=y*stride+x,a=x<4?0:pixels[i-4],b=y===0?0:pixels[i-stride];
      const c=x<4||!y?0:pixels[i-stride-4];
      const distances=[Math.abs(b-c),Math.abs(a-c),Math.abs(a+b-2*c)];
      const closest=distances.indexOf(Math.min(...distances));
      const guess=[0,a,b,Math.floor((a+b)/2),[a,b,c][closest]][mode];
      raw[n++]=pixels[i]-guess;
    }
  }
  return raw;
}

test('all five filters, multiple IDAT chunks and cropped rows retain exact straight RGBA',async()=>{
  // Three encoded rows occupy 16,383 bytes, placing the next filter byte
  // exactly at the end of a 16 KiB inflater block.
  const size={width:1365,height:11};
  let seed=17;
  const pixels=Uint8ClampedArray.from({length:size.width*size.height*4},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed>>>24;
  });
  pixels.set([255,2,3,0,127,230,255,1,101,7,84,127]);
  const packed=deflateSync(filtered(pixels,size));
  assert(packed.length>16384);
  const image=new Blob([signature,header(size),chunk('PLTE',Buffer.from([0,0,0])),
    chunk('IDAT',packed.subarray(0,1)),chunk('IDAT'),chunk('IDAT',packed.subarray(1,135)),
    chunk('IDAT',packed.subarray(135)),end]);
  assert.deepEqual(await flarePixels(image,size),pixels);
  const crop={x:1359,y:3,width:6,height:8};
  const expected=new Uint8ClampedArray(crop.width*crop.height*4);
  for(let y=0;y<crop.height;y++){
    const start=((crop.y+y)*size.width+crop.x)*4;
    expected.set(pixels.subarray(start,start+crop.width*4),y*crop.width*4);
  }
  assert.deepEqual(await flarePixels(image,size,crop),expected);
});

test('RGB, 16-bit and interlaced PNGs request browser fallback',async()=>{
  for(const [depth,type,interlace,bytes] of [[8,2,0,3],[16,6,0,8],[8,6,1,4]]){
    const file=new Blob([signature,header(tiny,depth,type,interlace),data(Buffer.alloc(1+bytes)),end]);
    assert.equal(await flarePixels(file,tiny),null);
  }
});

test('invalid dimensions, excessive input and crop bounds fail before loading the file',async()=>{
  const file={size:256,arrayBuffer(){assert.fail('unexpected read');}};
  await assert.rejects(flarePixels({...file,size:32*1024*1024+1},tiny),/32 MiB/);
  for(const size of [{width:8193,height:1},{width:0,height:2},{width:6144,height:6145}])
    await assert.rejects(flarePixels(file,size),/atlas size/);
  for(const window of [{x:-1,y:0,...tiny},{x:1,y:1,...tiny},{x:0,y:0,height:0,width:1},{x:0,y:.5,...tiny}])
    await assert.rejects(flarePixels(file,tiny,window),/crop bounds/);
  await assert.rejects(flarePixels(file,{width:6144,height:6144}),/crop bounds/);
  await assert.rejects(flarePixels(png(data([0,1,2,3,4])),{width:1,height:2}),/dimensions changed/);
});

test('critical chunk checksums, ordering and missing data are validated',async()=>{
  const idat=data([0,1,2,3,4]);
  const chunks=[header(tiny),chunk('PLTE',Buffer.alloc(3)),idat,end];
  for(const index of chunks.keys()){
    const altered=chunks.map(c=>Buffer.from(c));
    altered[index][altered[index].length-1]^=1;
    await assert.rejects(flarePixels(new Blob([signature,...altered]),tiny),/checksum/);
  }
  await assert.rejects(flarePixels(png(idat).slice(0,-2),tiny),/end of image/);
  await assert.rejects(flarePixels(png(idat).slice(0,-18),tiny),/truncated chunk/);
  await assert.rejects(flarePixels(png(idat,chunk('tEXt'),idat),tiny),/nonconsecutive/);
  await assert.rejects(flarePixels(png(chunk('ABCD'),idat),tiny),/critical chunk/);
  await assert.rejects(flarePixels(png(),tiny),/end of image/);
});

test('inflated byte counts, zlib integrity and scanline filters are checked',async()=>{
  await assert.rejects(flarePixels(png(data([0,1,2])),tiny),/truncated image/);
  await assert.rejects(flarePixels(png(data(Buffer.alloc(512*1024))),tiny),/too much image/);
  await assert.rejects(flarePixels(png(data([5,0,0,0,0])),tiny),/invalid scanline filter/);
  const bad=deflateSync(Buffer.from([0,1,2,3,4]));
  bad[bad.length-1]^=1;
  await assert.rejects(flarePixels(png(chunk('IDAT',bad)),tiny));
});
