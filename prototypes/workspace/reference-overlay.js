import {registered,registeredRGBA,rgba,views} from './model.js';

const sources={Front:0,Back:0,Side:1,Left:1,Top:2,Bottom:2};
const images=new WeakMap();

// A new source object is created on import, registration or mask edits.
// Cache only the small registered raster, never the projected screen image.
function raster(source,index,palette){
  const cached=images.get(source);
  if(cached?.index===index&&cached.palette===palette)return cached.image;
  const view=views[index];
  const image=document.createElement('canvas');
  image.width=view.width;
  image.height=view.height;
  const data=source.rgba?registeredRGBA(source,view):rgba(registered(source,view).slots,palette);
  const pixels=new ImageData(data,view.width,view.height);
  image.getContext('2d').putImageData(pixels,0,0);
  images.set(source,{index,palette,image});
  return image;
}

export function drawReference(ctx,view,reference,camera){
  if(!reference?.source)return;
  const {index,opacity,source}=reference;
  if(!views[index]||sources[camera.view]!==index||!Number.isFinite(opacity)||opacity<=0)return;
  // Invert the reference rays in model.js. Pixels increase right and down.
  // The camera basis performs the flips for Back, Left and Bottom and
  // carries the exact backing-pixel scale, including linked zoom and pan.
  const right=index===1?1:0,up=index===2?1:2;
  const origin=[0,0,0];
  origin[up]=views[index].height;
  const [x,y]=view.project(...origin);
  const [ux,uy]=view.axes[right],[vx,vy]=view.axes[up];
  ctx.save();
  ctx.setTransform(ux,uy,-vx,-vy,x,y);
  ctx.imageSmoothingEnabled=false;
  ctx.globalAlpha=Math.min(1,opacity);
  ctx.drawImage(raster(source,index,reference.palette),0,0);
  ctx.restore();
}
