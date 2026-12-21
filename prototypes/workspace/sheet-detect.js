// Coordinates are source pixels. Keep the source immutable so trying another
// background key or cut never compounds the previous pass.
const maxFrames=256;
const right=r=>r.x+r.width;
const bottom=r=>r.y+r.height;
const distance=(a,b)=>Math.hypot(
  Math.max(0,a.x-right(b),b.x-right(a)),Math.max(0,a.y-bottom(b),b.y-bottom(a)));

function integer(value,lo,hi,name){
  if(!Number.isInteger(value)||value<lo||value>hi)throw Error(name+' must be a whole number from '+lo+' to '+hi+'.');
}

function median(values){
  values.sort((a,b)=>a-b);
  return values[values.length>>1];
}
function tone(samples){
  return [0,1,2].map(c=>median(samples.map(p=>p[c])));
}
function matches(r,g,b,colour,limit){
  return (r-colour[0])**2+(g-colour[1])**2+(b-colour[2])**2<=limit;
}

function backgroundTones({width:w,height:h,rgba},background,key,limit,warnings){
  if(background==='none'||background==='alpha')return [];
  if(background==='key'){
    if(!/^#[0-9a-f]{6}$/i.test(key))throw Error('Choose a six-digit background colour.');
    return [key.slice(1).match(/../g).map(ch=>parseInt(ch,16))];
  }
  // Native transparent pixels are stronger evidence than the RGB values
  // under them, which decoders may discard or replace with black.
  if(background==='auto'){
    for(let i=3;i<rgba.length;i+=4)if(!rgba[i])return [];
  }
  const edge=[];
  function sample(x,y){
    const i=(x+y*w)*4;
    if(!rgba[i+3])return;
    const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
    edge.push([r,g,b,(r+g+b)/3]);
  }
  for(let x=0;x<w;x++)sample(x,0);
  for(let y=1;y<h;y++)sample(w-1,y);
  if(h>1)for(let x=w-2;x>=0;x--)sample(x,h-1);
  if(w>1)for(let y=h-2;y>0;y--)sample(0,y);
  if(!edge.length)return [];
  if(background==='corner')return [tone(edge)];

  // A baked checkerboard repeats both tones around the perimeter. A single
  // foreground object touching an edge should not become a second key.
  const light=edge.map(p=>p[3]).sort((a,b)=>a-b);
  const lo=light[edge.length>>2],hi=light[(edge.length*3)>>2];
  const share=colours=>edge.filter(([r,g,b])=>colours.some(c=>matches(r,g,b,c,limit))).length/edge.length;
  if(hi-lo>=12){
    const mid=(lo+hi)/2;
    const changes=edge.filter((p,i)=>i&&(p[3]>mid)!==(edge[i-1][3]>mid)).length;
    if(changes>=7){
      const keys=[tone(edge.filter(p=>p[3]<=mid)),tone(edge.filter(p=>p[3]>mid))];
      if(share(keys)>.85){
        warnings.push('Two repeating background colours detected. Check highlights and edges.');
        return keys;
      }
    }
  }
  const colour=tone(edge);
  if(share([colour])>=.65)return [colour];
  warnings.push('No consistent background found. Choose a key colour or use Grid.');
  return [];
}

// Reuse a bounded queue for matte regions and foreground objects. A sheet can
// have millions of pixels, so no per-pixel objects or recursive flood fills.
function flood(labels,w,h,queue,start,value){
  const target=labels[start];
  let n=1,x0=w,y0=h,x1=0,y1=0;
  queue[0]=start;
  labels[start]=value;
  for(let k=0;k<n;k++){
    const i=queue[k],x=i%w,y=(i/w)|0;
    if(x<x0)x0=x;
    if(y<y0)y0=y;
    if(x>x1)x1=x;
    if(y>y1)y1=y;
    for(let row=Math.max(0,y-1);row<=Math.min(h-1,y+1);row++){
      const end=row*w+Math.min(w-1,x+1);
      for(let j=row*w+Math.max(0,x-1);j<=end;j++){
        if(labels[j]!==target)continue;
        queue[n++]=j;
        labels[j]=value;
      }
    }
  }
  return {x:x0,y:y0,width:x1-x0+1,height:y1-y0+1,count:n};
}

const ink=65535,matte=65534;
function prepare(image,background,key,tolerance,alpha,warnings,needsObjects){
  const {width:w,height:h}=image;
  const limit=tolerance**2;
  const tones=backgroundTones(image,background,key,limit,warnings);
  const rgba=new Uint8ClampedArray(image.rgba);
  const labels=new Uint16Array(w*h);
  for(let i=0;i<labels.length;i++){
    const j=i*4;
    if(!rgba[j+3])continue;
    if(background!=='none'&&rgba[j+3]<alpha){
      rgba[j+3]=0;
      continue;
    }
    labels[i]=ink;
    for(const colour of tones)if(matches(rgba[j],rgba[j+1],rgba[j+2],colour,limit)){
      labels[i]=matte;
      break;
    }
  }
  const queue=needsObjects||tones.length?new Uint32Array(w*h):null;
  if(tones.length){
    // The explicit key applies everywhere. With a sampled matte, preserve
    // tiny enclosed highlights while removing gaps between arms and bodies.
    const minHole=Math.max(6,Math.round(w*h/65536));
    for(let i=0;i<labels.length;i++)if(labels[i]===matte){
      const r=flood(labels,w,h,queue,i,0);
      const keep=background!=='key'&&r.count<minHole&&r.x&&r.y&&right(r)<w&&bottom(r)<h;
      for(let j=0;j<r.count;j++){
        if(keep)labels[queue[j]]=ink;
        else rgba[queue[j]*4+3]=0;
      }
    }
  }
  return {rgba,labels,queue};
}

function grid(w,h,columns,rows,gap,margin,labels,warnings){
  integer(columns,1,maxFrames,'Columns');
  integer(rows,1,maxFrames,'Rows');
  integer(gap,0,8192,'Gap');
  integer(margin,0,8192,'Margin');
  if(columns*rows>maxFrames)throw Error('Choose a grid with at most 256 frames.');
  const across=w-2*margin-(columns-1)*gap,down=h-2*margin-(rows-1)*gap;
  const width=Math.floor(across/columns),height=Math.floor(down/rows);
  if(width<1||height<1)throw Error('Grid cells must be at least one pixel wide and high.');
  if(across%columns||down%rows)warnings.push('Uneven grid. Some pixels at the right or bottom will be unused.');
  const frames=[];
  let empty=0;
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const x=margin+col*(width+gap),y=margin+row*(height+gap);
    frames.push({x,y,width,height});
    let filled=false;
    for(let j=y;j<y+height&&!filled;j++)for(let i=x;i<x+width;i++){
      if(labels[j*w+i]){filled=true;break;}
    }
    if(!filled)empty++;
  }
  if(empty)warnings.push('Empty grid cells: '+empty+'. Kept to preserve frame order.');
  return frames;
}

