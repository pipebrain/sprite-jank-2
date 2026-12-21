// A gesture has exactly one owner. Multiple gestures may invoke one command.
export const devices={keyboard:'Keyboard',mouse:'Mouse',touch:'Touch',gamepad:'Gamepad'};
export const modifiers={keyboard:['Mod','Alt','Shift'],mouse:['Ctrl','Alt','Shift','Meta','Space']};
const sequence=(prefix,count,start=0)=>Array.from({length:count},(_,i)=>prefix+(i+start));
const punctuation="1234567890-=[]\\;',./`";
const shifted="!@#$%^&*()_+{}|:\"<>?~";
export const keys={
  keyboard:[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ',...punctuation,'Space','Enter','Tab','Escape','Backspace',
    'Delete','Insert','Home','End','PageUp','PageDown','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',
    ...sequence('F',24,1)],
  mouse:['Mouse1','Mouse2','Mouse3','Wheel'],
  touch:['Touch1','Touch2','Pinch'],
  gamepad:[...sequence('Pad',17),...sequence('Axis',4).flatMap(k=>[k+'-',k+'+'])]
};
const inputs=new Map();
for(const [device,list] of Object.entries(keys)){
  let prefixes=[''];
  for(const modifier of modifiers[device]||[])prefixes=prefixes.concat(prefixes.map(p=>p+modifier+'+'));
  for(const key of list)for(const prefix of prefixes)inputs.set(prefix+key,device);
}
export const deviceOf=gesture=>inputs.get(gesture);
export function keyGesture(e){
  if(e.isComposing||!e.key)return;
  let key=e.key===' '?'Space':e.key;
  if(key.length===1){
    const index=shifted.indexOf(key);
    key=index<0?key.toUpperCase():punctuation[index];
  }
  // Option on macOS can produce a symbol or a dead key instead of a letter.
  if(e.altKey&&/^Key[A-Z]$/.test(e.code))key=e.code.slice(3);
  if(!keys.keyboard.includes(key))return;
  return (e.ctrlKey||e.metaKey?'Mod+':'')+(e.altKey?'Alt+':'')+(e.shiftKey?'Shift+':'')+key;
}

const labels={
  Mod:'Ctrl/Cmd',Mouse1:'Left click',Mouse2:'Middle click',Mouse3:'Right click',
  Touch1:'One finger',Touch2:'Two fingers',ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓'
};
export const display=gesture=>gesture.replace(/[A-Za-z]+\d*/g,key=>labels[key]||key);
export const bindable=commands=>commands.filter(c=>!c.args||c.defaults===true);
export function compatible(id,gesture){
  const device=deviceOf(gesture);
  if(!device)return false;
  if(gesture==='Pinch')return id==='pointer.zoom';
  if(gesture.endsWith('Wheel')||gesture==='Touch2')return ['pointer.pan','pointer.orbit','pointer.zoom'].includes(id);
  if(!id.startsWith('pointer.'))return true;
  return device==='mouse'||device==='touch';
}

