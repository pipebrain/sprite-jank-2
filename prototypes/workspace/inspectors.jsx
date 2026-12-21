import React from 'react';
import {Layers,Pin,PinOff} from 'lucide-react';
import {AlignmentSection,SilhouettesSection,OccupancySection,IconButton} from './studio.jsx';
import {views} from './model.js';
import './inspectors.css';

function NoReferences({children}){
  return <aside className="inspector"><p className="project-empty">{children}</p></aside>;
}

export function Alignment({session}){
  const {doc,active,pinned,pin,openMask,update}=session;
  if(!doc.refs.length)return <NoReferences>Import a PNG in References to adjust its position and mask.</NoReferences>;
  const index=pinned??active;
  const locked=pinned!==null;
  return <aside className="inspector">
    <AlignmentSection exampleImage={!!doc.example} key={index} source={doc.refs[index]} active={index}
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
  if(!doc.refs.some(r=>r.enabled))return <NoReferences>Enable a reference image to compare its silhouette with the model.</NoReferences>;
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
