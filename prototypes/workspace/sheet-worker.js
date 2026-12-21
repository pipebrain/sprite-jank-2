import {detectSheet} from './sheet-detect.js';
import {fingerprint,exportBatch,cropFrame} from './sheet-io.js';
import {candidates} from './reconstruct.js';
import {createFusion} from './fusion.js';
import {autoAlign} from './auto-align.js';
import {gameCatalog,gameSheet,decodePNG,pngHeader} from './game-sources.js';

// A fresh worker owns one export, one analysis or one reconstruction dialog.
// Ordinary sheets are segmented, while game
// sheets retain exact native cuts, including empty cells and equipment layers.
async function processSheet({file,settings,game}){
  if(game){
    const data=await gameSheet(file,game);
    const hash=fingerprint(data.rgba,[data.origin,data.frames],data.indices);
    return {...data,fingerprint:hash};
  }
  const {width,height}=await pngHeader(file);
  const rgba=await decodePNG(file,{width,height});
  const hash=fingerprint(rgba);
  const result=detectSheet({width,height,rgba},settings);
  return {...result,width,height,fingerprint:hash};
}

function sample({frames,rgba,width}){
  // A contact sheet of the first pose only. Do not present later times as
  // additional viewpoints when a sprite has only one heading.
  const group=frames.filter(f=>f.pose===frames[0].pose).slice(0,8);
  return group.map(f=>{
    const ratio=Math.min(1,240/Math.max(f.width,f.height));
    const w=Math.max(1,Math.round(f.width*ratio)),h=Math.max(1,Math.round(f.height*ratio));
    const pixels=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const index=(f.y+Math.floor((y+.5)*f.height/h))*width+f.x+Math.floor((x+.5)*f.width/w);
      pixels.set(rgba.subarray(index*4,index*4+4),4*(y*w+x));
    }
    return {pixels,width:w,height:h,angle:f.angle,mirror:f.source.mirrored};
  });
}

// Only this dialog's worker holds its native source pixels. Repeated previews
// reuse the selected crops, even for an atlas with many unrelated frames.
let crops,registration,fuse;
async function loadViews(sources){
  const bytes=sources.flatMap(s=>s.cuts).reduce((n,{frame})=>n+frame.width*frame.height,0);
  if(bytes>33_554_432)throw Error('Remove a view. The source crops exceed 33,554,432 pixels.');
  crops=new Map();
  const thumbs={};
  for(const source of sources){
    const sheet=await processSheet(source);
    if(sheet.fingerprint!==source.fingerprint)throw Error('The source changed. Reopen '+source.file.name+' before reconstructing.');
    for(const {key,frame} of source.cuts){
      const data=cropFrame({...sheet,scale:100},frame,true);
      crops.set(key,{...data,name:frame.name,pivotX:frame.pivotX,pivotY:frame.pivotY,palette:sheet.origin?.palette,
        mirrored:!!frame.source?.mirrored,reused:!!frame.source?.reused});
      const [image]=sample({...data,frames:[{x:0,y:0,width:frame.width,height:frame.height,source:{}}]});
      let peak=0;
      for(let i=3;i<data.rgba.length;i+=4)peak=Math.max(peak,data.rgba[i]);
      thumbs[key]={...image,peak};
    }
  }
  return thumbs;
}

self.onmessage=async({data:job})=>{
  try{
    if(job.loadViews)return self.postMessage({thumbs:await loadViews(job.loadViews)});
    if(job.solve){
      const views=job.solve.views.map(v=>({...crops.get(v.key),...v}));
      const bank=views[0]?.palette;
      const palette=bank&&views.every(v=>v.palette?.join()===bank.join())?bank:undefined;
      registration={...job.solve,views,palette};
      fuse=null;
      const result=candidates(registration);
      const transfers=Object.values(result).filter(r=>r.cells).map(r=>r.cells.buffer);
      return self.postMessage({result,sequence:job.sequence},transfers);
    }
    if(job.align||job.fusion){
      if(registration?.serial!==job.sequence)throw Error('View registration has changed.');
      if(job.align)return self.postMessage({sequence:job.sequence,align:true,result:autoAlign(registration)});
      fuse??=createFusion(registration);
      const result=fuse(job.fusion);
      return self.postMessage({sequence:job.sequence,fusion:true,result},[result.cells.buffer]);
    }
    if(job.catalog)return self.postMessage({catalog:await gameCatalog(job.catalog)});
    if(job.sample)return self.postMessage({samples:sample(await gameSheet(job.file,job.game))});
    if(job.sources){
      const blob=await exportBatch(job.sources,(source,index)=>{
        self.postMessage({progress:index+1});
        return processSheet(source);
      });
      self.postMessage({blob});
      return;
    }
    const result=await processSheet(job);
    const {width,height,fingerprint,frames,warnings,origin}=result;
    const transfer=[];
    const data={width,height,fingerprint,frames,warnings,origin};
    if(job.preview){
      for(const key of ['rgba','owners','indices'])if(result[key]){
        data[key]=result[key];
        transfer.push(data[key].buffer);
      }
    }
    self.postMessage(data,transfer);
  }catch(error){self.postMessage({sequence:job.sequence,fusion:!!job.fusion,align:!!job.align,
    error:error.message||'Could not read this sheet.'});}
};