function include(a,b){
  const x=Math.min(a.x,b.x),y=Math.min(a.y,b.y);
  a.width=Math.max(right(a),right(b))-x;
  a.height=Math.max(bottom(a),bottom(b))-y;
  a.x=x;a.y=y;
  a.count+=b.count;
}

function objects(w,h,labels,queue,warnings){
  const parts=[];
  for(let i=0;i<labels.length;i++)if(labels[i]===ink){
    if(parts.length>=8192){
      warnings.push('Too many fragments. Adjust the background or switch to Grid.');
      return [];
    }
    const id=parts.length+1;
    parts.push({...flood(labels,w,h,queue,i,id),id});
  }
  if(!parts.length){
    warnings.push('No foreground detected. Check the background and alpha settings.');
    return [];
  }
  parts.sort((a,b)=>b.count-a.count);
  const sprites=[],groups=new Uint16Array(parts.length+1);
  // Detached accents can join a nearby body. Require tiny specks on large
  // scans to stay particularly close so they don't create spurious crops.
  const speck=Math.floor(parts[0].count/10000);
  for(const part of parts){
    const tiny=part.count<=speck;
    let nearest,score=Infinity;
    for(const r of sprites){
      if(part.count>r.count*.18)continue;
      const gap=distance(r,part);
      if(gap>Math.max(1,Math.max(r.width,r.height)*(tiny ? .01 : .13)))continue;
      const d=gap+Math.hypot(r.x+r.width/2-part.x-part.width/2,r.y+r.height/2-part.y-part.height/2)*.1;
      if(d<score){score=d;nearest=r;}
    }
    if(nearest){
      groups[part.id]=nearest.owner;
      include(nearest,part);
    }else if(!tiny){
      if(sprites.length>=maxFrames){
        warnings.push('More than 256 frames detected. Adjust the background or crop the sheet.');
        return [];
      }
      const owner=sprites.length+1;
      groups[part.id]=owner;
      sprites.push({...part,owner});
    }
  }
  for(let i=0;i<labels.length;i++)labels[i]=groups[labels[i]];
  return sprites;
}

