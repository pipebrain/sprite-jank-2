import {voxelTools} from './voxel-tools.js';

// Selection bounds include both endpoints. They may contain empty margins
// even when the selected set itself is sparse or empty.
function boundsOf(points){
  if(!points.length)return null;
  const lo=points[0].slice(0,3),hi=lo.slice();
  for(const p of points)for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],p[i]);
    hi[i]=Math.max(hi[i],p[i]);
  }
  return {lo,hi};
}

const dimensions=({lo,hi})=>hi.map((v,i)=>v-lo[i]+1);
const vector=p=>Array.isArray(p)&&p.length===3&&[0,1,2].every(i=>Number.isSafeInteger(p[i]));
const blocked=(message,bounds,points)=>Object.assign(Error(message),{bounds,points});

function checkAxis(axis){
  if(![0,1,2].includes(axis))throw Error('Choose the X, Y or Z axis.');
}

function checkFace({axis,sign,amount}){
  checkAxis(axis);
  if(sign!==1&&sign!==-1)throw Error('Choose a positive or negative face.');
  if(!Number.isSafeInteger(amount))throw Error('Use a whole number of voxels.');
}

export function transformGeometry({inside,key,size}){
  const {box,rotate}=voxelTools({inside,key,size});

  function checkBounds(bounds,slice){
    if(!bounds)throw Error('Select a region first.');
    const {lo,hi}=bounds;
    if(!vector(lo)||!vector(hi))throw Error('Use whole grid coordinates.');
    if(lo.some((v,i)=>v>hi[i]))throw Error('Each dimension must be at least one voxel.');
    if(!inside(lo)||!inside(hi))throw blocked('The region would extend outside the grid.',bounds);
    if(slice&&(lo[slice.axis]!==slice.index||hi[slice.axis]!==slice.index))
      throw blocked('Keep the region on the active slice or turn the slice off.',bounds);
    return bounds;
  }

  function boxPoints(bounds,occupied,slice){
    if(!bounds)return [];
    const {lo,hi}=checkBounds(bounds);
    return box(lo,hi,occupied,slice);
  }

  function combineSelection(previous,points,combine='replace'){
    const result=new Map();
    function add(p){
      if(!inside(p))throw Error('Cannot select voxels outside the grid.');
      result.set(key(p),p.length===3?p:p.slice(0,3));
    }
    if(combine!=='replace')previous.forEach(add);
    if(combine==='add'||combine==='replace')points.forEach(add);
    else if(combine==='subtract'){
      for(const p of points)if(inside(p))result.delete(key(p));
    }else if(combine==='intersect'){
      const keep=new Set(points.filter(inside).map(key));
      for(const id of result.keys())if(!keep.has(id))result.delete(id);
    }else throw Error('Choose Replace, Add, Subtract or Intersect.');
    return [...result.values()];
  }

  function resized(bounds,dims,anchor='min'){
    if(!vector(dims)||dims.some(n=>n<1))throw Error('Use positive whole dimensions.');
    if(!['min','centre','max'].includes(anchor))throw Error('Choose a minimum, centre or maximum anchor.');
    const old=dimensions(bounds);
    const lo=bounds.lo.map((v,i)=>{
      if(anchor==='min')return v;
      if(anchor==='max')return v+old[i]-dims[i];
      // Keep the lower central voxel fixed across odd/even transitions,
      // including a sequence of one-cell increments.
      return v+Math.floor((old[i]-1)/2)-Math.floor((dims[i]-1)/2);
    });
    return {lo,hi:lo.map((v,i)=>v+dims[i]-1)};
  }

  function turn({axis,angle},settings){
    checkAxis(axis);
    const {slice,pivot,cursor,selectedPoints}=settings;
    if(slice&&axis!==slice.axis)throw Error('Rotate around the active slice axis or turn the slice off.');
    if(!Number.isSafeInteger(angle)||angle%90)throw Error('Use a multiple of 90 degrees.');
    if(pivot==='cursor'&&(!vector(cursor)||!inside(cursor)))throw Error('Place the 3D cursor inside the grid.');
    const steps=((angle/90)%4+4)%4;
    if(!steps)return {changes:[],moved:selectedPoints};
    // Cyclic axis order gives a right-handed world turn, independent of
    // camera angle. Share the snapped centre rules with Edit → Rotate.
    const plane={u:(axis+1)%3,v:(axis+2)%3,clockwise:1};
    return rotate(plane,['','cw','180','ccw'][steps],settings);
  }

  function adjustBounds(bounds,spec){
    const {kind,axis,sign,amount,anchor}=spec;
    if(kind==='bounds')return checkBounds({lo:spec.lo,hi:spec.hi});
    if(kind==='scale'&&spec.target==='selection')
      throw Error('Scale changes voxels only. Use Cube Select to resize the selection.');
    checkBounds(bounds);
    const lo=bounds.lo.slice(),hi=bounds.hi.slice();
    if(kind==='move'){
      if(!vector(spec.delta))throw Error('Move by whole numbers of voxels.');
      for(let i=0;i<3;i++){
        lo[i]+=spec.delta[i];
        hi[i]+=spec.delta[i];
      }
    }else if(kind==='face'||kind==='extrude'){
      checkFace(spec);
      if(sign>0)hi[axis]+=amount;
      else lo[axis]-=amount;
    }else if(kind==='resize'||kind==='scale'){
      let dims=spec.dims;
      if(kind==='scale'&&spec.factors!==undefined){
        if(dims!==undefined)throw Error('Choose scale dimensions or factors.');
        if(!vector(spec.factors)||spec.factors.some(n=>n<1))throw Error('Use positive whole scale factors.');
        dims=dimensions(bounds).map((n,i)=>n*spec.factors[i]);
      }
      return checkBounds(resized(bounds,dims,anchor));
    }else if(kind==='rotate'){
      // Opposite corners determine every axis-aligned quarter turn.
      // The temporary map lets a box turn without touching the model.
      const corners=[lo,hi];
      const {moved}=turn(spec,{selectedPoints:corners,occupied:new Map(corners.map(p=>[key(p),1])),
        slice:spec.slice,pivot:spec.pivot??'selection',cursor:spec.cursor});
      return boundsOf(moved);
    }else throw Error('Unknown selection adjustment.');
    return checkBounds({lo,hi});
  }

  function extrude(spec,points,bounds,occupied,slice){
    const {axis,sign,amount}=spec;
    checkFace(spec);
    if(slice&&axis===slice.axis&&amount)throw Error('Turn the active slice off to extrude in depth.');
    const next=amount>0?checkBounds(adjustBounds(bounds,spec),slice):null;
    if(-amount>dimensions(bounds)[axis])throw Error('Cannot push farther than the selection depth.');

    // Only the outermost selected cell along each ray supplies material.
    // Inward pushes affect selected cells inside that depth interval only.
    const columns=new Map();
    const column=p=>p[(axis+1)%3]+size[(axis+1)%3]*p[(axis+2)%3];
    for(const p of points){
      const id=column(p),outer=columns.get(id);
      if(!outer||sign*(p[axis]-outer[axis])>0)columns.set(id,p);
    }
    const changes=[],moved=[],collisions=[];
    if(amount<0){
      for(const p of points){
        const depth=sign*(columns.get(column(p))[axis]-p[axis]);
        if(depth < -amount)changes.push([...p,0]);
        else moved.push(p);
      }
    }else{
      for(const p of points)moved.push(p);
      for(const p of columns.values())for(let i=1;i<=amount;i++){
        const q=p.slice();
        q[axis]+=sign*i;
        if(occupied.has(key(q)))collisions.push(q);
        moved.push(q);
        changes.push([...q,occupied.get(key(p))]);
      }
    }
    if(collisions.length)throw blocked('Extrude would overwrite an unselected voxel.',next,collisions);
    return {changes,moved,bounds:next??boundsOf(moved)};
  }

  function planTransform(spec,{selectedPoints=[],occupied,slice,cursor,pivot,bounds}){
    const {kind}=spec;
    const target=spec.target??(['bounds','resize','face'].includes(kind)?'selection':'voxels');
    const pointsBounds=boundsOf(selectedPoints);
    if(target==='selection'){
      const next=adjustBounds(bounds??pointsBounds,{...spec,slice,cursor,pivot:pivot??'selection'});
      checkBounds(next,slice);
      return {changes:[],moved:boxPoints(next,occupied,slice),bounds:next};
    }
    if(target!=='voxels')throw Error('Choose Selection or Voxels.');
    const wholeSlice=!pointsBounds&&slice&&kind==='rotate';
    if(!pointsBounds&&!wholeSlice)throw Error('Select voxels first.');
    if(pointsBounds)checkBounds(pointsBounds,slice);
    const sources=new Set();
    for(const p of selectedPoints){
      if(!vector(p)||!occupied.has(key(p)))throw Error('Select occupied cells on the grid.');
      sources.add(key(p));
    }
    if(sources.size!==selectedPoints.length)throw Error('The selection contains duplicate voxels.');
    if(kind==='rotate'){
      const {changes,moved}=turn(spec,{selectedPoints,occupied,slice,cursor,pivot:pivot??(wholeSlice?'slice':'selection')});
      if(!wholeSlice)return {changes,moved,bounds:boundsOf(moved)};
      const lo=[0,0,0],hi=size.map(n=>n-1);
      lo[slice.axis]=hi[slice.axis]=slice.index;
      return {changes,moved,bounds:{lo,hi}};
    }
    if(kind==='extrude'||kind==='face')return extrude(spec,selectedPoints,pointsBounds,occupied,slice);
    if(kind!=='move'&&kind!=='scale')throw Error('Choose Move, Rotate, Extrude or Scale for voxels.');
    const next=checkBounds(adjustBounds(pointsBounds,spec),slice);
    // A destination centre d + 0.5 samples floor((d + 0.5) * old / new).
    // Invert that rule once per axis to visit only selected source cells.
    // Adjacent edges can coincide when shrinking, skipping that source.
    const dims=dimensions(next);
    const [xs,ys,zs]=dimensions(pointsBounds).map((n,i)=>
      Array.from({length:n+1},(_,v)=>next.lo[i]+Math.ceil(v*dims[i]/n-0.5)));
    const changes=[],moved=[],collisions=[];
    // Remove destinations from the vacated set so overlaps only write once.
    for(const p of selectedPoints){
      const slot=occupied.get(key(p));
      const [u,v,w]=p.map((n,i)=>n-pointsBounds.lo[i]);
      for(let z=zs[w];z<zs[w+1];z++)for(let y=ys[v];y<ys[v+1];y++)for(let x=xs[u];x<xs[u+1];x++){
        const q=[x,y,z],id=key(q);
        if(!sources.delete(id)&&occupied.has(id))collisions.push(q);
        if(occupied.get(id)!==slot)changes.push([...q,slot]);
        moved.push(q);
      }
    }
    if(!moved.length)throw blocked('This size would remove all selected voxels. Choose a larger size.',next);
    if(collisions.length)throw blocked('Transform would overwrite an unselected voxel.',next,collisions);
    for(const p of selectedPoints)if(sources.has(key(p)))changes.push([...p,0]);
    return {changes,moved,bounds:next};
  }

  return {boundsOf,boxPoints,combineSelection,adjustBounds,planTransform};
}