const standard={
  'Mod+N':'file.new','Mod+O':'file.open','Mod+S':'file.save','Mod+Shift+S':'file.saveAs',
  'Mod+K':'panel.commandList','/':'commands.open','Mod+,':'controls.open',
  'Mod+Z':'history.undo','Mod+Shift+Z':'history.redo','Mod+Y':'history.redo',
  1:'tool.select',2:'tool.add',3:'tool.erase',4:'tool.paint',E:'tool.erase',B:'tool.paint',
  C:'tool.cursor',I:'tool.eyedropper',M:'tool.box',L:'tool.line',R:'tool.rectangle',G:'tool.fill',
  'Shift+C':'tool.cube','Shift+M':'tool.move','Shift+R':'tool.rotate','Shift+E':'tool.extrude','Shift+S':'tool.scale',
  'Shift+N':'transform.number',
  '[':'brush.smaller',']':'brush.larger',F:'view.focus',Home:'view.frame',V:'view.next',Tab:'view.next',
  '=':'view.zoomIn','-':'view.zoomOut',PageUp:'ghost.deeper',PageDown:'ghost.nearer',
  Enter:'ghost.apply',P:'ghost.place','Shift+/':'help.open',Escape:'selection.clear',
  Mouse1:'pointer.apply',Mouse2:'pointer.orbit',
  'Alt+Space+Mouse1':'pointer.orbit','Space+Mouse1':'pointer.pan','Shift+Mouse2':'pointer.pan',
  'Shift+Mouse1':'pointer.cursor','Alt+Mouse1':'pointer.sample',Wheel:'pointer.zoom',
  Touch1:'pointer.apply',Touch2:'pointer.pan',Pinch:'pointer.zoom',
  Pad0:'ghost.apply',Pad1:'selection.clear',Pad2:'history.undo',Pad3:'history.redo',
  Pad4:'brush.smaller',Pad5:'brush.larger',Pad6:'view.zoomOut',Pad7:'view.zoomIn',
  Pad8:'controls.open',Pad9:'commands.open',Pad10:'ghost.place',Pad11:'cursor.center',
  Pad12:'ghost.up',Pad13:'ghost.down',Pad14:'ghost.left',Pad15:'ghost.right'
};
for(const [i,direction] of ['Left','Right','Up','Down'].entries()){
  const key='Arrow'+direction,sign=i%2?'+':'-',axis=i>>1;
  standard[key]=standard['Axis'+axis+sign]='ghost.'+direction.toLowerCase();
  standard['Alt+'+key]=standard['Axis'+(2+axis)+sign]='view.orbit'+direction;
  standard['Shift+'+key]='view.pan'+direction;
}

export function presets(ids){
  function preset(name,enabled,overrides={}){
    const pairs=Object.entries({...standard,...overrides}).filter(([,id])=>ids.has(id));
    return {name,base:name,devices:{keyboard:true,mouse:true,touch:true,gamepad:false,...enabled},
      bindings:Object.fromEntries(pairs)};
  }
  return [
    preset('Default'),
    preset('Blender',{}, {X:'tool.erase',B:'tool.box','.':'view.focus','Shift+A':'tool.add','Shift+S':'tool.cursor',
      G:'tool.move',R:'tool.rotate',S:'tool.scale',E:'tool.extrude'}),
    preset('Photoshop',{}, {V:'tool.select','Mod+0':'view.frame','Mod+=':'view.zoomIn','Mod+-':'view.zoomOut'}),
    preset('Keyboard',{mouse:false,touch:false}),
    preset('Mouse',{keyboard:false,touch:false},{Mouse3:'pointer.orbit',Mouse2:'pointer.pan'}),
    preset('Touch',{keyboard:false,mouse:false}),
    preset('Gamepad',{gamepad:true},{Pad11:'transform.tools'})
  ];
}

// The file format is data only. A list of bindings lets us reject duplicate
// gestures instead of silently accepting the last entry during JSON parsing.
export function encode(profile){
  const {name,base,devices,bindings}=profile;
  return {version:1,name,base,devices,bindings:Object.entries(bindings).map(([gesture,command])=>({gesture,command}))};
}
export const validName=name=>typeof name==='string'&&name.trim().length>0&&name.length<=40&&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name);
export const taken=(profiles,name)=>profiles.some(p=>p.name.toLowerCase()===name.toLowerCase());
export function uniqueName(profiles,name){
  const base=name;
  for(let n=2;taken(profiles,name);n++){
    const suffix=' '+n;
    name=base.slice(0,40-suffix.length)+suffix;
  }
  return name;
}
function shape(data,fields){
  return data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===fields.length&&
    fields.every(field=>Object.hasOwn(data,field));
}
export function decode(data,ids,builtins){
  if(!shape(data,['version','name','base','devices','bindings'])||data.version!==1||
    !validName(data.name)||!builtins.some(p=>p.name===data.base)||
    !shape(data.devices,Object.keys(devices))||Object.values(data.devices).some(v=>typeof v!=='boolean')||
    !Array.isArray(data.bindings)||data.bindings.length>inputs.size)throw Error('Invalid controls profile.');
  const bindings={};
  for(const entry of data.bindings){
    if(!shape(entry,['gesture','command'])||!ids.has(entry.command)||!compatible(entry.command,entry.gesture))
      throw Error('Unknown command or unsupported input in this profile.');
    if(Object.hasOwn(bindings,entry.gesture))throw Error('More than one command uses '+display(entry.gesture)+'.');
    bindings[entry.gesture]=entry.command;
  }
  return {name:data.name.trim(),base:data.base,devices:data.devices,bindings};
}
