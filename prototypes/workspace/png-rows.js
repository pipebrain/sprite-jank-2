// The sheet worker needs straight RGBA for translucent FLARE frames and
// exact palette indices for embedded Doom PNGs. Neither survives a canvas.
const check=(ok,message)=>{if(!ok)throw Error('PNG: '+message);};
const table=Uint32Array.from({length:256},(_,value)=>{
  for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
  return value;
});
function crc(bytes,first,end){
  let c=0xffffffff;
  for(let i=first;i<end;i++)c=(c>>>8)^table[(c^bytes[i])&255];
  return ~c>>>0;
}

export function hasPNGSignature(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  return bytes.length>=8&&view.getUint32(0)===0x89504e47&&view.getUint32(4)===0x0d0a1a0a;
}

// IDAT bytes replace already-consumed chunks in a private input buffer.
// Keep copies of the small palette and transparency tables before overwrite.
export function parsePNG(bytes,indexed=false){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  check(bytes.length>=33&&hasPNGSignature(bytes),'invalid signature.');
  let length=0,started=false,ended=false;
  let width,height,depth,palette,alpha,offset;
  for(let at=8;at+12<=bytes.length;){
    const size=view.getUint32(at),data=at+8,end=data+size;
    check(end+4<=bytes.length,'truncated chunk.');
    const type=String.fromCharCode(bytes[at+4],bytes[at+5],bytes[at+6],bytes[at+7]);
    check(/^[A-Za-z]{4}$/.test(type),'invalid chunk type.');
    const critical=!(bytes[at+4]&32);
    if(critical||indexed&&(type==='grAb'||type==='tRNS'))
      check(crc(bytes,at+4,end)===view.getUint32(end),type+' checksum mismatch.');
    if(started&&type!=='IDAT')ended=true;
    if(at===8){
      check(type==='IHDR'&&size===13,'missing header.');
      width=view.getUint32(data);
      height=view.getUint32(data+4);
      depth=bytes[data+8];
      check(!bytes[data+10]&&!bytes[data+11]&&bytes[data+12]<=1,'invalid header.');
      if(indexed){
        check([1,2,4,8].includes(depth)&&bytes[data+9]===3&&!bytes[data+12],
          'WAD sprites require a non-interlaced indexed PNG.');
      }else if(depth!==8||bytes[data+9]!==6||bytes[data+12])return null; // FLARE browser fallback
    }else if(type==='PLTE'){
      check(!palette&&!started&&size>0&&size<=768&&size%3===0&&size<=3*(1<<depth),'invalid palette.');
      palette=bytes.slice(data,end);
    }else if(indexed&&type==='tRNS'){
      check(palette&&!alpha&&!started&&size&&size<=palette.length/3,'invalid transparency.');
      alpha=bytes.slice(data,end);
    }else if(indexed&&type==='grAb'){
      check(!offset&&size===8,'invalid grAb offset.');
      offset=[view.getInt32(data),view.getInt32(data+4)];
    }else if(type==='IDAT'){
      check(!ended,'nonconsecutive image data.');
      check(!indexed||palette,'missing PNG palette.');
      started=true;
      bytes.copyWithin(length,data,end);
      length+=size;
    }else if(type==='IEND'){
      check(length&&size===0&&end+4===bytes.length,'invalid end of image.');
      return {width,height,depth,palette,alpha,offset,packed:bytes.subarray(0,length)};
    }else check(!critical,'unexpected critical chunk '+type+'.');
    at=end+4;
  }
  throw Error('PNG: missing end of image.');
}

function paeth(left,up,diagonal){
  const p=left+up-diagonal;
  const a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-diagonal);
  return a<=b&&a<=c?left:b<=c?up:diagonal;
}

// Each row has a permanent zero pixel on the left. Uint8Array addition
// wraps modulo 256 as required by the PNG scanline filters.
function unfilter(type,row,prev,bpp){
  switch(type){
    case 0:break;
    case 1:for(let i=bpp;i<row.length;i++)row[i]+=row[i-bpp];break;
    case 2:for(let i=bpp;i<row.length;i++)row[i]+=prev[i];break;
    case 3:for(let i=bpp;i<row.length;i++)row[i]+=(row[i-bpp]+prev[i])>>>1;break;
    case 4:for(let i=bpp;i<row.length;i++)row[i]+=paeth(row[i-bpp],prev[i],prev[i-bpp]);break;
    default:throw Error('PNG: invalid scanline filter.');
  }
}

// Callers validate the pixel budget before decoding. The row buffer is
// borrowed for one callback and then recycled as the preceding scanline.
export async function inflateRows(packed,stride,height,bpp,onRow){
  const expected=(stride+1)*height;
  let row=new Uint8Array(stride+bpp),prev=new Uint8Array(row.length);
  let input=0,received=0,line=0,filled=0,filter;
  // Bound each inflater input even when a small stream expands enormously.
  const stream=new ReadableStream({
    pull(controller){
      if(input>=packed.length)return controller.close();
      controller.enqueue(packed.subarray(input,input+4096));
      input+=4096;
    }
  });
  await stream.pipeThrough(new DecompressionStream('deflate')).pipeTo(new WritableStream({
    write(chunk){
      received+=chunk.length;
      check(received<=expected,'too much image data.');
      for(let pos=0;pos<chunk.length;){
        if(!filled){filter=chunk[pos++];filled=bpp;}
        const count=Math.min(row.length-filled,chunk.length-pos);
        row.set(chunk.subarray(pos,pos+count),filled);
        pos+=count;
        filled+=count;
        if(filled!==row.length)continue;
        unfilter(filter,row,prev,bpp);
        onRow(line,row.subarray(bpp));
        line++;
        filled=0;
        const swap=row;row=prev;prev=swap;
      }
    }
  }));
  check(received===expected,'truncated image data.');
}
