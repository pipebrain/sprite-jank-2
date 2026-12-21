// The toolbox entry is independent of the gesture used to find voxels
// and the operation applied to them. The first mode is the safe default
// each time the user explicitly picks a tool.
const operations={add:'Add',paint:'Paint',erase:'Erase'};
export const toolModes={
  erase:{brush:'Brush',line:'Line',rectangle:'Rectangle',connected:'Connected colour',matching:'Matching colour'},
  line:operations,
  rectangle:operations,
  fill:{paint:'Paint',erase:'Erase'}
};

export function resolveTool(tool,choice){
  const modes=toolModes[tool];
  const mode=modes&&(choice??Object.keys(modes)[0]);
  if(tool==='erase'){
    const gesture=mode==='brush'?'erase':mode==='connected'?'fill':mode;
    return {gesture,operation:'erase',mode};
  }
  return {gesture:tool,operation:mode??tool,mode};
}
