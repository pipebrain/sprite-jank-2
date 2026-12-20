// Layout and camera state are local to this browser. Never persist the model here.
const key='spritejank.kestrel.layout.v1';
export const kinds=['viewport','references','properties','palette','history'];
export const isView=id=>/^viewport(?:-[1-9]\d*)?$/.test(id);
export const kind=id=>isView(id)?'viewport':id;
export function title(id){
  if(isView(id)) return id==='viewport'?'3D Viewport':'3D Viewport '+id.split('-')[1];
  return id[0].toUpperCase()+id.slice(1);
}

function add(api,id,ref,direction,dimensions={}){
  return api.addPanel({
    id,component:kind(id),title:title(id),minimumWidth:isView(id)?218:158,
    minimumHeight:isView(id)?165:84,...dimensions,
    ...(ref?{position:{referencePanel:ref,direction}}:{})
  });
}

function preset(api,quad){
  const scene=add(api,'viewport');
  if(quad){
    const side=add(api,'viewport-2',scene,'right');
    add(api,'viewport-3',scene,'below');
    add(api,'viewport-4',side,'below');
  }else{
    add(api,'references',scene,'left',{initialWidth:Math.max(192,Math.min(292,innerWidth*.18))});
    const props=add(api,'properties',scene,'right',{initialWidth:Math.max(250,Math.min(344,innerWidth*.223))});
    add(api,'history',props,'within',{inactive:true});
    add(api,'palette',scene,'below',{initialHeight:104});
    props.api.setActive();
  }
  scene.api.setActive();
}

function valid(layout){
  const tree=layout?.tree;
  return typeof layout?.name==='string' && layout.name.length<=24 && tree?.grid?.root && tree.panels && !tree.popoutGroups?.length && !tree.floatingGroups?.length &&
    Object.keys(tree.panels).every(id=>kinds.includes(kind(id)) && tree.panels[id].id===id &&
      tree.panels[id].contentComponent===kind(id) && (!tree.panels[id].tabComponent||tree.panels[id].tabComponent==='props.defaultTabComponent'));
}

function load(suffix=''){
  try{
    const data=JSON.parse(localStorage.getItem(key+suffix));
    return valid(data)?data:null;
  }catch{return null;}
}

// Dockview remounts panels when tabs move. The layout owns each camera by
// panel ID, so that drag, maximize and tab changes don't reset the view.
export function createLayout(){
  const saved=load('.saved');
  const desk={
    api:null, current:load(), saved, cameras:{}, last:'viewport', name:'Reconstruction',
    attached:[], publish:()=>{}, timer:0,
    detach(){
      clearTimeout(this.timer);
      this.attached.forEach(item=>item.dispose());
      this.attached=[];
      this.api=null;
    },
    attach(api){
      this.detach();
      this.api=api;
      this.attached=[
        api.onDidLayoutChange(()=>this.queue()),
        api.onDidActivePanelChange(panel=>{
          if(isView(panel?.id)) this.last=panel.id;
          this.queue();
        }),
        api.onDidMaximizedGroupChange(()=>this.publish())
      ];
      this.restore(this.current);
    },
    restore(snapshot,quad=false){
      const {api}=this;
      if(api.hasMaximizedGroup()) api.exitMaximizedGroup();
      api.clear();
      this.last='viewport';
      if(snapshot){
        try{
          this.name=snapshot.name;
          this.cameras=structuredClone(snapshot.cameras||{});
          api.fromJSON(snapshot.tree);
          this.queue();
          return;
        }catch{api.clear();}
      }
      this.name=quad?'Four views':'Reconstruction';
      this.cameras=quad?{'viewport-2':{view:'Front'},'viewport-3':{view:'Side'},'viewport-4':{view:'Top'}}:{};
      preset(api,quad);
      this.queue();
    },
    queue(){
      if(!this.api)return;
      clearTimeout(this.timer);
      this.timer=setTimeout(()=>this.persist(),120);
    },
    persist(named=false){
      const {api}=this;
      if(!api || api.hasMaximizedGroup())return;
      clearTimeout(this.timer);
      const cameras={};
      for(const panel of api.panels)if(isView(panel.id))cameras[panel.id]=this.cameras[panel.id];
      this.current=structuredClone({name:this.name,cameras,tree:api.toJSON()});
      if(named)this.saved=this.current;
      const wasTemporary=this.temporary;
      try{
        localStorage.setItem(key,JSON.stringify(this.current));
        if(named)localStorage.setItem(key+'.saved',JSON.stringify(this.saved));
        this.temporary=false;
      }catch{this.temporary=true;}
      if(named||wasTemporary!==this.temporary)this.publish();
    },
    open(id,ref,direction){
      const {api}=this;
      if(api.hasMaximizedGroup())api.exitMaximizedGroup();
      const panel=api.getPanel(id);
      if(panel){panel.api.setActive();return;}
      const scene=api.getPanel(this.last)||api.panels.find(p=>isView(p.id))||api.activePanel;
      if(!ref){
        ref=scene;
        direction=id==='references'?'left':id==='palette'?'below':'right';
        if(id==='history'||id==='properties'){
          const pair=api.getPanel(id==='history'?'properties':'history');
          if(pair){ref=pair;direction='within';}
        }
      }
      const dims=id==='palette'?{initialHeight:104}:isView(id)?{}:{initialWidth:id==='references'?226:304};
      add(api,id,ref,direction,dims);
    },
    newView(ref,dir='right'){
      let n=2;
      while(this.api.getPanel('viewport-'+n))n++;
      const id=this.api.panels.some(p=>isView(p.id))?'viewport-'+n:'viewport';
      this.cameras[id]={view:'Front'};
      this.open(id,ref||this.api.getPanel(this.last),dir);
    }
  };
  return desk;
}
