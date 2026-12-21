// Keep the projection and depth convention used by traceRays.
const epsilon=1e-8;
const at=(a,x,y,z)=>a[0]*x+a[1]*y+a[2]*z+a[3];

function nearestSlot(colours,r,g,b){
  let best=Infinity,slot=1;
  for(let i=1;i<colours.length;i++){
    const rgb=colours[i];
    const error=((rgb>>16)-r)**2+((rgb>>8&255)-g)**2+((rgb&255)-b)**2;
    if(error<best){best=error;slot=i;}
  }
  return slot;
}

function sample(cameras,colours,x,y,z,gx,gy,gz){
  let best=-Infinity,slot=0;
  let r=0,g=0,b=0,weight=0,first=-1,mixed=false;
  for(const c of cameras){
    const u=Math.floor(at(c.u,x,y,z)+epsilon),v=Math.floor(at(c.v,x,y,z)+epsilon);
    if(u<0||u>=c.width||v<0||v>=c.height)continue;
    const p=u+v*c.width;
    if(!c.mask[p]||Math.abs(c.nearest[p]-at(c.d,x,y,z))>epsilon)continue;
    // Normal length cancels in both the ranking and the weighted mean.
    // The first visible view wins ties, including a zero gradient.
    const dot=gx*c.d[0]+gy*c.d[1]+gz*c.d[2];
    if(dot>best+epsilon){best=dot;slot=c.slots[p];}
    if(!colours||dot<=epsilon)continue;
    const i=4*p,red=c.rgba[i],green=c.rgba[i+1],blue=c.rgba[i+2];
    const rgb=(red<<16)|(green<<8)|blue;
    if(first===-1)first=rgb;
    else if(rgb!==first)mixed=true;
    r+=red*dot;g+=green*dot;b+=blue*dot;weight+=dot;
  }
  // A single colour retains the winning index even for duplicate PLAYPAL entries.
  return mixed?nearestSlot(colours,r/weight,g/weight,b/weight):slot;
}

function firstSwatch(cameras){
  for(const c of cameras)for(let p=0;p<c.mask.length;p++)if(c.mask[p])return c.slots[p];
  return 1;
}

// Spread observed swatches through solid neighbours in breadth-first order.
// A cavity wall never borrows a hidden sample by looking through another wall.
function fillHidden(slots,grid,nx,plane,count,cameras){
  const queue=new Uint32Array(count);
  let head=0,tail=0;
  for(let i=0;i<slots.length;i++)if(slots[i])queue[tail++]=i;
  function visit(i,slot){
    if(!slots[i]&&grid[i]){
      slots[i]=slot;
      queue[tail++]=i;
    }
  }
  while(head<tail&&tail<count){
    const i=queue[head++],slot=slots[i],x=i%nx,offset=i%plane;
    if(x>0)visit(i-1,slot);
    if(x<nx-1)visit(i+1,slot);
    if(offset>=nx)visit(i-nx,slot);
    if(offset<plane-nx)visit(i+nx,slot);
    if(i>=plane)visit(i-plane,slot);
    if(i<grid.length-plane)visit(i+plane,slot);
  }
  if(tail===count)return;
  // Entirely unobserved components can arise from authored sections.
  const fallback=tail?slots[queue[0]]:firstSwatch(cameras);
  for(let i=0;i<slots.length;i++)if(grid[i]&&!slots[i])slots[i]=fallback;
}

export function projectColours({size,field,grid,cameras,palette,blend=false}){
  const [nx,ny,nz]=size,plane=nx*ny;
  const colours=blend?Uint32Array.from(palette,hex=>parseInt(hex.slice(1,7),16)):null;
  const slots=new Uint16Array(grid.length);
  let surface=0,unseen=0,count=0;
  for(let z=0,i=0;z<nz;z++)for(let y=0;y<ny;y++)for(let x=0;x<nx;x++,i++){
    if(!grid[i])continue;
    count++;
    const xm=x>0?grid[i-1]:0,xp=x<nx-1?grid[i+1]:0;
    const ym=y>0?grid[i-nx]:0,yp=y<ny-1?grid[i+nx]:0;
    const zm=z>0?grid[i-plane]:0,zp=z<nz-1?grid[i+plane]:0;
    if(xm&&xp&&ym&&yp&&zm&&zp)continue;
    surface++;
    // The field increases outwards. Treat the first missing sample beyond
    // the model boundary as half a voxel outside the cut face.
    let gx=(x<nx-1?field[i+1]:.5)-(x>0?field[i-1]:.5);
    let gy=(y<ny-1?field[i+nx]:.5)-(y>0?field[i-nx]:.5);
    let gz=(z<nz-1?field[i+plane]:.5)-(z>0?field[i-plane]:.5);
    if(!(gx||gy||gz)||!Number.isFinite(gx+gy+gz)){
      gx=xm-xp;gy=ym-yp;gz=zm-zp;
    }
    slots[i]=sample(cameras,colours,x+.5,y+.5,z+.5,gx,gy,gz);
    if(!slots[i])unseen++;
  }
  if(surface-unseen<count)fillHidden(slots,grid,nx,plane,count,cameras);
  return {slots,unseen,surface};
}
