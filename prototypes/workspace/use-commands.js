import {useEffect,useRef,useState} from 'react';
import {createCommands,flipAxes,formatLine,parseLine} from './commands.js';
import {keyGesture,useControls} from './controls.jsx';
import {precisionControls} from './precision-commands.js';
import {usePrecisionInput,nextTool} from './precision-input.jsx';

const key='spritejank.commands.v1';
function readPrefs(){
  const result={stars:[],macros:[]};
  try{
    const data=JSON.parse(localStorage.getItem(key));
    if(Array.isArray(data?.stars))result.stars=data.stars.filter(id=>typeof id==='string');
    if(Array.isArray(data?.macros))result.macros=data.macros.filter(m=>
      typeof m?.name==='string'&&Array.isArray(m.lines)&&m.lines.length>0&&m.lines.length<=64&&
      m.lines.every(t=>typeof t==='string'&&t.length<=256));
  }catch{/* Private storage can be unavailable. */}
  return result;
}
export function activeView(desk){
  const visible=id=>desk.renderers.get(id)?.isVisible();
  // Pointer hover is only for direct manipulation and ghost previews.
  // A dock tab can obscure the chosen camera, so fall back to a visible one.
  return [desk.selectedView,...desk.renderers.keys()].find(visible);
}
const editable=e=>e.target?.closest?.('input,textarea,select,[contenteditable=true],dialog,[role=menu]');
const repeatable=id=>/^(ghost\.(?!apply|place)|view\.(pan|orbit[A-Z]|zoom)|brush\.)/.test(id);
const recordable=c=>!c.inspect&&['Viewport','Editing'].includes(c.context)&&!['selection.clear'].includes(c.id);
const gamepadRepeat=110;

