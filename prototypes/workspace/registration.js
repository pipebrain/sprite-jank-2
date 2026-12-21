// Pixel coordinates are measured from the image's top left. A pivot is a
// pixel boundary, shared by all the supplied views at world (0,0,0).
// Screen directions describe a character facing -Y, Z up. A character
// looking screen-left (W) is seen from +X, just like the Right viewport.
export const headings=['S','SW','W','NW','N','NE','E','SE','Top','Bottom'];
export function heading(value){
  const s=String(value??'').trim().toLowerCase();
  const aliases={front:'S',back:'N',right:'W',side:'W',left:'E','+x':'W','-x':'E','+y':'N','-y':'S','+z':'Top','-z':'Bottom'};
  return headings.find(a=>a.toLowerCase()===s)||(Object.hasOwn(aliases,s)?aliases[s]:'');
}
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const snap=n=>Math.abs(n-Math.round(n))<1e-8?Math.round(n)+0:n;
export function axes(angle,elevation=0){
  if(angle==='Top')return {u:[1,0,0],v:[0,-1,0],d:[0,0,1]};
  if(angle==='Bottom')return {u:[-1,0,0],v:[0,-1,0],d:[0,0,-1]};
  const i=headings.indexOf(angle);
  if(i<0)throw Error('Assign a viewing direction to each included frame.');
  const a=i*Math.PI/4,b=elevation*Math.PI/180;
  const x=snap(Math.cos(a)),y=snap(Math.sin(a)),c=Math.cos(b),s=Math.sin(b);
  return {u:[x,y,0],v:[y*s,-x*s,-c],d:[y*c,-x*c,s]};
}

export function foreground(view,alpha){
  const {width,height,rgba}=view;
  let left=width,right=0,top=height,bottom=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    if(rgba[4*(x+y*width)+3]<alpha)continue;
    if(x<left)left=x;
    if(x>=right)right=x+1;
    if(y<top)top=y;
    if(y>=bottom)bottom=y+1;
  }
  if(!right)return null;
  return {left,top,w:right-left,h:bottom-top};
}

const int=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
export function register(views,alpha,elevation){
  if(!Array.isArray(views)||!views.length||views.length>10)throw Error('Include between 1 and 10 views of a single pose.');
  if(!int(alpha,1,255)||!int(elevation,0,75))throw Error('Use an alpha cutoff of 1–255 and elevation of 0–75°.');
  let pixels=0;
  return views.map((view,i)=>{
    const {width,height,rgba,indices,pivotX,pivotY,shiftX=0,shiftY=0}=view;
    if(!int(width,1,8192)||!int(height,1,8192)||width*height>16_777_216||
      !(rgba instanceof Uint8Array||rgba instanceof Uint8ClampedArray)||rgba.length!==width*height*4||
      (indices&&(!(indices instanceof Uint8Array)||indices.length!==width*height)))throw Error('Invalid frame pixels.');
    pixels+=width*height;
    if(pixels>33_554_432)throw Error('Select fewer frames. A solve can read up to 33,554,432 source pixels.');
    if(![pivotX,pivotY,shiftX,shiftY].every(n=>int(n,-8192,8192)))throw Error('Use whole-pixel pivots and offsets within ±8,192.');
    const name=view.name||'View '+(i+1);
    const box=foreground(view,alpha);
    if(!box)throw Error(name+' is empty. Lower the alpha cutoff or exclude the view.');
    const angle=heading(view.angle)||(views.length===1&&(!view.angle||view.angle==='All')?'S':'');
    const {left,top,w,h}=box;
    const x=left-pivotX+shiftX,y=top-pivotY+shiftY;
    return {name,angle,...axes(angle,elevation),x,y,w,h,left,top,view};
  });
}

// The intersection of the extruded image rectangles bounds the hull.
// Enumerating triples of planes also handles oblique and elevated cameras.
// At most 40 planes are involved. Bounds use the same registration as sampling.
export function support(views){
  const planes=[];
  for(const {u,v,x,y,w,h} of views)planes.push([u,x,x+w],[v,y,y+h]);
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  let independent=false;
  for(let i=0;i<planes.length;i++)for(let j=0;j<i;j++)for(let k=0;k<j;k++){
    const a=planes[i],b=planes[j],c=planes[k];
    const x=cross(b[0],c[0]),y=cross(c[0],a[0]),z=cross(a[0],b[0]);
    const det=dot(x,a[0]);
    if(Math.abs(det)<1e-7)continue;
    independent=true;
    for(const m of [1,2])for(const n of [1,2])for(const q of [1,2]){
      const point=x.map((v,t)=>(v*a[m]+y[t]*b[n]+z[t]*c[q])/det);
      if(planes.some(([normal,min,max])=>{
        const d=dot(normal,point);
        return d<min-1e-7||d>max+1e-7;
      }))continue;
      for(let t=0;t<3;t++){
        lo[t]=Math.min(lo[t],point[t]);
        hi[t]=Math.max(hi[t],point[t]);
      }
    }
  }
  if(!independent)return {error:'The hull needs at least two nonparallel views. Add a side or top view, or use Inflate.'};
  if(hi.some((v,i)=>v-lo[i]<1e-7))return {error:'The image bounds do not overlap. Check the pivots, shifts and viewing directions.'};
  const origin=lo.map(v=>Math.floor(snap(v)));
  const extent=hi.map((v,i)=>Math.ceil(snap(v))-origin[i]);
  return {origin,extent};
}

// Downsample each view at a common pitch. Foreground coordinates keep their
// relation to the shared pivot, even when an anchor lies outside the crop.
export function raster(source,scale,alpha){
  const {w,h,left,top,x,y,view}=source;
  const width=Math.max(1,Math.ceil(snap(w*scale))),height=Math.max(1,Math.ceil(snap(h*scale)));
  const rgba=new Uint8ClampedArray(width*height*4);
  const indices=view.indices&&new Uint8Array(width*height);
  const mask=new Uint8Array(width*height);
  for(let v=0;v<height;v++)for(let u=0;u<width;u++){
    const px=left+Math.min(w-1,Math.floor((u+.5)/scale));
    const py=top+Math.min(h-1,Math.floor((v+.5)/scale));
    const i=px+py*view.width,j=u+v*width;
    if(view.rgba[4*i+3]<alpha)continue;
    mask[j]=1;
    rgba.set(view.rgba.subarray(4*i,4*i+4),4*j);
    rgba[4*j+3]=255;
    if(indices)indices[j]=view.indices[i];
  }
  if(!mask.some(Boolean))throw Error(source.name+' disappeared at this grid resolution. Increase the grid limit or exclude it.');
  return {name:source.name,angle:source.angle,width,height,x:x*scale,y:y*scale,rgba,indices,mask,
    u:source.u,v:source.v,d:source.d};
}
