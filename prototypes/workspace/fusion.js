import {prepareViews,colourTable,slotsFor,camera,traceRays,compare} from './reconstruct.js';
import {createFields,signedDistance} from './fusion-fields.js';
import {projectColours} from './fusion-colour.js';
import {fusionOptions,LOCK_SOLID,SOLID} from './fusion-options.js';

// Use one fixed lattice for every slider position and for all artist edits.
// Extend the hull to include the inflation prism and three cells for relief.
// Retain the exact lattice phase of the 1C hull, even at fractional scales.
function lattice({rasters,index,box,scale,depth,limit}){
  const main=rasters[index];
  if(rasters.length===1){
    const basis=[main.u,main.d.map(n=>-n),main.v.map(n=>-n)];
    const inner=[main.width,depth,main.height];
    const size=inner.map(n=>Math.min(limit,n+6));
    const [x,y,z]=size.map((n,i)=>Math.floor((n-inner[i])/2));
    const origin=main.u.map((u,i)=>u*(main.x-x)+main.d[i]*(depth/2+y)+main.v[i]*(main.y+main.height+z));
    return {size,origin,basis};
  }
  if(box.error)throw Error(box.error);
  const basis=[[1,0,0],[0,1,0],[0,0,1]];
  const origin=box.origin.map(n=>n*scale);
  const inner=box.extent.map(n=>Math.max(1,Math.ceil(n*scale-1e-8)));
  // A pivot can lie far from the subject (for example a weapon held at
  // arm's length). The other views locate it along the primary depth axis.
  // Keep its projected X/Y and move only the centre plane of inflation.
  const midplane=main.d.reduce((sum,n,i)=>sum+n*(origin[i]+box.extent[i]*scale/2),0);
  const start=[],size=[];
  let clipped=false;
  for(let i=0;i<3;i++){
    const centre=main.u[i]*(main.x+main.width/2)+main.v[i]*(main.y+main.height/2)+main.d[i]*midplane;
    const half=(Math.abs(main.u[i])*main.width+Math.abs(main.v[i])*main.height+Math.abs(main.d[i])*depth)/2;
    // Count cell centres, not fractional slivers at a grid boundary.
    const low=Math.max(0,Math.round(origin[i]-centre+half));
    const high=Math.max(0,Math.round(centre+half-origin[i]-inner[i]));
    const extra=Math.min(limit-inner[i],low+high+6);
    let before=Math.max(0,Math.min(extra,Math.floor((extra+low-high)/2)));
    if(low+high>extra){
      // Rounding a scaled source width or height up can put its last row
      // just outside the hull. For a cardinal image axis every hull cell
      // must be inside this interval. Trade the opposite empty row for it.
      const axis=Math.abs(main.u[i])===1?main.u:Math.abs(main.v[i])===1?main.v:null;
      if(axis){
        const [offset,length]=axis===main.u?[main.x,main.width]:[main.y,main.height];
        const first=axis[i]>0?Math.ceil(offset-origin[i]-.5-1e-8):
          Math.floor(-origin[i]-.5-offset+1e-8)-length+1;
        before=Math.max(-first,Math.min(before,limit-length-first));
      }else clipped=true;
    }
    origin[i]-=before;
    start.push(before);
    size.push(inner[i]+extra);
  }
  return {size,basis,origin,inner,start,clipped,midplane};
}

// A partial section only changes cells that have been drawn. Its unmarked
// neighbours provide context for the distance transform. Pins take precedence
// over the blend, including when the slice strength is zero.
export function applySections(source,size,stack,strength){
  if(!stack)return source;
  if(stack.size.some((n,i)=>n!==size[i]))throw Error('The slices do not fit this registration. Restore the original grid or clear the slices.');
  const [w,h]=size,n=w*h,field=source.slice();
  for(const {z,mask} of stack.layers){
    const base=z*n;
    let distances;
    if(strength>0&&strength<1){
      const section=Uint8Array.from(mask,(v,i)=>v?v&1:Number(source[base+i]<=0));
      distances=signedDistance(section,w,h);
    }
    for(let j=0;j<n;j++){
      const v=mask[j],i=base+j;
      if(!v)continue;
      const solid=v===SOLID||v===LOCK_SOLID;
      if(v>=LOCK_SOLID||strength===1){
        field[i]=solid?Math.min(-.5,source[i]):Math.max(.5,source[i]);
      }else if(strength>0){
        field[i]=source[i]*(1-strength)+distances[j]*strength;
      }
    }
  }
  return field;
}

export function createFusion(options){
  const startTime=performance.now();
  const prepared=prepareViews(options);
  const {rasters,index,scale,palette,depth}=prepared;
  const {size,origin,basis,inner,start,clipped,midplane=0}=lattice(prepared);
  const cameras=rasters.map(v=>camera(v,origin,basis));
  cameras[index].d[3]-=midplane;
  const colours=colourTable(rasters,palette);
  for(const c of cameras)c.slots=slotsFor(c,colours.palette,!!palette);
  const fields=createFields({cameras,size,primary:index,depth});
  const [nx,ny,nz]=size;
  const grid=new Uint8Array(nx*ny*nz);
  const preparation=performance.now()-startTime;
  return settings=>{
    const {mix,softness,relief,strength,stack,blend}=fusionOptions(settings);
    const single=cameras.length===1;
    const t0=performance.now();
    let field=fields({mix:single?1:mix,softness,relief});
    if(inner&&mix===0&&relief===0){
      // A raster rounded up by one pixel can extend past the original hull
      // box. Mask the padding to preserve the 1C boundary on that lattice.
      const [x0,y0,z0]=start,[x1,y1,z1]=inner.map((n,i)=>n+start[i]);
      for(let z=0,i=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++,i++){
        if(x<x0||x>=x1||y<y0||y>=y1||z<z0||z>=z1)field[i]=Math.max(.5,field[i]);
      }
    }
    field=applySections(field,size,stack,strength);
    for(let i=0;i<grid.length;i++)grid[i]=field[i]<=0?1:0;
    const t1=performance.now();
    const count=traceRays(grid,size,cameras);
    const t2=performance.now();
    const {slots,surface,unseen}=count?projectColours({size,field,grid,cameras,palette:colours.palette,blend}):{surface:0,unseen:0};
    const cells=new Uint8Array(count*4);
    let j=0;
    for(let x=0;x<nx;x++)for(let y=0;y<ny;y++)for(let z=0;z<nz;z++){
      const i=x+nx*(y+ny*z);
      if(!grid[i])continue;
      if(!slots[i]||slots[i]>=colours.palette.length)throw Error('A fused cell has no valid colour.');
      cells[j++]=x;cells[j++]=y;cells[j++]=z;cells[j++]=slots[i]-1;
    }
    const metrics=compare(cameras);
    return {method:'fusion',size,origin:origin.map(n=>n/scale),basis,scale,count,cells,
      palette:colours.palette,names:colours.names,sourceColours:colours.count,metrics,
      single,clipped,surface,unseen,timings:{preparation,fields:t1-t0,visibility:t2-t1,colourAndPack:performance.now()-t2}};
  };
}
