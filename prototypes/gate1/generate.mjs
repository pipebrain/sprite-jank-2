import {writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {crc32} from 'node:zlib';
import {makeTruth, palette, names} from './fixture.js';
import {views,renderView,rgba,key,inside} from './model.js';

// Write each input as a real RGBA PNG. The browser reads the raster through its image decoder.
function png(width,height,bytes) {
  const u32=n=>{const buf=Buffer.alloc(4);buf.writeUInt32BE(n);return buf;};
  const chunk=(name,payload)=>{
    const data=Buffer.concat([Buffer.from(name),payload]);
    return Buffer.concat([u32(payload.length),data,u32(crc32(data))]);
  };
  const scanlines=Buffer.alloc(height*(1+4*width));
  for (let y=0;y<height;y++) scanlines.set(bytes.subarray(y*width*4,(y+1)*width*4),y*(width*4+1)+1);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([u32(width),u32(height),Buffer.from([8,6,0,0,0])])),
    chunk('IDAT',deflateSync(scanlines)),chunk('IEND',Buffer.alloc(0))]);
}
const cells=makeTruth().sort((a,b)=>key(a)-key(b));
if (new Set(cells.map(key)).size!==cells.length || cells.some(c=>!inside(c) || !palette[c[3]] || !c[3])) throw Error('Invalid fixture');
const references=views.map(v=>'data:image/png;base64,'+png(v.width,v.height,rgba(renderView(cells,v),palette)).toString('base64'));
const truth=Buffer.from(cells.flat()).toString('base64');
await writeFile('fixture-data.json',JSON.stringify({references,truth,palette,names}));
