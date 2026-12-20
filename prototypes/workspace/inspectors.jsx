import React from 'react';
import {Layers,Pin,PinOff} from 'lucide-react';
import {AlignmentSection,SilhouettesSection,OccupancySection,IconButton} from './studio.jsx';
import {views} from './model.js';
import './inspectors.css';

export function Alignment({session}){
  const {doc,active,pinned,pin,openMask,update}=session;
  const index=pinned??active;
  const locked=pinned!==null;
  return <aside className="inspector">
    <AlignmentSection key={index} source={doc.refs[index]} active={index}
      update={changes=>update(changes,index)} show={()=>openMask(index)}
      heading={<>
        <h2><Layers/>{views[index].label} reference</h2>
        <IconButton icon={locked?PinOff:Pin} label={locked?'Unpin reference':'Pin reference'}
          active={locked} aria-pressed={locked} onClick={()=>pin(locked?null:active)}/>
      </>}/>
  </aside>;
}

export function Silhouettes({session}){
  const {doc,report,show,pinned,active}=session;
  return <aside className="inspector">
    <SilhouettesSection title="Mask agreement" report={report} source={doc.refs[pinned??active]}
      show={show} blocked={doc.blocked}/>
  </aside>;
}

export function Occupancy({session}){
  return <aside className="inspector">
    <OccupancySection title="Volume comparison" report={session.report}/>
  </aside>;
}
