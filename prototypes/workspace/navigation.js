import {cameraPlane} from './viewport.js';

export const cameraLabels={Front:'Front (−Y)',Back:'Back (+Y)',Side:'Right (+X)',Left:'Left (−X)',Top:'Top (+Z)',Bottom:'Bottom (−Z)',Orbit:'Orbit'};

// Store one point in grid coordinates, including the depth that a single
// orthographic pane can't show. Each pane projects it through its own axes.
const origin=()=>cameraPlane({view:'Front'}).center;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

function panTo({center,right,down},target){
  const offset=center.map((v,i)=>v-target[i]);
  return {panX:dot(right,offset),panY:dot(down,offset)};
}

function aim(camera,previous=origin()){
  const plane=cameraPlane(camera);
  const {panX,panY}=panTo(plane,previous);
  const dx=panX-(camera.panX||0),dy=panY-(camera.panY||0);
  return previous.map((v,i)=>v+dx*plane.right[i]+dy*plane.down[i]);
}

function synchronize(desk,id,scale,target){
  const camera=desk.cameras[id]||{};
  const pan=target?panTo(cameraPlane(camera),target):{panX:0,panY:0};
  const next={...camera,...pan,scale,target};
  // Hidden tabs have no renderer. They pick this up on their next mount.
  desk.cameras[id]=next;
  desk.renderers.get(id)?.syncCamera(next);
}

// At the same zoom a top view can fit much larger voxels than a front
// view. Use the tightest visible fit for the whole group. Recompute this
// from the live panels, never from saved window dimensions.
export function fitLinkedViews(desk){
  const visible=[];
  let unit=Infinity;
  for(const id of desk.linked){
    const renderer=desk.renderers.get(id);
    const fit=renderer?.fitUnit();
    if(!fit)continue;
    unit=Math.min(unit,fit);
    visible.push(renderer);
  }
  for(const renderer of visible)renderer.setLinkedUnit(visible.length>1?unit:undefined);
}

export function toggleNavigation(desk,id){
  const group=desk.linked||[];
  if(group.includes(id)){
    desk.linked=group.filter(peer=>peer!==id);
    delete desk.cameras[id].target;
    desk.renderers.get(id)?.setLinkedUnit(undefined);
  }else{
    desk.linked=[...group,id];
    const first=desk.cameras[group[0]]||desk.cameras[id];
    const target=first.target||aim(first);
    first.target=target;
    if(group.length)synchronize(desk,id,first.scale||1,target);
  }
  fitLinkedViews(desk);
  desk.publish();
  desk.queue();
}

export function navigate(desk,id,next,command){
  const previous=desk.cameras[id]||next;
  desk.cameras[id]=next;
  desk.queue();
  const group=desk.linked;
  if(!group?.includes(id))return;
  const turned=previous.yaw!==next.yaw||previous.pitch!==next.pitch||previous.roll!==next.roll;
  if(turned)fitLinkedViews(desk);

  if(command?.frame){
    // Different aspect ratios can need different margins. Use the fit
    // that keeps the whole model visible in every mounted pane.
    const scale=Math.min(...group.map(peer=>desk.renderers.get(peer)?.frameScale()??1));
    for(const peer of group)synchronize(desk,peer,scale,null);
    return;
  }

  const samePan=previous.panX===next.panX && previous.panY===next.panY;
  if(!command?.focus && (turned||samePan) && previous.scale===next.scale){
    // Orbit, locks and grid toggles are local. Keep orbit centered on the
    // shared point instead of moving the other views as this one turns.
    next.target=previous.target;
    if(next.target&&turned){
      synchronize(desk,id,next.scale,next.target);
    }
    return;
  }
  next.target=command?.focus?command.focus.map(n=>n+.5):aim(next,previous.target||origin());
  for(const peer of group)if(peer!==id)synchronize(desk,peer,next.scale,next.target);
}
