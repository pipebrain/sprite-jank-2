// Lossless 8-bit RGBA. Use the same PNG writer in the browser and Node.
function chunk(type, data) {
  const bytes = new Uint8Array(12 + data.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0,data.length);
  bytes.set(new TextEncoder().encode(type),4);
  bytes.set(data,8);
  let crc = 0xffffffff;
  for (let i=4; i<bytes.length-4; ++i) {
    crc ^= bytes[i];
    for (let n=0;n<8;n++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  view.setUint32(bytes.length-4, ~crc);
  return bytes;
}

export async function png(width,height,rgba) {
  if (![width,height].every(n => Number.isInteger(n) && n>0 && n<=8192) ||
    width*height>8_388_608 || rgba.length !== width*height*4 ||
    !(rgba instanceof Uint8ClampedArray || rgba instanceof Uint8Array)) {
    throw Error('Invalid PNG buffer size');
  }
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0,width);
  view.setUint32(4,height);
  ihdr[8]=8; ihdr[9]=6;
  const stride = width*4;
  const raw = new Uint8Array((stride+1)*height);
  for (let i=0;i<height;i++) {
    raw.set(rgba.subarray(i*stride,(i+1)*stride),i*(stride+1)+1);
  }
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'));
  const zlib = new Uint8Array(await new Response(stream).arrayBuffer());
  const file = new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),
    chunk('IDAT',zlib),chunk('IEND',new Uint8Array(0))]);
  return new Uint8Array(await file.arrayBuffer());
}
