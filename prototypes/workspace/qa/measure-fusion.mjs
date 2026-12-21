// Optional offline timing probe. Run separately from correctness tests on an
// idle machine. Measures input event to a painted canvas and the next frame,
// not monitor scan-out. No application code or external artwork is needed.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
  const page=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
  page.setDefaultTimeout(30000);
  page.on('pageerror',error=>{throw error;});
  await page.addInitScript(()=>{
    const send=Worker.prototype.postMessage;
    const watched=new WeakSet();
    Worker.prototype.postMessage=function(...args){
      if(!watched.has(this)){
        watched.add(this);
        this.addEventListener('message',({data})=>{
          if(data.fusion&&data.result&&window.sample){
            Object.assign(window.sample,data.result.timings,{worker:performance.now()-window.sample.start,
              size:data.result.size,count:data.result.count});
          }
        });
      }
      return send.apply(this,args);
    };
    const draw=CanvasRenderingContext2D.prototype.putImageData;
    CanvasRenderingContext2D.prototype.putImageData=function(...args){
      const result=draw.apply(this,args),s=window.sample;
      if(this.canvas.getAttribute('aria-label')==='Voxel candidate'&&s?.worker&&!s.canvas){
        s.canvas=performance.now()-s.start;
        requestAnimationFrame(()=>{s.frame=performance.now()-s.start;});
      }
      return result;
    };
  });
  await page.goto(new URL('../dist/Workspace.html',import.meta.url).href);
  const button=name=>page.getByRole('button',{name,exact:true});
  const field=name=>page.getByLabel(name,{exact:true});
  await button('File').click();
  await page.getByRole('menuitem',{name:/^Sprite Processor/}).click();
  const png=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=288;canvas.height=144;
    const ctx=canvas.getContext('2d');
    for(const x of [72,216]){
      ctx.fillStyle=x===72?'#c26132':'#538bba';
      ctx.beginPath();ctx.arc(x,72,64,0,2*Math.PI);ctx.fill();
    }
    return canvas.toDataURL().split(',')[1];
  });
  await field('Open sprite sheets').setInputFiles({name:'circles.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await button('Select frame 2').waitFor();
  console.log('Chromium',browser.version(),process.platform,process.arch);
  for(const limit of [64,128]){
    await button('Reconstruct voxels').click();
    await field('View 2 direction').selectOption('W');
    await field('Grid limit').fill(String(limit));await field('Grid limit').blur();
    await field('Inflate depth').fill(String(limit));await field('Inflate depth').blur();
    await page.locator('.rc-stat').waitFor();
    await page.evaluate(()=>{window.sample={start:performance.now()};document.querySelector('.rc-methods button:last-child').click();});
    await page.waitForFunction(()=>window.sample.frame);
    const first=await page.evaluate(()=>window.sample);
    assert.deepEqual(first.size,[limit,limit,limit]);
    const samples=[];
    for(let i=0;i<14;i++){
      const value=String((i%8+1)/10);
      await field('Inflation').evaluate((input,v)=>{
        window.sample={start:performance.now()};
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,v);
        input.dispatchEvent(new Event('input',{bubbles:true}));
      },value);
      await page.waitForFunction(()=>window.sample.frame);
      if(i>=2)samples.push(await page.evaluate(()=>window.sample));
    }
    const median=key=>{
      const sorted=samples.map(row=>row[key]).sort((a,b)=>a-b);
      return +((sorted[5]+sorted[6])/2).toFixed(2);
    };
    console.log(JSON.stringify({limit,initialPreparationMs:first.preparation,initialFrameMs:first.frame,
      medianMs:Object.fromEntries(['fields','visibility','colourAndPack','worker','canvas','frame'].map(k=>[k,median(k)])),
      countRange:[Math.min(...samples.map(s=>s.count)),Math.max(...samples.map(s=>s.count))]}));
    await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  }
}finally{await browser.close();}
