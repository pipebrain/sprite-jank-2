// Only layouts and view settings belong here. The model and editing operations
// live above the tab strip and are shared by all workspaces.
import {viewportOverrides} from './settings.jsx';

const key='spritejank.kestrel.workspaces.v2';
const legacyKey='spritejank.kestrel.layout.v1';
// Keep existing IDs in saved Dockview trees and user-defined bindings.
const windows={
  viewport:'3D Viewport',tools:'Tools',settings:'Tool Settings',palette:'Colour',
  cursor:'3D Cursor',ghost:'Ghost Voxel',references:'References',properties:'Alignment',
  silhouettes:'Silhouettes',occupancy:'3D Occupancy',history:'Undo History',
  console:'Command Line',commandList:'Command List',commandHistory:'Command History',macros:'Macros',
  sheets:'Sprite Sheets',slicing:'Slice Settings',sheet:'Sheet Preview',frames:'Frames',
  frame:'Frame Properties',sheetOutput:'Sheet Output'
};
export const kinds=Object.keys(windows);
const sheetPanels=new Set(['sheets','slicing','sheet','frames','frame','sheetOutput']);
export const isView=id=>/^viewport(?:-[1-9]\d*)?$/.test(id);
export const kind=id=>isView(id)?'viewport':id;
export const templates={
  layout:'Layout',reconstruction:'Reconstruction',quad:'Four views',single:'Single viewport',
  processor:'Sprite Processor'
};
export function title(id){
  if(isView(id))return id==='viewport'?'3D Viewport':'3D Viewport '+id.split('-')[1];
  return windows[id];
}

function dimensions(id){
  if(id==='console')return {minimumWidth:232,minimumHeight:70};
  if(['commandList','commandHistory','macros'].includes(id))return {minimumWidth:248,minimumHeight:135};
  return {minimumWidth:isView(id)?218:158,minimumHeight:isView(id)?165:84};
}
function add(api,id,ref,direction,initial={}){
  const position=ref?{referencePanel:ref,direction}:direction?{direction}:undefined;
  return api.addPanel({
    id,component:kind(id),title:title(id),...dimensions(id),...initial,
    ...(position?{position}:{})
  });
}

function preset(api,template){
  if(template==='processor'){
    const preview=add(api,'sheet');
    const sources=add(api,'sheets',preview,'left',{initialWidth:Math.min(244,innerWidth*.24)});
    const frame=add(api,'frame',preview,'right',{initialWidth:Math.min(286,innerWidth*.27)});
    add(api,'slicing',sources,'below',{initialHeight:Math.min(382,api.height*.57)});
    add(api,'sheetOutput',frame,'below',{initialHeight:Math.min(290,api.height*.4)});
    add(api,'frames',preview,'below',{initialHeight:Math.min(176,api.height*.27)});
    preview.api.setActive();
    return;
  }
  const scene=add(api,'viewport');
  const sideWidth=Math.max(218,Math.min(260,innerWidth*.17));
  const high=innerHeight>=720;
  const tab=(id,ref)=>add(api,id,ref,'within',{inactive:true});
  if(template==='quad'){
    const tools=add(api,'tools',scene,'left',{initialWidth:sideWidth});
    const side=add(api,'viewport-2',scene,'right',{initialWidth:(api.width-sideWidth)/2});
    add(api,'viewport-3',scene,'below');
    add(api,'viewport-4',side,'below');
    // Each split consumes height from its immediate neighbour. Allocate the
    // whole stack below Tools first so the last split can still fit its fields.
    const tall=innerHeight>=790;
    const settings=add(api,'settings',tools,'below',{initialHeight:api.height-(tall?208:175)});
    const colour=add(api,'palette',settings,'below',{initialHeight:tall?316:high?176:142});
    const cursor=tall?add(api,'cursor',colour,'below',{initialHeight:151}):tab('cursor',colour);
    tab('ghost',cursor);
  }else if(template==='reconstruction'){
    const refs=add(api,'references',scene,'left',{initialWidth:sideWidth});
    add(api,'tools',refs,'above',{initialHeight:high?170:130});
    const props=add(api,'properties',scene,'right',{initialWidth:Math.max(265,Math.min(350,innerWidth*.23))});
    tab('history',props);
    const scores=high?add(api,'silhouettes',props,'below',{initialHeight:api.height-226}):tab('silhouettes',props);
    tab('occupancy',scores);
    add(api,'settings',high?scores:props,'below',{initialHeight:high?Math.min(222,innerHeight*.24):140});
    add(api,'palette',scene,'below',{initialHeight:104});
  }else if(template==='layout'){
    const tools=add(api,'tools',scene,'left',{initialWidth:sideWidth});
    const settings=add(api,'settings',tools,'below',{initialHeight:api.height-(high?239:160)});
    const colour=add(api,'palette',settings,'below',{initialHeight:high?187:140});
    tab('cursor',colour);
  }
  scene.api.setActive();
}

