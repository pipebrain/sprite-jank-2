import {useEffect,useRef,useState} from 'react';
import {createCommands,formatLine,parseLine} from './commands.js';
import {keyGesture,useControls} from './controls.jsx';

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
  return [desk.hovered,desk.last,desk.api?.activePanel?.id,...desk.renderers.keys()].find(visible);
}
const editable=e=>e.target?.closest?.('input,textarea,select,[contenteditable=true],dialog,[role=menu]');
const repeatable=id=>/^(ghost\.(?!apply|place)|view\.(pan|orbit[A-Z]|zoom)|brush\.)/.test(id);
const recordable=c=>['Viewport','Editing'].includes(c.context)&&!['selection.clear'].includes(c.id);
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
      const {controls,paused,run}=latest.current;
      function send(gesture){
        active.add(gesture);
        const id=controls.resolve(gesture);
        if(!id||paused||document.activeElement?.matches('input,textarea,select'))return;
        if(held.has(gesture)&&(!repeatable(id)||time<held.get(gesture)))return;
        held.set(gesture,time+gamepadRepeat);
        run(id);
      }
      for(const pad of devices||[]){
        if(!pad?.connected)continue;
        pad.buttons.forEach((b,i)=>{if(b.pressed)send('Pad'+i);});
        pad.axes.forEach((v,i)=>{if(Math.abs(v)>.5)send('Axis'+i+(v<0?'-':'+'));});
      }
      for(const gesture of held.keys())if(!active.has(gesture))held.delete(gesture);
    };
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[enabled,latest]);
}

export function useCommands(s,tools,paused){
  const {desk}=s;
  const [target,setTarget]=useState(null),[initialLine,setInitialLine]=useState('');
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
  function openBar(id,line=''){
    if(id)desk.last=id;
    setTarget(id||null);
    setInitialLine(line);
    s.dialog('commands');
  }
  const commands=createCommands({...s,openBar},tools);
  const controls=useControls(commands);
  const byId=new Map(commands.map(c=>[c.id,c]));
  function log(line,id,cmd,canReplay=true){
    const entry={number:++counter.current,line,view:id,command:cmd.id,replay:canReplay&&recordable(cmd)};
    writeLog(history=>[entry,...history.slice(0,149)]);
  }
  function reason(c,id){
    if(!c)return 'Unknown command.';
    if(c.disabled)return c.disabled;
    if(c.context==='Viewport'&&!desk.renderers.get(id)?.isVisible())return 'Choose an open 3D viewport first.';
    return '';
  }
  function runAt(id,key,...args){
    const command=byId.get(key);
    let error=reason(command,id);
    if(!error&&command.args&&!command.defaults&&!args.length)error='Enter '+command.args+'.';
    if(!error&&!command.action)error='Use this gesture over a model.';
    if(!error){
      try{
        if(command.context==='Viewport')desk.last=id;
        command.action(id,...args);
        const voxel=key.startsWith('voxel.');
        if(!command.hidden)log(formatLine(command,voxel?args.slice(0,1):args),voxel||command.context==='Viewport'?id:null,command);
        return {ok:true};
      }catch(e){error=e.message;}
    }
    if(!paused)note(error);
    return {ok:false,error};
  }
  const run=(key,...args)=>runAt(activeView(desk),key,...args);
  const applyAt=(id,point,slot,action,axis)=>{
    if(action==='cursor')return runAt(id,'cursor.set',point);
    if(action==='eyedropper'&&s.tool!=='eyedropper'){
      s.sample(point);
      log('voxel eyedropper '+point.join(' '),id,byId.get('voxel.eyedropper'),false);
      return;
    }
    runAt(id,'voxel.'+action,point,axis);
  };
  const strokeAt=(id,phase,point,slot,action,axis)=>{
    s.stroke(phase,point,slot,action,axis);
    if(phase==='end')log(action+' stroke',id,byId.get('tool.'+action),false);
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
  const api={commands,controls,shortcut:id=>controls.shortcut(id),run,runAt,reason,applyAt,strokeAt,
    entries,clearLog:()=>writeLog([]),toggleRecord,target,initialLine,openBar,...prefs,toggleStar,addMacro,removeMacro,play,playing,
    stop:()=>{cancel.current=true;},message,paused:paused||playing};
  latest.current=api;
  useGamepads(controls.enabled('gamepad'),latest);
  useEffect(()=>{
    function keydown(e){
      const a=latest.current;
      if(e.defaultPrevented||e.isComposing)return;
      if(a.playing&&e.key==='Escape'){e.preventDefault();a.stop();return;}
      if(a.paused||editable(e))return;
      const id=a.controls.resolve(keyGesture(e));
      if(!id)return;
      // Keep native focus traversal and button activation outside the canvas.
      if(e.key==='Tab'&&(!e.target.matches?.('canvas.space')||
          (id==='view.next'&&[...desk.renderers.values()].filter(r=>r.isVisible()).length<2)))return;
      if(['Enter',' '].includes(e.key)&&e.target.closest?.('button,a'))return;
      e.preventDefault();
      if(e.repeat&&!repeatable(id))return;
      const focused=document.activeElement?.closest('[data-view]')?.dataset.view;
      const target=focused&&/^(ghost\.|view\.next)/.test(id)?focused:activeView(desk);
      a.runAt(target,id);
    }
    window.addEventListener('keydown',keydown);
    return ()=>{window.removeEventListener('keydown',keydown);clearTimeout(timer.current);cancel.current=true;};
  },[desk]);
  return api;
}
