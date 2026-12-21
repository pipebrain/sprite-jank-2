// The registry is the common vocabulary for controls, menus and the command line.
// Parsing is deliberately limited to named operations and typed arguments.
import {inside,size} from './model.js';
import {names,palette} from './generated.js';
import {kinds,title,suggestName} from './layout.js';
import {cameraPlane} from './viewport.js';
import {toggleNavigation,cameraLabels} from './navigation.js';
import {exportSprite,parseSprite} from './sprite-export.jsx';
import {toolModes} from './tool-modes.js';
import {registerPrecision} from './precision-commands.js';
import {commitPalette,editSwatch,replacePalette,sourcePalette} from './palette-actions.js';
import {
  Box,Command,PanelsTopLeft,MousePointer2,SlidersHorizontal,Undo2,Redo2,Settings2,
  Crosshair,Palette,SquareTerminal,BookOpen,Grid3X3,Link2,Image,Scan,ZoomIn,ZoomOut,
  FilePlus2,FolderOpen,Save,SaveAll,Clock3,Trash2,FlipHorizontal2,FlipVertical2,RotateCw,RotateCcw,Repeat2,FileImage,Scissors
} from 'lucide-react';

const axes='xyz',sizes=[1,3,5,7];
export {cameraLabels};
const icons={Global:Command,Workspace:PanelsTopLeft,Viewport:Box,Editing:SlidersHorizontal,Pointer:MousePointer2,
  'history.undo':Undo2,'history.redo':Redo2,'controls.open':Settings2,'cursor.set':Crosshair,
  'file.new':FilePlus2,'file.open':FolderOpen,'file.save':Save,'file.saveAs':SaveAll,'file.recent':Clock3,
  'file.cube':Box,'edit.clear':Trash2,'grid.settings':Grid3X3,
  'colour.set':Palette,'panel.console':SquareTerminal,'help.open':BookOpen,'view.grid':Grid3X3,
  'view.link':Link2,'view.reference':Image,'view.frame':Scan,'view.zoomIn':ZoomIn,'view.zoomOut':ZoomOut};
const fail=message=>{throw Error(message);};
const words=text=>text.trim().split(/[\s,]+/).filter(Boolean);
function point(text){
  const p=words(text).map(Number);
  if(p.length!==3||!p.every(Number.isInteger)||!inside(p))
    fail('Use whole grid coordinates. '+size.map((n,i)=>'XYZ'[i]+' 0–'+(n-1)).join(', ')+'.');
  return p;
}
function stringArg(text){
  const name=text.trim().replace(/^"(.*)"$/,'$1').trim();
  if(!name||name.length>32)fail('Choose a name of 1–32 characters.');
  return [name];
}
function options(labels){
  return text=>{
    const value=labels.find(label=>String(label).toLowerCase()===text.toLowerCase());
    if(value===undefined)fail('Choose '+labels.join(', ')+'.');
    return [value];
  };
}
function sliceArg(text){
  if(text.toLowerCase()==='off')return [null];
  const [letter,n,...extra]=words(text.toLowerCase());
  const axis=axes.indexOf(letter),index=Number(n);
  if(axis<0||letter.length!==1||extra.length||!Number.isInteger(index)||index<0||index>=size[axis])
    fail('Enter an axis and a grid index, for example Z '+Math.floor(size[2]/2)+', or off.');
  return [{axis,index}];
}
// A macro can change the palette before choosing its next colour. Resolve
// the name or slot against the active palette when this step executes.
function colourSlot(text){
  const q=String(text).toLowerCase();
  if(/^\d+$/.test(q)&&Number(q)>0&&Number(q)<palette.length)return Number(q);
  const slot=palette.findIndex((hex,i)=>i>0&&[names[i].toLowerCase(),hex.toLowerCase()].includes(q));
  if(slot<1)fail('Choose a palette name, hex colour or slot from 1 to '+(palette.length-1)+'.');
  return slot;
}
function viewAxes({right,down},slice){
  const dominant=(vector,skip)=>[0,1,2].filter(index=>index!==skip)
    .reduce((a,b)=>Math.abs(vector[a])>=Math.abs(vector[b])?a:b);
  const x=dominant(right),y=dominant(down,x);
  const a=Math.sign(right[x]),b=Math.sign(down[y]);
  const basis=[[x,a],[y,b],[3-x-y,((x+1)%3===y?1:-1)*a*b]];
  if(slice){
    const depth=basis.findIndex(([axis])=>axis===slice.axis);
    [basis[depth],basis[2]]=[basis[2],basis[depth]];
  }
  return basis;
}
export const cameraAxes=(camera={},slice)=>viewAxes(cameraPlane(camera),slice);
export function flipAxes(camera={},slice){
  const [horizontal,vertical]=viewAxes(cameraPlane(camera),slice);
  return [horizontal[0],vertical[0]];
}
function rotationPlane(camera={},slice){
  const plane=cameraPlane(camera);
  const [[u],[v]]=viewAxes(plane,slice);
  // A slice can be oblique even if its normal is not the dominant view
  // axis. Project the two real axes to tell which face is visible. For an
  // edge-on slice use the usual Right, Front or Top orientation.
  const {right,down}=plane;
  const area=right[u]*down[v]-right[v]*down[u];
  return {u,v,clockwise:Math.abs(area)<1e-9?Math.sign(u-v):Math.sign(area)};
}
function nudge(s,id,direction){
  const delta={left:[0,-1],right:[0,1],up:[1,-1],down:[1,1],deeper:[2,1],nearer:[2,-1]};
  const [dimension,sign]=delta[direction];
  const basis=viewAxes(cameraPlane(s.desk.cameras[id]||{}),s.slice);
  const [axis,step]=basis[dimension];
  const p=[...(s.markers.ghost?.point||s.markers.cursor)];
  if(s.slice)p[s.slice.axis]=s.slice.index;
  p[axis]+=step*sign;
  p.forEach((value,i)=>{p[i]=Math.max(0,Math.min(size[i]-1,value));});
  if(s.slice&&dimension===2)s.setSlice({axis,index:p[axis]});
  s.desk.keyboardTarget=true;
  s.ghostAt(p,s.desk.renderers.get(id));
  s.desk.renderers.get(id)?.focusCanvas();
}

