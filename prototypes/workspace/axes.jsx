import React from 'react';
import {cameraPlane} from './viewport.js';
import './axes.css';

const colors=['#ff8185','#8cdb95','#79baff'];

export function AxisGuide({camera={}}){
  const {right,down,s,c,t,u}=cameraPlane(camera);
  const facing=[s*u,-c*u,t];
  const axes=colors.map((color,i)=>{
    const x=right[i],y=down[i],length=Math.hypot(x,y);
    return {name:'XYZ'[i],color,x:x/(length||1),y:y/(length||1),length,depth:facing[i]};
  });

  // A head-on axis has no useful screen direction. Name the pole facing
  // the viewer in the hub, including its sign (Front sees −Y, Top sees +Z).
  const pole=axes.find(a=>a.length<.18);
  const arms=axes.filter(a=>a!==pole).sort((a,b)=>b.length-a.length);
  for(const a of arms){
    a.r=Math.max(12,31*a.length);
    const other=arms.find(b=>b!==a&&b.r&&(
      Math.hypot(a.x*a.r-b.x*b.r,a.y*a.r-b.y*b.r)<17 ||
      Math.hypot(a.x*a.r+b.x*b.r,a.y*a.r+b.y*b.r)<13
    ));
    // Two axes can project onto the same line. Separate their tips without
    // changing either direction.
    if(other){other.r=31;a.r=12;}
  }
  const signed=pole&&(pole.depth>0?'+':'−')+pole.name;
  return <div className="axis-guide-layer">
    <svg className="axis-guide" viewBox="-41 -41 82 82" role="img"
      aria-label={'XYZ orientation'+(pole?', '+signed+' toward viewer':'')}>
      {arms.map(({name,color,x,y,r})=><g key={name} stroke={color} strokeWidth="1.6">
        <line x2={-r*x} y2={-r*y} opacity=".45"/>
        <line x2={r*x} y2={r*y}/>
      </g>)}
      {arms.map(({name,color,x,y,r})=><g key={name}>
        <circle cx={-r*x} cy={-r*y} r="4" fill="#17202a" stroke={color} strokeWidth="1.3"/>
        <circle cx={r*x} cy={r*y} r="8.3" fill={color}/>
        <text x={r*x} y={r*y} dy=".35em" fill="#10161d">{name}</text>
      </g>)}
      {pole?<g>
        <circle r="10.5" fill="#17202a" stroke={pole.color} strokeWidth="1.4"/>
        <text dy=".35em" fill={pole.color}>{signed}</text>
      </g>:<circle r="2.6" fill="#e1e8ef" stroke="#17202a"/>}
    </svg>
  </div>;
}
