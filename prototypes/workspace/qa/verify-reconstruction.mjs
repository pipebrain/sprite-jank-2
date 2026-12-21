// Optional 1C/1D integration check. Run with no arguments for Kestrel, or pass
// freedoom2.wad, a FLARE 1.15 mods folder and/or --left|--right <sheet.png>
// for a five-view turnaround in the indicated screen direction. Read only.
import assert from 'node:assert/strict';
import {openAsBlob} from 'node:fs';
import {basename,join} from 'node:path';
import {makeTruth,palette} from '../../gate1/fixture.js';
import {renderView,rgba,views as planes} from '../../gate1/model.js';
import {gameCatalog,gameSheet,pngHeader} from '../game-sources.js';
import {flarePixels} from '../flare-png.js';
import {detectSheet} from '../sheet-detect.js';
import {turntable} from '../pose-inputs.js';
import {cropFrame} from '../sheet-io.js';
import {encodeProject,decodeProject} from '../project-file.js';
import {reconstruct,candidates,unpack} from '../reconstruct.js';
import {createFusion} from '../fusion.js';

function checkProject(name,result,options){
  const {size,cells,palette,names,method,metrics}=result;
  assert(cells.length>0&&Math.max(...size)<=options.limit,name);
  assert.equal(cells.length,result.count);
  assert.equal(metrics.views.length,options.views.length);
  if(method==='inflate')assert.equal(metrics.views[0].iou,1,name);
  if(method==='hull')assert.equal(metrics.excess,0,name);
  assert(metrics.iou>0&&metrics.iou<=1,name);
  if(options.palette)assert.deepEqual(palette.slice(1),options.palette,name);
  // The editor writer validates the grid, palette, duplicates and every slot.
  const doc={name,size,palette,names,base:cells,edits:new Map(),refs:[],example:null,blocked:false,label:name};
  assert.deepEqual(decodeProject(encodeProject(doc)).base,cells,name);
  console.log(name,{method,size,voxels:cells.length,iou:metrics.iou});
}

// Score both candidates against exactly the same registered masks, as in the
// preview worker. Ensure the editor can read the packed cells after transfer.
function compare(name,options){
  const pair=candidates(options);
  let hull;
  for(const packed of Object.values(pair)){
    assert(!packed.error,packed.error);
    const result=unpack(packed);
    checkProject(name,result,options);
    if(result.method==='hull')hull=result;
  }
  assert.equal(pair.inflate.scale,pair.hull.scale);
  const fuse=createFusion(options),neutral=fuse({});
  assert.equal(neutral.count,hull.count,name);
  assert.deepEqual(neutral.metrics,hull.metrics,name);
  // Both methods enumerate cells in the same order. Remove the extra margin
  // for relief before comparing the location of every unmodified voxel.
  const shift=hull.origin.map((n,i)=>Math.round((n-neutral.origin[i])*neutral.scale));
  for(let i=0;i<hull.count;i++)for(let axis=0;axis<3;axis++)
    assert.equal(neutral.cells[4*i+axis],hull.cells[i][axis]+shift[axis],name);
  const mixed=fuse({mix:.05,softness:.8,relief:.3,blend:true});
  checkProject(name,unpack(mixed),options);
  assert.deepEqual(fuse({}).cells,neutral.cells,name);
  return hull;
}

// Native-scale oracle. Search the entire front and side crop volume, independent
// of the solver's bound estimation, in integer cells relative to the pivots.
function checkHull(views,result){
  const {cells,origin:[ox,oy,oz],scale,metrics}=result;
  assert.equal(scale,1);
  const occupied=new Set(cells.map(([x,y,z])=>[x+ox,y+oy,z+oz].join()));
  const front=views.find(f=>f.angle==='S'),side=views.find(f=>f.angle==='W');
  const hits=views.map(()=>new Set()),q=Math.SQRT1_2;
  let expected=0;
  for(let x=-front.pivotX;x<front.width-front.pivotX;x++)
    for(let y=-side.pivotX;y<side.width-side.pivotX;y++){
      const right={S:x+.5,SW:(x+y+1)*q,W:y+.5,NW:(y-x)*q,N:-x-.5,
        NE:-(x+y+1)*q,E:-y-.5,SE:(x-y)*q,Top:x+.5};
      const cols=views.map(f=>Math.floor(f.pivotX+right[f.angle]));
      if(views.some((f,i)=>cols[i]<0||cols[i]>=f.width))continue;
      layers:for(let z=front.pivotY-front.height;z<front.pivotY;z++){
        const indices=[];
        for(const [i,f] of views.entries()){
          const v=f.pivotY-1-(f.angle==='Top'?y:z);
          const index=cols[i]+v*f.width;
          if(v<0||v>=f.height||f.rgba[4*index+3]<128)continue layers;
          indices.push(index);
        }
        expected++;
        assert(occupied.has([x,y,z].join()),'Missing occupied cell '+[x,y,z]);
        indices.forEach((index,i)=>hits[i].add(index));
      }
    }
  assert.equal(cells.length,expected);
  const sum=hits.reduce((n,set)=>n+set.size,0);
  const source=views.reduce((n,f)=>n+f.rgba.filter((a,i)=>i%4===3&&a>=128).length,0);
  assert.deepEqual([metrics.hit,metrics.missing,metrics.excess],[sum,source-sum,0]);
  assert.equal(metrics.iou,sum/source);
}

