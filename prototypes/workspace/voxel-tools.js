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

export function voxelTools({inside,key,size}){
  function box(start,end,occupied,slice){
    const points=[];
    if(inside(start)&&inside(end))volume(start,end,p=>{
      if((!slice||p[slice.axis]===slice.index)&&occupied.has(key(p)))points.push(p);
    });
    return points;
  }

  function target(point,tool,{occupied,width,shape,mirror,slice},start=point,axis){
    if(!inside(point)||!inside(start))return [];
    const creating=['add','line','rectangle'].includes(tool);
    const cells=new Map();
    function eligible(p){
      return inside(p)&&(!slice||p[slice.axis]===slice.index);
    }
    function include(p){
      if(!eligible(p))return;
      const id=key(p);
      if(occupied.has(id)!==creating)cells.set(id,p);
    }
    function flood(seed){
      if(!eligible(seed))return;
      const colour=occupied.get(key(seed));
      if(!colour||cells.has(key(seed)))return;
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
  return {box,target};
}