// Only split a touching pair when a thin bridge separates two substantial
// peaks. A missing frame must never be manufactured to satisfy a count.
function bridge(r,w,labels){
  const counts=new Uint32Array(r.width);
  for(let y=r.y;y<bottom(r);y++)for(let dx=0;dx<r.width;dx++){
    if(labels[y*w+r.x+dx]===r.owner)counts[dx]++;
  }
  const peak=Math.max(...counts);
  let best=Infinity,cut=0,left=0;
  for(let i=1;i<r.width;i++){
    left+=counts[i-1];
    if(i<r.width*.22||i>r.width*.78||left<r.count*.22||left>r.count*.78)continue;
    const thickness=Math.min(counts[i-1],counts[i]);
    if(peak<3||thickness>Math.max(1,peak*.24))continue;
    const score=thickness/peak+Math.abs(.5-i/r.width)*.1;
    if(score<best){best=score;cut=i;}
  }
  if(!cut||Math.min(Math.max(...counts.subarray(0,cut)),Math.max(...counts.subarray(cut)))<peak*.6)return;
  return r.x+cut;
}

function splitStrip(sprites,columns,w,labels,warnings){
  const candidates=sprites.slice();
  const original=sprites.length;
  while(sprites.length<columns&&candidates.length){
    candidates.sort((a,b)=>b.width-a.width);
    const r=candidates.shift();
    const cut=bridge(r,w,labels);
    if(!cut)continue;
    const halves=[r.owner,sprites.length+1].map(owner=>({owner,x:w,y:bottom(r),endX:0,endY:0,count:0}));
    for(let y=r.y;y<bottom(r);y++)for(let x=r.x;x<right(r);x++){
      const i=y*w+x;
      if(labels[i]!==r.owner)continue;
      const half=halves[Number(x>=cut)];
      labels[i]=half.owner;
      half.count++;
      half.x=Math.min(x,half.x);
      half.y=Math.min(y,half.y);
      half.endX=Math.max(x+1,half.endX);
      half.endY=Math.max(y+1,half.endY);
    }
    for(const half of halves){
      half.width=half.endX-half.x;
      half.height=half.endY-half.y;
    }
    Object.assign(r,halves[0]);
    sprites.push(halves[1]);
    candidates.push(r,halves[1]);
  }
  if(sprites.length>original)warnings.push('Possible touching frames split. Check the cuts.');
  if(sprites.length!==columns)warnings.push('Expected '+columns+' frames, found '+sprites.length+'. Review the cuts.');
}

function readingOrder(sprites){
  const rows=[];
  for(const r of sprites.sort((a,b)=>a.y-b.y)){
    const row=rows.find(band=>Math.min(band.end,bottom(r))-Math.max(band.start,r.y)>=Math.min(r.height,band.end-band.start)*.5);
    if(row){
      row.start=Math.max(row.start,r.y);
      row.end=Math.min(row.end,bottom(r));
      row.sprites.push(r);
    }else rows.push({start:r.y,end:bottom(r),sprites:[r]});
  }
  return rows.flatMap(row=>row.sprites.sort((a,b)=>a.x-b.x));
}

export function detectSheet(image,{background='auto',tolerance=32,alpha=128,mode='auto',
  columns=1,rows=1,gap=0,margin=0,key}={}){
  const {width:w,height:h,rgba:source}=image;
  integer(w,1,8192,'Width');
  integer(h,1,8192,'Height');
  if(w*h>16777216)throw Error('Use a sheet with at most 16,777,216 pixels.');
  if(!(source instanceof Uint8ClampedArray||source instanceof Uint8Array)||source.length!==w*h*4)
    throw Error('Invalid sheet RGBA data.');
  integer(alpha,0,255,'Alpha threshold');
  integer(tolerance,0,255,'Tolerance');
  if(!['auto','alpha','corner','key','none'].includes(background))throw Error('Unknown background option.');
  if(!['auto','grid','strip'].includes(mode))throw Error('Unknown sheet mode.');
  if(mode==='strip')integer(columns,1,maxFrames,'Frame count');
  const warnings=[];
  const {rgba,labels,queue}=prepare(image,background,key,tolerance,alpha,warnings,mode!=='grid');
  if(mode==='grid')return {rgba,frames:grid(w,h,columns,rows,gap,margin,labels,warnings),warnings};
  const sprites=objects(w,h,labels,queue,warnings);
  if(!sprites.length)return {rgba,frames:[],warnings};
  if(mode==='strip')splitStrip(sprites,columns,w,labels,warnings);
  const sorted=mode==='strip'?sprites.sort((a,b)=>a.x-b.x):readingOrder(sprites);
  const frames=sorted.map(({x,y,width,height})=>({x,y,width,height}));
  // Tall adjacent figures can overlap in X without touching at all. A crop
  // needs per-pixel ownership only when bounding rectangles overlap.
  const overlap=frames.some((a,i)=>frames.some((b,j)=>i<j&&a.x<right(b)&&a.y<bottom(b)&&b.x<right(a)&&b.y<bottom(a)));
  if(!overlap)return {rgba,frames,warnings};
  for(const [i,r] of frames.entries())r.owner=sorted[i].owner;
  return {rgba,frames,warnings,owners:labels};
}