function newTab(id,template,name=templates[template]){
  return {
    id,template,name,tree:null,windowVersion:2,screen:template==='processor'?'sheet':'viewport',pinned:null,linked:[],gizmos:{},overlays:{},
    target:'viewport',anchored:false,mobileLine:'quick',
    cameras:template==='quad'?{'viewport-2':{view:'Front'},'viewport-3':{view:'Side'},'viewport-4':{view:'Top'}}:{}
  };
}
function read(storageKey){
  try{return JSON.parse(localStorage.getItem(storageKey));}catch{return null;}
}
function validTree(tree){
  if(!tree?.grid?.root||!tree.panels||tree.popoutGroups?.length||tree.floatingGroups?.length)return false;
  return Object.entries(tree.panels).every(([id,panel])=>kinds.includes(kind(id))&&panel?.id===id&&
    panel.contentComponent===kind(id)&&(!panel.tabComponent||panel.tabComponent==='props.defaultTabComponent'));
}

// Split legacy compound editors into ordinary inactive tabs in the same
// rectangle. Preserve the active tab, every split size and all camera IDs.
function separateWindows(tree,version=0){
  const children=version===1?{console:['commandList']}:{
    tools:['settings','palette','cursor','ghost'],properties:['silhouettes','occupancy'],
    console:['commandList','commandHistory','macros']
  };
  function visit(node){
    if(node.type==='branch')return node.data.forEach(visit);
    const tabs=node.data.views;
    for(const id of [...tabs]){
      const panel=tree.panels[id];
      panel.title=title(id);
      for(const child of children[id]||[]){
        if(tree.panels[child])continue;
        tree.panels[child]={id:child,title:title(child),contentComponent:child,...dimensions(child)};
        tabs.push(child);
      }
    }
  }
  try{visit(tree.grid.root);return tree;}catch{return null;}
}
const validName=name=>typeof name==='string'&&name.trim().length>0&&name.length<=32;
function readTabs(initial){
  const data=read(key);
  const items=[];
  for(const item of Array.isArray(data?.items)?data.items:[]){
    if(!validName(item?.name)||typeof item.id!=='string'||items.some(t=>t.id===item.id)||
      !Object.hasOwn(templates,item.template))continue;
    const tab=newTab(item.id,item.template,item.name);
    if(validTree(item.tree)){
      tab.tree=item.windowVersion>=2?item.tree:separateWindows(item.tree,item.windowVersion);
      if(tab.tree?.panels.console)Object.assign(tab.tree.panels.console,dimensions('console'));
      if(isView(item.target)&&tab.tree?.panels[item.target])tab.target=item.target;
      for(const [id,camera] of Object.entries(item.cameras||{})){
        if(isView(id)&&camera&&typeof camera==='object')tab.cameras[id]=camera;
      }
      if(Array.isArray(item.linked))tab.linked=item.linked.filter(id=>isView(id)&&item.tree.panels[id]);
    }
    if(kinds.includes(item.screen))tab.screen=item.screen;
    if([0,1,2].includes(item.pinned))tab.pinned=item.pinned;
    tab.anchored=item.anchored===true&&!tab.tree?.panels.console;
    if(['quick','anchored','docked'].includes(item.mobileLine))tab.mobileLine=item.mobileLine;
    if(tab.screen==='console')tab.mobileLine='docked';
    for(const [id,values] of Object.entries(item.gizmos||{}))
      if(isView(id)||id==='compact')tab.gizmos[id]=viewportOverrides(values);
    // Older workspaces only stored the list of hidden axis guides.
    if(Array.isArray(item.hiddenAxes))for(const id of item.hiddenAxes.filter(isView))
      tab.gizmos[id]={gizmoVisible:false};
    for(const [view,opacity] of Object.entries(item.overlays||{})){
      if((isView(view)||view==='compact')&&Number.isInteger(opacity)&&opacity>=5&&opacity<=100)
        tab.overlays[view]=opacity;
    }
    if(item.mobileCamera&&typeof item.mobileCamera==='object')tab.mobileCamera=item.mobileCamera;
    if(item.stackTools)tab.stackTools=true;
    items.push(tab);
  }
  if(items.length)return {items,active:items.find(t=>t.id===data.active)?.id||items[0].id};

  // Keep the old entries intact. Import their exact panel trees and cameras
  // on first launch, including a separately saved version with the same name.
  for(const id of ['layout','reconstruction','quad'])items.push(newTab(id,id));
  let active=initial;
  for(const suffix of ['','.saved']){
    const old=read(legacyKey+suffix);
    if(!validName(old?.name)||!validTree(old.tree))continue;
    const template=old.name==='Four views'||Object.keys(old.tree.panels).filter(isView).length===4?'quad':'reconstruction';
    const existing=!suffix&&items.find(item=>item.name===old.name);
    const tab=existing||newTab(suffix?'saved':'imported',template,suggestName(items,old.name));
    Object.assign(tab,{tree:separateWindows(old.tree),cameras:old.cameras||{},stackTools:!old.toolsVersion});
    if(!existing)items.push(tab);
    if(!suffix)active=tab.id;
  }
  return {items,active};
}