export function createCommands(s,tools){
  const list=[],{desk,compact}=s;
  const command=(id,label,context,description,action,extra={})=>{
    const cmd={id,label,context,description,action,icon:icons[id]||icons[context],syntax:id.replaceAll('.',' '),...extra};
    list.push(cmd);
  };
  const global=(id,label,description,action,extra)=>command(id,label,'Global',description,action,extra);
  const workspace=(id,label,description,action,extra)=>command(id,label,'Workspace',description,action,extra);
  const edit=(id,label,description,action,extra)=>command(id,label,'Editing',description,action,extra);
  const view=(id,label,description,action,extra)=>command('view.'+id,label,'Viewport',description,
    (target,...args)=>action(desk.renderers.get(target),target,...args),extra);
  const blocked=s.blocked?'Finish rebuilding or correct the reference alignment first.':'';
  const desktop=compact?'Available in a desktop layout.':'';
  const centre=size.map(n=>Math.floor(n/2)).join(' ');
  const busy=s.busy?'Finish the current operation first.':'';
  const references=s.doc.refs.length?'':'Import a reference image first.';
  global('commands.open','Enter command','Focus the command line or show a temporary input.',id=>s.openBar(id),{hidden:true});
  global('settings.open','Settings','Edit · Customize the interface and controls.',()=>s.dialog('preferences'),{aliases:['preferences','settings']});
  global('controls.open','Controls','Edit → Settings → Controls · Configure input devices, profiles and shortcuts.',()=>s.dialog('controls'),{aliases:['keymap']});
  for(const [key,label] of Object.entries({status:'status bar',exportButton:'export button',searchButton:'search button',historyButtons:'undo and redo buttons'})){
    global('interface.'+key,'Toggle '+label,'View · Show or hide the '+label+'.',()=>s.updatePrefs({[key]:!s.prefs[key]}));
  }
  global('interface.density','Compact interface','View · Toggle compact spacing without changing the workspace layout.',
    ()=>s.updatePrefs({density:s.prefs.density==='compact'?'comfortable':'compact'}));
  global('interface.statusSettings','Customize status bar','View · Choose individual status indicators.',()=>s.dialog('status'));
  global('interface.commandSettings','Command Line settings','Choose a temporary, anchored or docked command line.',()=>s.dialog('commands'));
  for(const mode of ['anchored','docked','quick']){
    workspace('line.'+mode,'Command Line · '+mode,'Choose how the command line appears in this workspace.',
      ()=>s.setLineMode(mode));
  }
  global('interface.reset','Restore interface defaults','View · Reset the status bar and top bar buttons.',s.resetInterface);
  global('interface.fullscreen','Toggle fullscreen','View · Enter or exit browser fullscreen.',s.toggleFullscreen,
    {disabled:!globalThis.document?.fullscreenEnabled?'Fullscreen is unavailable.':''});
  workspace('window.maximize','Maximize or restore active window','View · Toggle the active window between maximized and docked.',
    ()=>desk.api.hasMaximizedGroup()?desk.api.exitMaximizedGroup():desk.api.activePanel.api.maximize(),
    {disabled:desktop||(!desk.api?.activePanel?'Choose a window first.':'')});
  global('history.undo','Undo','Edit · Undo the last model change.',()=>s.historyStep('undo'),{aliases:['undo'],disabled:s.busy||!s.stack.past.length?'Nothing to undo.':''});
  global('history.redo','Redo','Edit · Redo the last model change.',()=>s.historyStep('redo'),{aliases:['redo'],disabled:s.busy||!s.stack.future.length?'Nothing to redo.':''});
  for(const [id,label,description] of [
    ['file.new','New','File · Create a voxel project.'],
    ['file.open','Open','File · Open a saved project from a file.'],
    ['file.save','Save','File · Save the current project.'],
    ['file.saveAs','Save As','File · Save a separate copy of the project.'],
    ['file.recent','Open Recent','File · Open a recent project.'],
    ['file.cube','SJ2 Cube','File · Examples · Open the orange cube.'],
    ['file.clean','Kestrel','File · Examples · Open the original Kestrel example.'],
    ['file.shift','Reference Alignment','Help · Tutorials · Load the Kestrel alignment exercise.'],
    ['edit.clear','Clear Scene','Edit · Remove all voxels from the scene.']
  ]){
    global(id,label,description,()=>s.fileAction(id),{disabled:busy,aliases:[label.toLowerCase()],
      ...(id==='file.saveAs'?{syntax:'file save as'}:{})});
  }
  global('grid.settings','Grid and snap','View · Set the construction plane, grid spacing and snap step.',
    ()=>s.dialog('grid'),{aliases:['grid and snap','grid snap']});
  global('file.import','Import Reference Image (PNG)','File · Import a PNG reference image.',
    ()=>s.show('import'),{disabled:busy,aliases:['import png']});
  global('file.processor','Sprite Processor','File · Slice PNG sheets and export individual frames.',()=>{
    const tab=desk.items.find(t=>t.template==='processor');
    if(!tab)desk.create(suggestName(desk.items,'Sprite Processor'),'processor');
    else {
      desk.switchTo(tab.id);
      if(compact)s.go('sheet');
      else desk.open('sheet');
    }
  },{icon:Scissors,disabled:busy,aliases:['sprite processor','import sprite sheet','slice sheet']});
  const sheets=s.sheets;
  global('file.games','Import game sprites','File · Browse Doom or Chex WADs, Duke3D GRPs and FLARE animations.',
    ()=>sheets.openGames(),{icon:Image,disabled:busy,aliases:['import game sprites','import wad','import freedoom','import doom','import chex','import grp','import duke','import duke3d','import flare']});
  const needSheet=!sheets.sheet||sheets.processing?'Open a PNG and wait for slicing to finish.':'';
  workspace('sheet.reconstruct','Reconstruct voxels','Align the current pose and compare Visual hull, Inflate and Fusion.',
    (_,method)=>s.dialog({reconstruct:true,method}),{icon:Box,disabled:busy||needSheet||(!sheets.frame?'Select a frame first.':''),
      aliases:['reconstruct','reconstruct voxels','voxelize'],args:'[hull | inflate | fusion]',defaults:true,
      parse:options(['hull','inflate','fusion']),example:'sheet reconstruct fusion'});
  workspace('sheet.undo','Undo sheet edit','Restore the previous crops, labels or scale on this sheet.',
    ()=>sheets.step(),{icon:Undo2,disabled:sheets.undo?'':'No sheet edit to undo.'});
  workspace('sheet.redo','Redo sheet edit','Reapply a change to this sheet.',
    ()=>sheets.step('future'),{icon:Redo2,disabled:sheets.redo?'':'No sheet edit to redo.'});
  for(const [name,label,description,unit,max,apply] of [
    ['select','Select frame','Select a frame by its current order.','frame number',sheets.sheet?.frames.length,n=>sheets.select(n-1)],
    ['scale','Sheet output scale','Scale every crop on this sheet for output.','percent',400,n=>sheets.change({scale:n})]
  ])workspace('sheet.'+name,label,description,(_,n)=>apply(n),{
    icon:Scissors,disabled:needSheet||(!max?'Create a frame first.':''),args:unit,
    parse:text=>{
      if(!/^\d+$/.test(text)||+text<1||+text>max)fail('Use a whole '+unit+' from 1 to '+max+'.');
      return [+text];
    }
  });
  global('palette.open','Project Palette','Edit · Manage colours, load presets, extract colours and import or export palette files.',
    ()=>s.dialog('palette'),{icon:Palette,disabled:busy,aliases:['palette','project palette']});
  edit('palette.set','Edit swatch','Recolour every voxel using a project palette slot.',
    (_,slot,hex,name)=>commitPalette(s,editSwatch(s.doc,slot,hex,name)),
    {icon:Palette,disabled:busy,args:'slot #RRGGBB [name]',example:'palette set 8 #FF8844 Copper',parse:text=>{
      const [slot,hex,...name]=text.split(' ');
      if(!/^\d+$/.test(slot)||!/^#[\da-f]{6}$/i.test(hex))fail('Enter a slot and hex colour, for example 8 #FF8844.');
      return [+slot,hex,...(name.length?[name.join(' ')]:[])];
    }});
  for(const [key,label,choices] of [['preset','Apply palette preset',['doom','kestrel']],['extract','Extract guide colours',['front','side','top']]]){
    edit('palette.'+key,label,'Replace the project palette and match existing voxels to the closest colours.',
      (_,source)=>commitPalette(s,replacePalette(s.doc,sourcePalette(s.doc,source))),
      {icon:Palette,disabled:busy,args:choices.join(' | '),parse:options(choices),example:'palette '+key+' '+choices[0]});
  }
  global('file.export','Export JSON','File · Download a snapshot of your model.',()=>s.exportModel(),{disabled:blocked});
  global('file.sprite','Export Sprite (PNG)','File · Render the whole model to a transparent PNG from the selected view or a named angle.',
    (id,...args)=>exportSprite(s,id,...args),{disabled:blocked||(!s.cells.length?'Add voxels before exporting a sprite.':''),
      icon:FileImage,syntax:'export sprite',aliases:['export png','file export sprite','render sprite'],
      args:'[width height [view] [shaded | palette]]',defaults:true,parse:parseSprite,example:'export sprite 512 512 front palette'});
  global('help.open','Reconstruction guide','Help · Learn how mask alignment works.',()=>s.show('help'),{aliases:['help']});
  global('help.layout','Arrange panels','Help · Learn docking, workspaces, tools and navigation.',()=>s.dialog('guide'));
  for(const kind of kinds){
    // Keep “3D Cursor” and “colour” available to the existing editing commands.
    const name=title(kind).toLowerCase();
    const aliases=kind==='console'?[name,'console']:['cursor','palette'].includes(kind)?[name+' window']:[name];
    workspace('panel.'+kind,'Show '+title(kind),'Window · Open or focus '+title(kind)+'.',
      ()=>s.openPanel(kind),{aliases:['show '+name,...aliases]});
  }
  workspace('view.new','New 3D Viewport','Window · Add a camera alongside the current view.',
    id=>desk.newView(desk.api.getPanel(id)),{disabled:desktop});
  workspace('workspace.new','New workspace','Create a workspace from a template or enter a name to use the current template.',
    (_,name)=>{
      if(!name)return s.dialog('create');
      if(desk.items.some(t=>t.name.toLowerCase()===name.toLowerCase()))fail('That workspace already exists.');
      desk.create(name,desk.current.template);
    },{args:'[name]',parse:stringArg,defaults:true,example:'workspace new "Armour"'});
  workspace('workspace.switch','Switch workspace','Open a saved workspace by name.',(_,name)=>{
    const tab=desk.items.find(t=>t.name.toLowerCase()===name.toLowerCase());
    if(!tab)fail('No workspace named '+name+'.');
    desk.switchTo(tab.id);
  },{args:'name',parse:stringArg,example:'workspace switch Four views'});
  for(const [direction,step] of [['next',1],['previous',-1]])
    workspace('workspace.'+direction,'Open '+direction+' workspace','Switch tabs without changing the model.',()=>{
      const {items,current}=desk;
      desk.switchTo(items[(items.indexOf(current)+items.length+step)%items.length].id);
    });
  for(const [action,label] of [['rename','Rename workspace'],['duplicate','Duplicate workspace'],['reset','Reset to template'],['delete','Delete workspace']])
    workspace('workspace.'+action,label,'Workspace options · '+label+'.',()=>s.dialog(action),
      {disabled:action==='delete'&&desk.items.length===1?'Keep at least one workspace.':''});
  for(const [id,icon,label] of tools){
    edit('tool.'+id,label,'Tools · Activate '+label+'.',()=>s.activate(id),
      {icon,aliases:id==='select'?['select','select single']:[label.toLowerCase()],disabled:['select','cursor','eyedropper','box'].includes(id)?'':blocked});
    for(const [mode,name] of Object.entries(toolModes[id]??{})){
      edit(id+'.'+mode,label+' · '+name,'Tool Settings · Use '+label+' with '+name.toLowerCase()+'.',
        ()=>s.activate(id,mode),{icon,disabled:blocked});
    }
  }
  edit('brush.size','Brush size','Tool Settings · Change the size of the active brush.',(_,n)=>s.setWidth(n),
    {args:'1 | 3 | 5 | 7',parse:options(sizes),example:'brush size 3'});
  edit('brush.shape','Brush shape','Tool Settings · Choose a cube or sphere.',(_,shape)=>s.setShape(shape),
    {args:'cube | sphere',parse:options(['cube','sphere']),example:'brush shape sphere'});
  for(const [id,d] of [['smaller',-1],['larger',1]])
    edit('brush.'+id,'Make brush '+id,'Tool Settings · Step through brush sizes.',()=>s.setWidth(n=>Math.min(7,Math.max(1,n+2*d))));
  for(const [i,axis] of [...axes].entries()){
    edit('mirror.'+axis,'Mirror '+axis.toUpperCase(),'Tool Settings · Reflect edits across the centre of the grid.',
      (_,mode)=>s.setMirror(old=>old.map((v,j)=>i===j?(mode?mode==='on':!v):v)),
      {args:'[on | off]',defaults:true,parse:options(['on','off']),example:'mirror '+axis+' on'});
  }
  edit('mirror.clear','Clear mirror axes','Tool Settings · Disable symmetry.',()=>s.setMirror([false,false,false]));
  edit('slice.set','Slice plane','Tool Settings · Limit editing to one grid plane or turn slicing off.',(_,slice)=>s.setSlice(slice),
    {syntax:'slice',args:'axis index | off',parse:sliceArg,example:'slice z '+Math.floor(size[2]/2)});
  edit('cursor.set','Place 3D cursor','3D Cursor · Set a fixed position in every view.',(_,xyz)=>s.place(xyz),
    {syntax:'cursor',args:'x y z',parse:t=>[point(t)],example:'cursor '+centre});
  edit('cursor.center','Centre cursor','Tools · Return the cursor to the grid centre.',()=>s.place(size.map(n=>Math.floor(n/2))));
  edit('cursor.selection','Move cursor to selection','Tools · Place the cursor on the selected cell.',()=>s.place(s.markers.selection),
    {disabled:!s.markers.selection?'Select a cell first.':''});
  edit('colour.set','Choose colour','Colour · Choose a colour by name, hex or palette slot.',(_,value)=>s.choose(colourSlot(value)),
    {syntax:'colour',aliases:['color'],args:'name | hex | slot',parse:t=>[t],example:'colour Signal red'});
  edit('selection.clear','Clear selection','Cancel the current action or leave maximized view.',()=>{
    if(s.precision.spec||s.markers.anchor)s.precision.cancel();
    else if(!s.precision.region&&desk.api?.hasMaximizedGroup())desk.api.exitMaximizedGroup();
    else{s.cancelStroke();s.deselect();}
  },{aliases:['cancel']});
  edit('selection.box','Select box','Select the cells between two grid coordinates.',(_,a,b)=>a?s.selectBox(a,b):s.activate('select','box'),
    {syntax:'select box',args:'x y z x y z',defaults:true,example:'select box 0 0 0 '+centre,parse:t=>[point(words(t).slice(0,3).join(' ')),point(words(t).slice(3).join(' '))]});
  registerPrecision({...s,gridSize:size},edit,blocked);
  command('select.marquee','Select projected rectangle','Viewport','Project two grid positions and use visible or through selection.',
    (id,a,b)=>s.onMarquee('end',desk.renderers.get(id).marqueeBetween(a,b)),{
      args:'x y z x y z',parse:t=>[point(words(t).slice(0,3).join(' ')),point(words(t).slice(3).join(' '))]});
  const transformDisabled=blocked||(!s.selectedPoints.length&&(!s.slice||s.precision.region)?'Select voxels or enable a slice first.':'');
  for(const [dimension,direction] of ['Horizontal','Vertical'].entries()){
    const label='Flip '+direction;
    edit('flip.'+direction.toLowerCase(),label,'Edit · Reflect the selection or active slice in the targeted view.',id=>{
      const axis=flipAxes(desk.cameras[id??desk.selectedView],s.slice)[dimension];
      if(!s.flipTarget(axis,label))s.note('No change. The '+(s.selectedPoints.length?'selection':'slice')+' is empty or symmetric along '+'XYZ'[axis]+'.');
    },{icon:dimension?FlipVertical2:FlipHorizontal2,disabled:transformDisabled});
  }
  for(const [turn,label,icon,angle] of [
    ['cw','Rotate 90° Clockwise',RotateCw,90],['ccw','Rotate 90° Counterclockwise',RotateCcw,90],['180','Rotate 180°',Repeat2,180]
  ]){
    edit('rotate.'+turn,label,'Edit · Turn the selection or active slice in the targeted view around the rotation pivot.',id=>{
      const plane=rotationPlane(desk.cameras[id??desk.selectedView],s.slice);
      if(!s.rotateTarget(plane,turn,label))s.note('No change. The '+(s.selectedPoints.length?'selection':'slice')+' is empty or symmetric around the pivot.');
    },{icon,angle,disabled:transformDisabled});
  }
  for(const [value,label,icon,reason] of [
    ['selection','Selection Centre',Scan,!s.selectedPoints.length&&'Select voxels first.'],
    ['slice','Slice Centre',Grid3X3,!s.slice&&'Enable a slice first.'],
    ['cursor','3D Cursor',Crosshair]
  ]){
    edit('pivot.'+value,label,'Edit · Set the rotation pivot to '+label+'.',()=>s.setPivot(value),
      {icon,value,disabled:transformDisabled||reason});
  }
  for(const mode of ['paint','erase']){
    const label=mode==='paint'?'Paint':'Erase';
    edit('selection.'+mode,label+' selection',label+' the selected cells.',()=>mode==='paint'?s.paintSelection():s.eraseSelection(),
      {disabled:blocked||(!s.selectedPoints?.length?'Select cells first.':'')});
  }
  for(const action of ['add','paint','erase','select','eyedropper','line','rectangle','box','fill']){
    edit('voxel.'+action,'Voxel '+action,'Apply '+action+' at an exact grid position.',(_,xyz,axis)=>{
      if(action==='box'&&s.gesture==='marquee')return s.apply(xyz,s.slot,'box',axis);
      if(s.tool!==action&&s.gesture!==action)fail('Activate '+action+' first.');
      s.apply(xyz,s.slot,s.gesture,axis);
    },{args:'x y z',parse:t=>[point(t)],disabled:blocked,example:'voxel '+action+' '+centre});
  }
  for(const [name,label] of Object.entries(cameraLabels)){
    view(name.toLowerCase(),label,'View · Set the camera angle in the targeted panel.',renderer=>renderer.setView(name),
      name==='Side'?{syntax:'view right',aliases:['view side']}:undefined);
  }
  view('orient','Orient camera','View · Snap to an axis, edge or corner of the navigation cube.',
    (renderer,_,direction)=>renderer.orient(direction),{args:'x y z',example:'view orient 1 -1 1',parse:text=>{
      const direction=words(text).map(Number);
      if(direction.length!==3||!direction.some(Boolean)||!direction.every(n=>[-1,0,1].includes(n)))
        fail('Choose a nonzero direction with three values of −1, 0 or 1.');
      return [direction];
    }});
  view('rollLeft','Roll left','View · Roll the camera 90° counterclockwise.',r=>r.rollBy(-1),{syntax:'view roll left'});
  view('rollRight','Roll right','View · Roll the camera 90° clockwise.',r=>r.rollBy(1),{syntax:'view roll right'});
  view('flip','Opposite view','View · Look from the opposite direction.',r=>r.flip());
  view('zoom','Zoom','View · Set the zoom percentage.',(renderer,_,value)=>renderer.setCamera({scale:value/100}),
    {syntax:'zoom',args:'45–350',example:'zoom 150',parse:t=>{
      const n=Number(t.replace(/%$/,''));
      if(!Number.isFinite(n)||n<45||n>350)fail('Zoom must be between 45 and 350%.');
      return [n];
    }});
  view('zoomIn','Zoom in','View · Move closer.',renderer=>renderer.zoom(1),{syntax:'zoom in'});
  view('zoomOut','Zoom out','View · Move further away.',renderer=>renderer.zoom(-1),{syntax:'zoom out'});
  view('grid','Toggle grid','View · Show or hide the grid.',r=>r.setGrid(!r.getCamera().grid));
  view('axes','Toggle navigation gizmo','View · Show or hide this viewport’s navigation gizmo.',(_,id)=>{
    const local=desk.getGizmo(id);
    desk.setGizmo(id,{...local,gizmoVisible:!(local.gizmoVisible??s.prefs.gizmoVisible)});
  });
  view('reference','Reference overlay','View · Align a reference with its axis view. Adjust the opacity.',(r,id,value)=>{
    const angle=r.getCamera().view;
    if(angle==='Orbit')fail('Choose an axis view first.');
    const ref={Front:0,Back:0,Side:1,Left:1,Top:2,Bottom:2}[angle];
    if(!s.doc.example&&!s.doc.refs[ref]?.enabled)fail('Import or enable the matching reference first.');
    const key=compact?'compact':id;
    const layers=desk.current.overlays;
    if(value==='off'||(value===undefined&&layers[key]))delete layers[key];
    else layers[key]=value??50;
    desk.queue();desk.publish();
  },{syntax:'reference',args:'[5–100 | off]',defaults:true,example:'reference 50',disabled:references,parse:text=>{
    if(text.toLowerCase()==='off')return ['off'];
    const n=Number(text.replace(/%$/,''));
    if(!Number.isInteger(n)||n<5||n>100)fail('Use a percentage from 5 to 100 or off.');
    return [n];
  }});
  view('lock','Lock rotation','View · Pan with orbit drags while keeping editing strokes active.',r=>r.setCamera({locked:!r.getCamera().locked}));
  view('focus','Focus','View · Focus on the highlighted voxel or cursor.',r=>r.focus());
  view('cursor','Focus on 3D cursor','View · Centre this camera on the 3D cursor.',r=>r.focus(s.markers.cursor));
  view('frame','Frame all','View · Fit the entire model.',r=>r.frameAll(),{aliases:['home']});
  view('reset','Reset camera','View · Restore the orbit camera.',r=>r.reset());
  view('link','Link navigation','View · Toggle shared zoom, focus and pan.',(_,id)=>toggleNavigation(desk,id),{disabled:desktop});
  view('next','Next viewport','View · Move input focus to the next visible viewport.',(_,id)=>{
    const ids=[...desk.renderers.keys()].filter(key=>desk.renderers.get(key).isVisible());
    const next=ids[(ids.indexOf(id)+1)%ids.length];
    desk.selectView(next);
    desk.renderers.get(next)?.focusCanvas();
  });
  for(const [dir,dx,dy] of [['Left',-1,0],['Right',1,0],['Up',0,-1],['Down',0,1]]){
    view('pan'+dir,'Pan '+dir.toLowerCase(),'View · Move the camera.',r=>r.panBy(20*dx,20*dy),{syntax:'pan '+dir.toLowerCase()});
    view('orbit'+dir,'Orbit '+dir.toLowerCase(),'View · Rotate the camera.',r=>r.orbitBy(5*dx,5*dy),{syntax:'orbit '+dir.toLowerCase()});
  }
  for(const name of ['left','right','up','down','nearer','deeper'])
    command('ghost.'+name,'Move ghost '+name,'Viewport','Move the editing target one voxel in the current view.',id=>nudge(s,id,name));
  command('ghost.at','Preview tool at coordinates','Viewport','Show the affected voxels and count before committing.',(id,xyz)=>{
    if(s.slice&&xyz[s.slice.axis]!==s.slice.index)fail('Choose a point on the active slice.');
    desk.keyboardTarget=true;
    s.ghostAt(xyz,desk.renderers.get(id));
  },{args:'x y z',parse:t=>[point(t)],example:'ghost at '+centre});
  command('ghost.apply','Apply tool','Viewport','Use the active tool at the ghost or cursor.',id=>{
    const p=[...(s.markers.ghost?.point||s.markers.cursor)];
    if(s.slice)p[s.slice.axis]=s.slice.index;
    if(!inside(p))fail('The target is outside the grid.');
    if(s.precision.spec)return s.precision.apply();
    if(s.gesture==='marquee')return s.marqueeCorner(p,desk.renderers.get(id));
    s.apply(p,s.slot,s.gesture);
  },{disabled:blocked});
  command('ghost.place','Place cursor at ghost','Viewport','Move the cursor to the current editing target.',()=>{
    const p=s.markers.ghost?.point;
    if(p&&inside(p))s.place(p);
  });
  for(const [id,label] of Object.entries({apply:'Use active tool',orbit:'Orbit camera',pan:'Pan camera',sample:'Sample colour',cursor:'Place cursor or pan',zoom:'Zoom at pointer'}))
    command('pointer.'+id,label,'Pointer','Canvas gesture · '+label+'.',null,{hidden:true});
  return list;
}

function tokens(c){
  return [...new Set([c.syntax,c.id,c.id.replaceAll('.',' '),...(c.aliases||[])].map(t=>t.toLowerCase()))];
}
export function parseLine(commands,line){
  const input=line.trim().replace(/^>\s*/,'').replace(/\s+/g,' ');
  const q=input.toLowerCase();
  let command,prefix='';
  for(const c of commands){
    if(c.hidden)continue;
    for(const key of tokens(c)){
      if(key.length>prefix.length&&(q===key||(c.parse&&q.startsWith(key+' ')))){
        command=c;
        prefix=key;
      }
    }
  }
  if(!command)return null;
  const rest=input.slice(prefix.length).trim();
  if(!rest&&command.args&&!command.defaults)return {command,missing:true};
  try{return {command,args:rest?command.parse(rest):[]};}
  catch(e){return {command,error:e.message};}
}

export function formatLine(command,args){
  if(command.format)return command.format(args);
  const values=args.map(arg=>Array.isArray(arg)?arg.join(' '):arg===null?'off':
    typeof arg==='object'?axes[arg.axis]+' '+arg.index:String(arg));
  return [command.syntax,...values].join(' ');
}

export function searchCommands(commands,query){
  const q=query.toLowerCase().replace(/^>\s*/,'').trim();
  const terms=words(q).filter(t=>!['the','how','do','i','can','a','to','my','change','please','is','where'].includes(t));
  return commands.filter(c=>!c.hidden).map(c=>{
    const name=c.label.toLowerCase(),phrases=tokens(c);
    const all=[name,...phrases,c.description.toLowerCase(),c.context.toLowerCase()].join(' ');
    const score=terms.every(t=>all.includes(t))?
      (phrases.includes(q)?100:name===q?90:phrases.some(t=>t.startsWith(q))?60:name.startsWith(q)?50:
        terms.every(t=>name.includes(t))?30:5):0;
    return {c,score};
  }).filter(item=>item.score).sort((a,b)=>b.score-a.score).map(item=>item.c);
}
