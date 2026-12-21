import React from 'react';
import {Importer} from './studio.jsx';
import {views} from './model.js';
import {maxGridAxis,validateReferenceFilename,validateSize} from './project-file.js';
import {growForReference,newReferenceSize,referenceSize} from './reference-grid.js';
import {starter} from './projects.jsx';

function GridOptions({session,index,image,back}){
  const {doc,importReference,newFromReference,show}=session;
  const view=views[index];
  const grown=referenceSize(doc.size,index,image);
  const fresh=newReferenceSize(index,image);
  let reason='';
  if(doc.example)reason='Kestrel reconstruction needs its original grid.';
  else try{validateSize(grown);}catch(error){reason=error.message;}

  function create(){
    // The image was quantized against the open project's palette.
    const empty={...starter('empty',fresh),palette:doc.palette,names:doc.names};
    const next=growForReference(empty,index,image);
    show(null);
    newFromReference(next,index);
  }
  return <>
    <div className="project-form reference-options">
      <div><strong>{image.filename}</strong>
        <p>{image.width} × {image.height} px exceeds the {view.width} × {view.height} {view.label} plane.
          {' '}Keep one voxel per pixel with a larger grid.</p></div>
      {reason?<p>{reason}</p>:<div>
        <button className="primary" onClick={()=>importReference(index,image,growForReference(doc,index,image))}>
          Grow grid and import
        </button>
        <p>{doc.size.join(' × ')} → {grown.join(' × ')} (X, Y, Z). Existing voxels stay in place.
          {doc.refs[index]?.enabled&&' This replaces the current '+view.label+' guide.'}</p>
      </div>}
      <div>
        <button className={reason?'primary':'secondary'} onClick={create}>New project from PNG</button>
        <p>Start with an empty {fresh.join(' × ')} grid and the image as a {view.label} guide.</p>
      </div>
    </div>
    <footer><button onClick={back}>Choose another PNG</button><button onClick={()=>show(null)}>Cancel</button></footer>
  </>;
}

export function ReferenceImport({session}){
  return <Importer initial={session.active} dismiss={()=>session.show(null)} apply={session.importReference}
    maxAxis={maxGridAxis} validateName={validateReferenceFilename}
    oversize={(index,image,back)=><GridOptions {...{session,index,image,back}}/>}/>;
}