function pose(sheet){
  return sheet.frames.filter(f=>f.pose===sheet.frames[0].pose).map(f=>({
    ...f,...cropFrame({...sheet,scale:100},f)
  }));
}

// A single view must reproduce every sampled foreground pixel and hole.
// Align by the occupied bounds to allow for transparent margin removal.
function single(view,colors){
  const options={method:'inflate',views:[view],limit:128,palette:colors};
  const result=reconstruct(options);
  checkProject(view.name,result,options);
  let left=view.width,right=0,top=view.height,bottom=0;
  for(let i=0;i<view.width*view.height;i++)if(view.rgba[i*4+3]>=128){
    const x=i%view.width,y=Math.floor(i/view.width);
    left=Math.min(left,x);right=Math.max(right,x);
    top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const pitch=Math.max(1,(right-left+1)/options.limit,(bottom-top+1)/options.limit);
  const [width,,height]=result.size;
  assert.deepEqual([width,height],[Math.ceil((right-left+1)/pitch),Math.ceil((bottom-top+1)/pitch)]);
  const expected=new Set();
  for(let x=0;x<width;x++)for(let y=0;y<height;y++){
    const u=Math.min(right,left+Math.floor((x+.5)*pitch));
    const v=Math.min(bottom,top+Math.floor((y+.5)*pitch));
    const i=u+view.width*v;
    if(view.rgba[4*i+3]>=128)expected.add([x,height-y-1,colors?view.indices[i]+1:0].join());
  }
  assert.deepEqual(new Set(result.cells.map(([x,,z,s])=>[x,z,colors?s:0].join())),expected,view.name);
}

function kestrel(){
  const truth=makeTruth();
  const views=planes.map(({width,height,view},i)=>({
    name:view,width,height,angle:['S','W','Top'][i],pivotX:width/2,pivotY:i===2?height/2:height,
    rgba:rgba(renderView(truth,planes[i]),palette)
  }));
  const hull=compare('Kestrel',{views,limit:64});
  checkHull(views,hull);
  assert.equal(hull.cells.length,8321);
  assert.equal(hull.metrics.hit,1615);
  single(views[0]);
}

async function freedoom(path){
  const file=Object.assign(await openAsBlob(path),{name:basename(path)});
  const {entries}=await gameCatalog([file]);
  for(const id of ['SKEL','PISG','BKEY']){
    const sheet=await gameSheet(file,entries.find(e=>e.id===id).game);
    const views=pose(sheet),palette=sheet.origin.palette;
    if(id==='SKEL'){
      assert.equal(views.length,8);
      const hull=compare('SKELA',{views,limit:128,palette});
      checkHull(views,hull);
    }else assert.equal(views[0].source.rotation,0);
    single(views[0],palette);
  }
}

async function flare(root){
  const paths=['empyrean_campaign/animations/enemies/skeleton_mage_boss.txt','fantasycore/animations/avatar/male/dagger.txt'];
  const files=[];
  for(const txt of paths)for(const path of [txt,txt.replace('/animations/','/images/').replace('.txt','.png')]){
    files.push(Object.assign(await openAsBlob(join(root,path)),{name:basename(path),webkitRelativePath:'mods/'+path}));
  }
  const {entries}=await gameCatalog(files);
  const run=entries.filter(item=>item.game.entry.clip==='run');
  assert.equal(run.length,2);
  for(const {file,game} of run){
    const views=pose(await gameSheet(file,game));
    assert.equal(views.length,8);
    if(file.name==='dagger.png'){
      const faint=views.find(f=>f.angle==='NW');
      assert(!faint.rgba.some((a,i)=>i%4===3&&a>=128));
      assert.throws(()=>reconstruct({method:'hull',views,elevation:30}),/empty/i);
      compare('Dagger run 01',{views:views.filter(f=>f!==faint),elevation:30,limit:64});
      single(views.find(f=>f.angle==='W'));
    }else{
      const front=views.find(f=>f.angle==='S');
      compare('Mage run 01',{views:[front,...views.filter(f=>f!==front)],elevation:30,limit:64});
      single(front);
    }
  }
}

async function turnaround(path,right){
  const file=await openAsBlob(path),size=await pngHeader(file);
  const rgba=await flarePixels(file,size);
  assert(rgba,'Use a non-interlaced PNG supported by the Node decoder.');
  const sheet={...size,...detectSheet({...size,rgba}),scale:100};
  assert.equal(sheet.frames.length,5,'Expected five automatically detected views.');
  const frames=sheet.frames.map((f,i)=>({...cropFrame(sheet,f,true),name:'Frame '+(i+1),
    pivotX:Math.floor(f.width/2),pivotY:f.height}));
  const views=turntable(frames,right);
  for(const limit of [64,128])compare(basename(path)+(right?' right':' left'),{views,limit});
}

kestrel();
const args=process.argv.slice(2);
for(let i=0;i<args.length;i++){
  const source=args[i];
  if(source==='--left'||source==='--right')await turnaround(args[++i],source==='--right');
  else if(/\.wad$/i.test(source))await freedoom(source);
  else await flare(source);
}
