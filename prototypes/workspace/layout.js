// Only layouts and view settings belong here. The model and editing operations
// live above the tab strip and are shared by all workspaces.
const key='spritejank.kestrel.workspaces.v2';
const legacyKey='spritejank.kestrel.layout.v1';
export const kinds=['viewport','tools','references','properties','palette','history','settings','console'];
export const isView=id=>/^viewport(?:-[1-9]\d*)?$/.test(id);
export const kind=id=>isView(id)?'viewport':id;
export const templates={
  layout:'Layout',reconstruction:'Reconstruction',quad:'Four views',single:'Single viewport'
};
export function title(id){
  if(id==='settings')return 'Tool Settings';
  if(id==='console')return 'Command Line';
  if(isView(id))return id==='viewport'?'3D Viewport':'3D Viewport '+id.split('-')[1];
  return id[0].toUpperCase()+id.slice(1);
}

function dimensions(id){
  if(id==='console')return {minimumWidth:248,minimumHeight:135};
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
  const scene=add(api,'viewport');
  if(template==='quad'){
    const toolsWidth=Math.max(180,Math.min(220,innerWidth*.15));
    add(api,'tools',scene,'left',{initialWidth:toolsWidth});
    const side=add(api,'viewport-2',scene,'right',{initialWidth:(api.width-toolsWidth)/2});
    add(api,'viewport-3',scene,'below');
    add(api,'viewport-4',side,'below');
  }else if(template!=='single'){
    if(template==='reconstruction'){
      const refs=add(api,'references',scene,'left',{initialWidth:Math.max(192,Math.min(292,innerWidth*.18))});
      add(api,'tools',refs,'above',{initialHeight:Math.min(295,Math.max(225,innerHeight*.34))});
      add(api,'palette',scene,'below',{initialHeight:104});
    }else{
      add(api,'tools',scene,'left',{initialWidth:210});
    }
    const props=add(api,'properties',scene,'right',{initialWidth:Math.max(250,Math.min(344,innerWidth*.223))});
    if(template==='layout')add(api,'history',props,'below',{initialHeight:Math.min(210,innerHeight*.22)});
    else add(api,'history',props,'within',{inactive:true});
    props.api.setActive();
  }
  scene.api.setActive();
}

function newTab(id,template,name=templates[template]){
  return {
    id,template,name,tree:null,toolsVersion:1,screen:'viewport',pinned:null,linked:[],hiddenAxes:[],overlays:{},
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
const validName=name=>typeof name==='string'&&name.trim().length>0&&name.length<=32;
function readTabs(){
  const data=read(key);
  const items=[];
  for(const item of Array.isArray(data?.items)?data.items:[]){
    if(!validName(item?.name)||typeof item.id!=='string'||items.some(t=>t.id===item.id)||
      !Object.hasOwn(templates,item.template))continue;
    const tab=newTab(item.id,item.template,item.name);
    if(validTree(item.tree)){
      tab.tree=item.tree;
      for(const [id,camera] of Object.entries(item.cameras||{})){
        if(isView(id)&&camera&&typeof camera==='object')tab.cameras[id]=camera;
      }
      if(Array.isArray(item.linked))tab.linked=item.linked.filter(id=>isView(id)&&item.tree.panels[id]);
    }
    if(kinds.includes(item.screen)&&!['settings','console'].includes(item.screen))tab.screen=item.screen;
    if([0,1,2].includes(item.pinned))tab.pinned=item.pinned;
    if(Array.isArray(item.hiddenAxes))tab.hiddenAxes=item.hiddenAxes.filter(isView);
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
  let active='reconstruction';
  for(const suffix of ['','.saved']){
    const old=read(legacyKey+suffix);
    if(!validName(old?.name)||!validTree(old.tree))continue;
    const template=old.name==='Four views'||Object.keys(old.tree.panels).filter(isView).length===4?'quad':'reconstruction';
    const existing=!suffix&&items.find(item=>item.name===old.name);
    const tab=existing||newTab(suffix?'saved':'imported',template,suggestName(items,old.name));
    Object.assign(tab,{tree:old.tree,cameras:old.cameras||{},stackTools:!old.toolsVersion});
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

export function createLayout(){
  const state=readTabs();
  const desk={
    ...state,api:null,renderers:new Map(),hovered:null,last:'viewport',
    attached:[],publish:()=>{},timer:0,loading:false,temporary:false,
    get current(){return this.items.find(t=>t.id===this.active);},
    get pinned(){return this.current.pinned;},
    get screen(){return this.current.screen;},
    configure(){
      this.hovered=null;
      this.keyboardTarget=false;
      this.last='viewport';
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
        api.onDidAddPanel(panel=>{if(panel.id==='settings'&&!this.loading)this.publish();}),
        api.onDidRemovePanel(panel=>{if(panel.id==='settings'&&!this.loading)this.publish();}),
        api.onDidLayoutChange(()=>this.queue()),
        api.onDidActivePanelChange(panel=>{
          if(isView(panel?.id))this.last=panel.id;
          if(!this.loading&&api.getPanel('settings'))this.publish();
          this.queue();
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
      if(panel){panel.api.setActive();return;}
      if(id==='console'){
        // Keep the quadrants balanced when opening a command line in Four views.
        add(api,id,null,api.panels.length?'below':undefined,{initialHeight:Math.min(245,innerHeight*.25)});
        return;
      }
      if(id==='tools'){
        const refs=api.getPanel('references');
        if(refs)add(api,id,refs,'above',{initialHeight:Math.min(295,Math.max(225,innerHeight*.34))});
        else add(api,id,null,api.panels.length?'left':undefined,{initialWidth:205});
        return;
      }
      const scene=api.getPanel(this.last)||api.panels.find(p=>isView(p.id))||api.activePanel;
      if(!ref){
        ref=scene;
        direction=!ref?undefined:id==='references'?'left':id==='palette'?'below':'right';
        if(id==='history'||id==='properties'){
          const pair=api.getPanel(id==='history'?'properties':'history');
          if(pair){ref=pair;direction='within';}
        }
      }
      const dims=id==='palette'?{initialHeight:104}:isView(id)?{}:{initialWidth:id==='references'?226:304};
      add(api,id,ref,direction,dims);
    },
    newView(ref,dir='right'){
      const id=freeId(new Set(this.api.panels.map(panel=>panel.id)),'viewport',2);
      this.linked=this.linked.filter(view=>view!==id);
      this.cameras[id]={view:'Front'};
      this.open(id,ref||this.api.getPanel(this.last),dir);
    }
  };
  desk.configure();
  return desk;
}