function useGamepads(enabled,latest){
  useEffect(()=>{
    if(!enabled||!navigator.getGamepads)return;
    let frame;
    const held=new Map();
    const tick=time=>{
      frame=requestAnimationFrame(tick);
      if(document.hidden||!document.hasFocus())return;
      let devices;
      try{devices=navigator.getGamepads();}catch{return;}
      const active=new Set();
      const {controls,paused,run,precisionInput}=latest.current;
      function send(gesture,fast=false){
        active.add(gesture);
        const id=controls.resolve(gesture);
        if(!id||paused||document.activeElement?.matches('input,textarea,select'))return;
        if(held.has(gesture)&&(!repeatable(id)||time<held.get(gesture)))return;
        held.set(gesture,time+gamepadRepeat);
        if(!precisionInput.input(gesture,id,fast))run(id);
      }
      for(const pad of devices||[]){
        if(!pad?.connected)continue;
        const fast=pad.buttons[7]?.pressed&&controls.resolve('Pad7')==='view.zoomIn';
        pad.buttons.forEach((b,i)=>{if(b.pressed)send('Pad'+i,fast);});
        pad.axes.forEach((v,i)=>{if(Math.abs(v)>.5)send('Axis'+i+(v<0?'-':'+'),fast);});
      }
      for(const gesture of held.keys())if(!active.has(gesture))held.delete(gesture);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[enabled,latest]);
}

export function useCommands(s,tools,paused){
  const {desk}=s;
  const [line,setLine]=useState('');
  const [pad,setPad]=useState(null);
  const [quickFor,showQuick]=useState(null);
  const [lineFocus,focusLine]=useState(0),[focusList,focusSearch]=useState(0);
  const lineMode=desk.lineMode;
  const quickOpen=lineMode==='quick'&&quickFor===desk.current;
  useEffect(()=>{showQuick(null);},[desk.current,s.compact]);
  const [entries,writeLog]=useState([]),counter=useRef(0);
  const [prefs,setPrefs]=useState(readPrefs);
  const [message,setMessage]=useState('');
  const [playing,setPlaying]=useState(false);
  const latest=useRef(),timer=useRef(),cancel=useRef(false);
  function note(text){
    setMessage(text);
    clearTimeout(timer.current);
    timer.current=setTimeout(()=>setMessage(''),3200);
  }
  function update(data,confirmation){
    setPrefs(data);
    try{
      localStorage.setItem(key,JSON.stringify(data));
      if(confirmation)note(confirmation);
    }catch{note('Saved for this session only.');}
  }
  function activateView(id){
    if(desk.renderers.get(id)?.isVisible())desk.selectView(id);
  }
  function setLineMode(mode){
    showQuick(null);
    desk.setLineMode(mode);
  }
  function dismissLine(){
    showQuick(null);
    setLine('');
  }
  function openBar(id,text){
    if(id)activateView(id);
    if(typeof text==='string')setLine(text);
    if(desk.lineMode==='docked'){
      const panel=desk.api?.getPanel('console')?.api;
      // Focusing an already visible input must preserve its maximized group.
      if(!panel?.isVisible||(desk.api.hasMaximizedGroup()&&!panel.isMaximized()))desk.setLineMode('docked');
    }else if(desk.lineMode==='quick')showQuick(desk.current);
    focusLine(n=>n+1);
  }
  function openPanel(kind){
    if(kind==='console'){
      setLineMode('docked');
      focusLine(n=>n+1);
      return;
    }
    if(kind==='commandList'){
      showQuick(null);
      focusSearch(n=>n+1);
    }
    if(s.compact)s.go(kind);
    else desk.open(kind);
  }
  const commands=createCommands({...s,openBar,openPanel,setLineMode,note,
    nextTool:()=>nextTool(s),openNumberPad:()=>latest.current.precisionInput.open()},tools);
  const controls=useControls(commands);
  const byId=new Map(commands.map(c=>[c.id,c]));
  function log(line,id,cmd,canReplay=true){
    const entry={number:++counter.current,line,view:id,command:cmd.id,replay:canReplay&&recordable(cmd)};
    writeLog(history=>[entry,...history.slice(cmd.stage&&history[0]?.command===cmd.id&&!history[0].selected?1:0,149)]);
  }
  function reason(c,id){
    if(!c)return 'Unknown command.';
    if(c.disabled)return c.disabled;
    if(c.context==='Viewport'&&!desk.renderers.get(id)?.isVisible())return 'Choose an open 3D viewport first.';
    return '';
  }
  function runAt(id,key,...args){
    if(desk.editingSheet&&(key==='history.undo'||key==='history.redo'))
      key=key==='history.undo'?'sheet.undo':'sheet.redo';
    const command=byId.get(key);
    let error=reason(command,id);
    if(!error&&command.args&&!command.defaults&&!args.length)error='Enter '+command.args+'.';
    if(!error&&!command.action)error='Use this gesture over a model.';
    if(!error){
      try{
        command.action(id,...args);
        const voxel=key.startsWith('voxel.');
        if(!command.hidden)log(formatLine(command,voxel?args.slice(0,1):args),voxel||command.context==='Viewport'?id:null,command);
        return {ok:true};
      }catch(e){error=e.message;}
    }
    if(!paused&&!document.activeElement?.closest('[aria-label="Command Line"]'))note(error);
    return {ok:false,error};
  }
  const run=(key,...args)=>runAt(activeView(desk),key,...args);
  const applyAt=(id,point,slot,action,axis)=>{
    if(action==='cursor')return runAt(id,'cursor.set',point);
    if(s.precision.kind&&s.precision.kind!=='select'&&action==='select')return;
    if(action==='eyedropper'&&s.tool!=='eyedropper'){
      s.sample(point);
      log('voxel eyedropper '+point.join(' '),id,byId.get('voxel.eyedropper'),false);
      return;
    }
    runAt(id,'voxel.'+(action===s.gesture?s.tool:action),point,axis);
  };
  const strokeAt=(id,phase,point,slot,action,axis)=>{
    s.stroke(phase,point,slot,action,axis);
    if(phase==='end')log(s.toolName+' stroke',id,byId.get('tool.'+s.tool),false);
  };
  function toggleStar(id){
    const stars=prefs.stars.includes(id)?prefs.stars.filter(s=>s!==id):[id,...prefs.stars];
    update({...prefs,stars});
  }
  // Keep selections with their entries when Dockview remounts a panel.
  function toggleRecord(number){
    writeLog(history=>history.map(e=>e.number===number?{...e,selected:!e.selected}:e));
  }
  function addMacro(name,lines){
    name=name.trim();
    if(!/^[\w -]{1,32}$/.test(name))return 'Use up to 32 letters, numbers, spaces, underscores or hyphens.';
    if(prefs.macros.some(m=>m.name.toLowerCase()===name.toLowerCase()))return 'That name is already in use.';
    if(!lines.length||lines.length>64)return 'Choose 1–64 commands.';
    update({...prefs,macros:[...prefs.macros,{name,lines}]},'Saved @'+name+'.');
    writeLog(history=>history.map(e=>e.selected?{...e,selected:false}:e));
  }
  function removeMacro(name){update({...prefs,macros:prefs.macros.filter(m=>m.name!==name)});}
  async function play(macro,id){
    if(playing)return;
    const steps=macro.lines.map(line=>parseLine(commands,line));
    if(steps.some(p=>!p||p.error||p.missing||!recordable(p.command)))return note('This macro contains an unavailable command.');
    cancel.current=false;
    setPlaying(true);
    const session=desk.active;
    try{
      for(const [i,step] of steps.entries()){
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(cancel.current||desk.active!==session||document.querySelector('dialog[open]'))return note('Stopped '+macro.name+'.');
        const result=latest.current.runAt(id,step.command.id,...step.args);
        if(!result.ok)return note('Step '+(i+1)+' · '+result.error);
      }
      note('Ran '+macro.name+'.');
    }finally{setPlaying(false);}
  }
  const target=activeView(desk);
  const axes=flipAxes(desk.cameras[target??desk.selectedView],s.slice);
  const flips=['flip.horizontal','flip.vertical'].map((id,i)=>({...byId.get(id),axis:'XYZ'[axes[i]]}));
  const rotations=commands.filter(c=>c.id.startsWith('rotate.'));
  const pivots=commands.filter(c=>c.id.startsWith('pivot.'));
  const precision=precisionControls(s.precision,run);
  const precisionInput=usePrecisionInput(s,precision,run,target??desk.selectedView,pad,setPad);
  const api={commands,controls,shortcut:id=>controls.shortcut(id),run,runAt,reason,applyAt,strokeAt,flips,rotations,pivots,precision,precisionInput,
    entries,clearLog:()=>writeLog([]),toggleRecord,
    target,activateView,line,setLine,quickOpen,openBar,dismissLine,lineMode,setLineMode,lineFocus,focusList,
    consumeLineFocus:()=>focusLine(0),consumeListFocus:()=>focusSearch(0),
    ...prefs,toggleStar,addMacro,removeMacro,play,playing,
    stop:()=>{cancel.current=true;},message,paused:paused||playing};
  latest.current=api;
  useGamepads(controls.enabled('gamepad'),latest);
  useEffect(()=>{
    function keydown(e){
      const a=latest.current;
      if(e.defaultPrevented||e.isComposing)return;
      if(a.playing&&e.key==='Escape'){e.preventDefault();a.stop();return;}
      if(a.paused)return;
      const gesture=keyGesture(e),id=a.controls.resolve(gesture);
      if(a.precisionInput.pad){
        if(a.controls.enabled('keyboard'))a.precisionInput.input(gesture,id);
        e.preventDefault();return;
      }
      if(editable(e)){
        // The discovery shortcut is also available while composing a command.
        // Printable characters, including slash, remain regular text input.
        const discovery=id==='panel.commandList'&&e.target.closest('[aria-label="Command Line"]');
        const project=['file.new','file.open','file.save','file.saveAs'].includes(id);
        if(!(e.metaKey||e.ctrlKey)||(!discovery&&!project))return;
      }
      if(e.key==='Escape'&&a.quickOpen){e.preventDefault();a.dismissLine();return;}
      const local=e.target.closest?.('canvas.space,.tool-grid,.number-pad')||e.target===document.body;
      if(gesture&&a.controls.enabled('keyboard')&&(!e.repeat||repeatable(id)||gesture.startsWith('Shift+Arrow'))&&
        (local||!['Enter','Tab'].includes(gesture))&&a.precisionInput.input(gesture,id)){
        e.preventDefault();return;
      }
      if(!id)return;
      // Keep native focus traversal and button activation outside the canvas.
      if(e.key==='Tab'&&(!e.target.matches?.('canvas.space')||
          (id==='view.next'&&[...desk.renderers.values()].filter(r=>r.isVisible()).length<2)))return;
      if(['Enter',' '].includes(e.key)&&e.target.closest?.('button,a'))return;
      e.preventDefault();
      if(e.repeat&&!repeatable(id))return;
      a.runAt(activeView(desk),id);
    }
    window.addEventListener('keydown',keydown);
    return ()=>{window.removeEventListener('keydown',keydown);clearTimeout(timer.current);cancel.current=true;};
  },[desk]);
  return api;
}
