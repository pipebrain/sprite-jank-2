// Integer rest-space operations, shared by previews, pointer gestures and commands.
export function line(start,end){
  const delta=end.map((v,i)=>v-start[i]);
  const steps=Math.max(...delta.map(Math.abs));
  if(!steps)return [start];
  return Array.from({length:steps+1},(_,i)=>
    start.map((v,axis)=>Math.round(v+delta[axis]*i/steps)));
}

function volume(a,b,visit){
  const lo=a.map((v,i)=>Math.min(v,b[i])),hi=a.map((v,i)=>Math.max(v,b[i]));
  for(let z=lo[2];z<=hi[2];z++)for(let y=lo[1];y<=hi[1];y++)for(let x=lo[0];x<=hi[0];x++)visit([x,y,z]);
}

// Choose the narrowest dimension when both endpoints came from commands
// rather than a picked face. Never silently create a solid cuboid.
function rectangle(start,end,axis,visit){
  const spans=start.map((v,i)=>Math.abs(v-end[i]));
  const normal=axis??spans.indexOf(Math.min(...spans));
  const corner=end.slice();
  corner[normal]=start[normal];
  volume(start,corner,visit);
}

const defaults={line:'add',rectangle:'add',fill:'paint',matching:'erase'};

export function voxelTools({inside,key,size}){
  function box(start,end,occupied,slice){
    const points=[];
    if(inside(start)&&inside(end))volume(start,end,p=>{
      if((!slice||p[slice.axis]===slice.index)&&occupied.has(key(p)))points.push(p);
    });
    return points;
  }

  function target(point,tool,settings,start=point,axis){
    if(!inside(point)||!inside(start))return [];
    const {occupied,width=1,shape,mirror=[],slice,selectionKeys,slot,operation=defaults[tool]??tool}=settings;
    const creating=operation==='add';
    const cells=new Map();
    function eligible(p){
      return inside(p)&&(!slice||p[slice.axis]===slice.index)&&
        (creating||!selectionKeys||selectionKeys.has(key(p)));
    }
    function include(p){
      if(!eligible(p))return;
      const id=key(p);
      if(occupied.has(id)===creating)return;
      if(operation==='paint'&&occupied.get(id)===slot)return;
      cells.set(id,p);
    }
    // Erasing by colour always samples the clicked cell. A mirror cannot
    // substitute a different colour or turn an empty click into an erase.
    let sampled;
    if(tool==='matching'||(tool==='fill'&&operation==='erase')){
      if(!eligible(point))return [];
      sampled=occupied.get(key(point));
      if(!sampled)return [];
    }
    if(tool==='matching'){
      // Every matching cell in scope already includes any mirrored copies.
      // Decode only the matching sparse keys, using the active grid strides.
      const matches=[],[sx,sy]=size;
      for(const id of selectionKeys??occupied.keys()){
        if(occupied.get(id)!==sampled)continue;
        const row=Math.floor(id/sx);
        const p=[id%sx,row%sy,Math.floor(row/sy)];
        if(!slice||p[slice.axis]===slice.index)matches.push(p);
      }
      return matches;
    }
    function flood(seed){
      if(!eligible(seed))return;
      const colour=occupied.get(key(seed));
      if(!colour||cells.has(key(seed)))return;
      if(operation==='erase'?colour!==sampled:colour===slot)return;
      const pending=[seed];
      cells.set(key(seed),seed);
      for(const p of pending){
        for(let d=0;d<3;d++)for(const step of [-1,1]){
          const q=p.slice();q[d]+=step;
          const id=key(q);
          if(!eligible(q)||cells.has(id)||occupied.get(id)!==colour)continue;
          cells.set(id,q);
          pending.push(q);
        }
      }
    }
    // Reflect the entire stroke, including both endpoints. Mirroring the
    // slice normal cannot affect the active plane, so ignore it.
    const copies=[[start,point]];
    mirror.forEach((enabled,d)=>{
      if(!enabled||slice?.axis===d)return;
      const reflect=p=>p.map((v,i)=>i===d?size[i]-1-v:v);
      for(const [a,b] of copies.slice())copies.push([reflect(a),reflect(b)]);
    });
    for(const [a,b] of copies){
      if(tool==='fill')flood(b);
      else if(tool==='line')line(a,b).forEach(include);
      else if(tool==='rectangle')rectangle(a,b,slice?.axis??axis,include);
      else {
        const radius=(width-1)/2;
        volume(b.map(v=>v-radius),b.map(v=>v+radius),p=>{
          if(shape==='sphere'&&p.reduce((sum,v,i)=>sum+(v-b[i])**2,0)>radius**2)return;
          include(p);
        });
      }
    }
    return [...cells.values()];
  }
  // Read both halves from the same snapshot. A box selection carries its
  // holes with it, while a slice uses the full width or height of the grid.
  function flip(axis,{occupied,selectedPoints,slice}){
    const changes=[],moved=[];
    const selection=selectedPoints.length>0;
    if(![0,1,2].includes(axis)||axis===slice?.axis||(!selection&&!slice))return {changes,moved};
    let sum=size[axis]-1;
    if(selection){
      let min=Infinity,max=-Infinity;
      for(const p of selectedPoints){
        min=Math.min(min,p[axis]);
        max=Math.max(max,p[axis]);
      }
      sum=min+max;
    }
    // A selection may have acquired unselected neighbours during editing.
    // Never move or overwrite them when a reflected cell would collide.
    const selected=selection&&new Set(selectedPoints.map(key));
    function swap(p){
      const q=p.slice();
      q[axis]=sum-p[axis];
      const a=occupied.get(key(p))??0,b=occupied.get(key(q))??0;
      if(selection){
        if(b&&!selected.has(key(q)))throw Error('Flip would overwrite an unselected voxel. Select the whole area first.');
        moved.push(q);
        if(b&&p[axis]>q[axis])return;
      }
      if(a!==b)changes.push([...p,b],[...q,a]);
    }
    if(selection)selectedPoints.forEach(swap);
    else if(sum>0){
      const lo=[0,0,0],hi=size.map(n=>n-1);
      lo[slice.axis]=hi[slice.axis]=slice.index;
      hi[axis]=Math.floor((sum-1)/2);
      volume(lo,hi,swap);
    }
    return {changes,moved};
  }
  // Turn in the viewport's plane, leaving depth alone even for a 3D box.
  function rotate({u,v,clockwise},turn,{occupied,selectedPoints,slice,pivot,cursor}){
    const selection=selectedPoints.length>0;
    const lo=[0,0,0],hi=size.map(n=>n-1);
    if(slice)lo[slice.axis]=hi[slice.axis]=slice.index;
    if(!selection&&!slice)throw Error('Select voxels or enable a slice first.');
    const points=selection?selectedPoints:box(lo,hi,occupied,slice);
    if(pivot==='selection'){
      if(!selection)throw Error('Select voxels to use Selection Centre.');
      for(const axis of [u,v]){
        lo[axis]=hi[axis]=points[0][axis];
        for(const p of points){
          lo[axis]=Math.min(lo[axis],p[axis]);
          hi[axis]=Math.max(hi[axis],p[axis]);
        }
      }
    }else if(pivot==='cursor'){
      lo[u]=hi[u]=cursor[u];
      lo[v]=hi[v]=cursor[v];
    }else if(pivot!=='slice'||!slice)throw Error('Enable a slice to use Slice Centre.');

    // Keep twice the centre so even spans never need per-voxel rounding.
    let cu=lo[u]+hi[u],cv=lo[v]+hi[v];
    const k=turn==='cw'?clockwise:-clockwise;
    let snap=0;
    if(turn!=='180'&&cu%2!==cv%2){
      if(pivot==='selection'){
        // Round the change of each lower bound toward zero. Swapping the
        // spans on the next turn reverses this half-cell offset exactly.
        snap=((hi[v]-lo[v])-(hi[u]-lo[u]))%2;
      }else{
        // A fixed slice does not swap bounds. Use one fixed cell centre
        // for both directions when its dimensions have different parity.
        cu-=cu%2;cv-=cv%2;
      }
    }
    const moving=new Set(points.map(key));
    const patch=new Map(),moved=[];
    for(const p of points)patch.set(key(p),[...p,0]);
    for(const p of points){
      const q=p.slice();
      if(turn==='180'){
        q[u]=cu-p[u];
        q[v]=cv-p[v];
      }else{
        q[u]=(cu+k*cv+snap)/2-k*p[v];
        q[v]=(cv-k*cu-snap)/2+k*p[u];
      }
      if(!inside(q))throw Object.assign(Error('Rotation would move voxels outside the grid. Choose a different pivot or selection.'),{points:[q]});
      const dest=key(q);
      if(occupied.has(dest)&&!moving.has(dest))throw Object.assign(Error('Rotation would overwrite an unselected voxel. Select the whole area first.'),{points:[q]});
      patch.set(dest,[...q,occupied.get(key(p))]);
      if(selection)moved.push(q);
    }
    const changes=[...patch.values()].filter(c=>(occupied.get(key(c))??0)!==c[3]);
    return {changes,moved};
  }
  return {box,target,flip,rotate};
}