export function suggestName(items,base){
  let name=base.slice(0,32);
  for(let i=2;items.some(t=>t.name.toLowerCase()===name.toLowerCase());i++){
    const suffix=' '+i;
    name=base.slice(0,32-suffix.length)+suffix;
  }
  return name;
}
function freeId(used,prefix,first){
  if(!used.has(prefix))return prefix;
  let n=first;
  while(used.has(prefix+'-'+n))n++;
  return prefix+'-'+n;
}

// Exchange panel IDs in their slots, leaving the grid, sizes, tab order and
// active area intact. A shared panel already on the desk trades places.
function replacePanel(tree,source,target){
  const swap=!!tree.panels[target];
  const replace=id=>id===source?target:swap&&id===target?source:id;
  function visit(node){
    if(node.type==='branch')return node.data.forEach(visit);
    node.data.views=node.data.views.map(replace);
    node.data.activeView=replace(node.data.activeView);
  }
  visit(tree.grid.root);
  if(!swap){
    tree.panels[target]={...tree.panels[source],id:target,title:title(target),
      contentComponent:kind(target),...dimensions(target)};
    delete tree.panels[source];
  }
}

export function createLayout(initial='layout'){
  const state=readTabs(initial);
  const desk={
    ...state,api:null,renderers:new Map(),hovered:null,
    attached:[],publish:()=>{},timer:0,loading:false,temporary:false,
    get current(){return this.items.find(t=>t.id===this.active);},
    get pinned(){return this.current.pinned;},
    get screen(){return this.current.screen;},
    get editingSheet(){return sheetPanels.has(this.api?this.api.activePanel?.id:this.screen);},
    get selectedView(){return this.api?this.current.target:'viewport';},
    selectView(id){
      if(!this.api||!isView(id)||this.selectedView===id||!this.api.getPanel(id))return;
      this.current.target=id;
      this.queue();
      this.publish();
    },
    get lineMode(){
      if(!this.api)return this.current.mobileLine;
      return this.api.getPanel('console')?'docked':this.current.anchored?'anchored':'quick';
    },
    setLineMode(mode){
      const {api,current}=this;
      if(api){
        current.anchored=mode==='anchored';
        if(mode==='docked')this.open('console');
        else api.getPanel('console')?.api.close();
      }else{
        current.mobileLine=mode;
        if(mode==='docked')current.screen='console';
        else if(current.screen==='console')current.screen='viewport';
      }
      this.queue();
      this.publish();
    },
    getGizmo(id){
      return this.current.gizmos[this.api?id:'compact']||{};
    },
    setGizmo(id,values){
      const key=this.api?id:'compact';
      if(Object.keys(values).length)this.current.gizmos[key]=viewportOverrides(values);
      else delete this.current.gizmos[key];
      this.queue();
      this.publish();
    },
    frameDocument(){
      // Pan is expressed in the old project's voxel units. Preserve each
      // orientation and its local settings while fitting the new lattice.
      const frame=camera=>{if(camera)Object.assign(camera,{scale:1,panX:0,panY:0});};
      for(const tab of this.items){
        Object.values(tab.cameras).forEach(frame);
        frame(tab.mobileCamera);
      }
      Object.values(this.cameras).forEach(frame);
      this.keyboardTarget=false;
      this.queue();
    },
    configure(){
      this.hovered=null;
      this.keyboardTarget=false;
      this.cameras=this.api?structuredClone(this.current.cameras):{viewport:this.current.mobileCamera||{}};
      this.linked=this.api?[...this.current.linked]:[];
    },
    detach(){
      clearTimeout(this.timer);
      this.attached.forEach(item=>item.dispose());
      this.attached=[];
      this.api=null;
      this.configure();
    },
    attach(api){
      this.detach();
      this.api=api;
      this.attached=[
        api.onDidLayoutChange(()=>this.queue()),
        api.onDidActivePanelChange(panel=>{
          if(this.loading)return;
          if(isView(panel?.id))this.selectView(panel.id);
          else this.publish();
          this.queue();
        }),
        api.onDidAddPanel(panel=>{
          if(this.loading)return;
          if(panel.id==='console')this.current.anchored=false;
          this.publish();
        }),
        api.onDidRemovePanel(panel=>{
          if(this.loading)return;
          if(isView(panel.id)&&this.selectedView===panel.id)
            this.current.target=api.panels.find(p=>p.id!==panel.id&&isView(p.id)&&p.api.isVisible)?.id||'viewport';
          this.publish();
        }),
        api.onDidMaximizedGroupChange(()=>{if(!this.loading)this.publish();})
      ];
      this.restore();
    },
    restore(){
      const {api,current}=this;
      this.loading=true;
      this.configure();
      try{
        if(api){
          if(api.hasMaximizedGroup())api.exitMaximizedGroup();
          api.clear();
          if(current.tree){
            try{
              api.fromJSON(structuredClone(current.tree));
              if(current.stackTools&&api.panels.length&&!api.getPanel('tools'))this.open('tools');
              delete current.stackTools;
            }catch{
              api.clear();
              current.tree=null;
            }
          }
          if(!current.tree)preset(api,current.template);
        }
      }finally{
        this.loading=false;
        this.publish();
        this.queue();
      }
    },
    reset(){
      const {id,template,name}=this.current;
      this.items[this.items.indexOf(this.current)]=newTab(id,template,name);
      this.restore();
      this.persist();
    },
    queue(){
      if(this.loading)return;
      clearTimeout(this.timer);
      this.timer=setTimeout(()=>this.persist(false),120);
    },
    capture(force=true){
      clearTimeout(this.timer);
      const {api,current}=this;
      if(!api){
        current.mobileCamera=this.cameras.viewport;
        return;
      }
      // Dockview briefly unmaximizes during toJSON. Only do that for an
      // explicit switch/save, avoiding an autosave event feedback loop.
      if(force||!api.hasMaximizedGroup()){
        this.loading=true;
        try{current.tree=api.toJSON();}finally{this.loading=false;}
      }
      this.linked=this.linked.filter(id=>!!api.getPanel(id));
      current.linked=[...this.linked];
      current.cameras=structuredClone(this.cameras);
    },
    write(){
      const previous=this.temporary;
      try{
        localStorage.setItem(key,JSON.stringify({active:this.active,items:this.items}));
        this.temporary=false;
      }catch{this.temporary=true;}
      if(previous!==this.temporary)this.publish();
    },
    persist(force=true){
      if(this.loading)return;
      this.capture(force);
      this.write();
    },
    switchTo(id){
      if(id===this.active||!this.items.some(t=>t.id===id))return;
      this.capture();
      this.active=id;
      this.restore();
      this.persist();
    },
    create(name,template,copy=false){
      this.capture();
      const id=freeId(new Set(this.items.map(t=>t.id)),'workspace',2);
      const tab=copy?{...structuredClone(this.current),id,name}:newTab(id,template,name);
      this.items.splice(this.items.indexOf(this.current)+1,0,tab);
      this.active=id;
      this.restore();
      this.persist();
    },
    rename(name){
      this.current.name=name;
      this.write();
      this.publish();
    },
    move(id,to){
      const from=this.items.findIndex(t=>t.id===id);
      if(from<0||from===to||to<0||to>=this.items.length)return;
      this.items.splice(to,0,this.items.splice(from,1)[0]);
      this.write();
      this.publish();
    },
    remove(){
      if(this.items.length<=1)return;
      clearTimeout(this.timer);
      const index=this.items.indexOf(this.current);
      this.items.splice(index,1);
      this.active=this.items[Math.min(index,this.items.length-1)].id;
      this.restore();
      this.persist();
    },
    changeType(id,type){
      const {api}=this;
      if(!api?.getPanel(id)||!kinds.includes(type)||kind(id)===type)return;
      const target=type==='viewport'?freeId(new Set(api.panels.map(p=>p.id)),'viewport',2):type;
      const tree=api.toJSON();
      replacePanel(tree,id,target);
      this.current.tree=tree;
      this.current.cameras=structuredClone(this.cameras);
      this.current.linked=this.linked.filter(view=>tree.panels[view]);
      this.restore();
      this.persist();
    },
    open(id,ref,direction){
      const {api}=this;
      if(api.hasMaximizedGroup())api.exitMaximizedGroup();
      const panel=api.getPanel(id);
      if(panel){panel.api.setActive();if(isView(id))this.selectView(id);return;}
      if(id==='console'){
        // A thin full-width input keeps all four camera panes aligned.
        add(api,id,null,api.panels.length?'below':undefined,{initialHeight:74});
        return;
      }
      if(['commandList','commandHistory','macros'].includes(id)){
        const peer=['commandList','commandHistory','macros'].map(name=>api.getPanel(name)).find(Boolean);
        if(peer)add(api,id,peer,'within');
        else if(id==='commandList')add(api,id,null,api.panels.length?'right':undefined,{initialWidth:342});
        else add(api,id,null,api.panels.length?'below':undefined,{initialHeight:Math.min(245,innerHeight*.25)});
        return;
      }
      if(id==='tools'){
        const refs=api.getPanel('references');
        if(refs)add(api,id,refs,'above',{initialHeight:170});
        else add(api,id,null,api.panels.length?'left':undefined,{initialWidth:205});
        return;
      }
      const scene=api.getPanel(this.selectedView)||api.panels.find(p=>isView(p.id))||api.activePanel;
      if(!ref&&['settings','cursor','ghost','palette'].includes(id)){
        const sibling=id==='cursor'?api.getPanel('ghost'):id==='ghost'?api.getPanel('cursor'):null;
        if(sibling){add(api,id,sibling,'within');return;}
        const column=api.getPanel('tools');
        if(column){
          add(api,id,column,'below',{initialHeight:id==='settings'?220:160});
          return;
        }
      }
      if(!ref){
        ref=scene;
        direction=!ref?undefined:id==='references'?'left':id==='palette'?'below':'right';
        if(['history','properties','silhouettes','occupancy'].includes(id)){
          const other={history:'properties',properties:'history',silhouettes:'occupancy',occupancy:'silhouettes'};
          const pair=api.getPanel(other[id]);
          if(pair){ref=pair;direction='within';}
        }
      }
      const dims=id==='palette'?{initialHeight:104}:isView(id)?{}:{initialWidth:id==='references'?226:304};
      add(api,id,ref,direction,dims);
    },
    newView(ref,dir='right'){
      const id=freeId(new Set(this.api.panels.map(panel=>panel.id)),'viewport',2);
      this.linked=this.linked.filter(view=>view!==id);
      delete this.current.gizmos[id];
      this.cameras[id]={view:'Front'};
      this.open(id,ref||this.api.getPanel(this.selectedView),dir);
    }
  };
  desk.configure();
  return desk;
}
