// Optional, offline 1D scalar microbenchmark. Run with the same NODE_PATH
// and CHROMIUM_PATH as the browser tests. Chrome chooses its own adapters.
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');

async function compare(){
  const now=()=>performance.now();
  const median=times=>+times.slice().sort((a,b)=>a-b)[Math.floor(times.length/2)].toFixed(3);
  const software=name=>/swiftshader|software|llvmpipe|lavapipe|microsoft basic render/i.test(name);
  // A dyadic fixture exercises the zero threshold without ambiguous
  // float32 rounding. xy = two largest hull constraints, z = inflation,
  // w = normalised light. Softness 2, mix 3/8, relief 3/4.
  function fixture(n){
    const data=new Float32Array(4*n**3);
    for(let z=0,i=0;z<n;z++)for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const a=Math.abs(x-n/2)-n/4,b=Math.abs(y-n/2)-n/4;
      data[i++]=Math.max(a,b);
      data[i++]=Math.min(a,b);
      data[i++]=Math.abs(z-n/2)-n/4;
      data[i++]=((x+3*y+7*z)%32)/32;
    }
    return data;
  }
  function cpu(data,out){
    for(let i=0,j=0;i<data.length;i+=4){
      const corner=Math.max(0,2-(data[i]-data[i+1]));
      const d=(data[i]+corner*corner*.125)*.625+data[i+2]*.375;
      const band=Math.max(0,Math.min(1,2-Math.abs(d)/3));
      out[j++]=d-.75*data[i+3]*band<=0?1:0;
    }
  }

  function webgl(){
    const gl=document.createElement('canvas').getContext('webgl2');
    if(!gl)return {untested:'WebGL2 unavailable'};
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    const adapter=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'undisclosed';
    const program=gl.createProgram();
    function attach(type,source){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,'#version 300 es\n'+source);
      gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program,shader);
      gl.deleteShader(shader);
    }
    attach(gl.VERTEX_SHADER,`
      void main(){
        vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
        gl_Position=vec4(p*2.0-1.0,0,1);
      }`);
    attach(gl.FRAGMENT_SHADER,`
      precision highp float;
      uniform highp sampler3D fields;
      uniform int layer;
      out highp uvec4 result;
      void main(){
        vec4 f=texelFetch(fields,ivec3(ivec2(gl_FragCoord.xy),layer),0);
        float c=max(0.0,2.0-(f.x-f.y));
        float d=(f.x+c*c*.125)*.625+f.z*.375;
        float band=clamp(2.0-abs(d)/3.0,0.0,1.0);
        result=uvec4(d-.75*f.w*band<=0.0?1u:0u,0u,0u,0u);
      }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const layer=gl.getUniformLocation(program,'layer');
    // Wait for completion without adding a timer clamp to each sample.
    async function sync(){
      const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
      gl.flush();
      const end=now()+5000;
      for(;;){
        await new Promise(resolve=>{
          const {port1,port2}=new MessageChannel();
          port1.onmessage=()=>{port1.close();port2.close();resolve();};
          port2.postMessage(0);
        });
        const status=gl.clientWaitSync(fence,0,0);
        if(status===gl.WAIT_FAILED||now()>end)throw Error('WebGL2 fence failed');
        if(status!==gl.TIMEOUT_EXPIRED)break;
      }
      gl.deleteSync(fence);
    }
    return {adapter,software:ext?software(adapter):null,prepare(n,data){
      const target=gl.TEXTURE_3D;
      function texture(format){
        const t=gl.createTexture();
        gl.bindTexture(target,t);
        gl.texStorage3D(target,1,format,n,n,n);
        gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
        gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
        return t;
      }
      const out=texture(gl.RGBA8UI),input=texture(gl.RGBA32F);
      const fb=gl.createFramebuffer(),pixels=new Uint8Array(4*n**3);
      gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
      gl.viewport(0,0,n,n);
      const slice=z=>gl.framebufferTextureLayer(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,out,0,z);
      slice(0);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Incomplete layered framebuffer');
      return {
        upload(){
          gl.texSubImage3D(target,0,0,0,0,n,n,n,gl.RGBA,gl.FLOAT,data);
          return sync();
        },
        run(){
          for(let z=0;z<n;z++){
            slice(z);gl.uniform1i(layer,z);gl.drawArrays(gl.TRIANGLES,0,3);
          }
          return sync();
        },
        read(){
          for(let z=0;z<n;z++){
            slice(z);
            gl.readPixels(0,0,n,n,gl.RGBA_INTEGER,gl.UNSIGNED_BYTE,pixels,z*n*n*4);
          }
          if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL2 error');
          return new Uint32Array(pixels.buffer);
        },
        close(){gl.deleteFramebuffer(fb);gl.deleteTexture(input);gl.deleteTexture(out);}
      };
    }};
  }

  async function webgpu(){
    if(!navigator.gpu)return {untested:'WebGPU unavailable'};
    const adapter=await navigator.gpu.requestAdapter();
    if(!adapter)return {untested:'No WebGPU adapter'};
    const {vendor,architecture,description,isFallbackAdapter}=adapter.info;
    const name=[vendor,architecture,description].filter(Boolean).join(' ');
    const device=await adapter.requestDevice(),queue=device.queue,B=GPUBufferUsage;
    const module=device.createShaderModule({code:`
      @group(0) @binding(0) var<storage,read> fields: array<vec4<f32>>;
      @group(0) @binding(1) var<storage,read_write> result: array<u32>;
      @compute @workgroup_size(128) fn main(@builtin(global_invocation_id) id: vec3<u32>){
        let f=fields[id.x];
        let c=max(0.0,2.0-(f.x-f.y));
        let d=(f.x+c*c*.125)*.625+f.z*.375;
        let band=clamp(2.0-abs(d)/3.0,0.0,1.0);
        result[id.x]=select(0u,1u,d-.75*f.w*band<=0.0);
      }`});
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}});
    return {adapter:name||'undisclosed',software:isFallbackAdapter||software(name),prepare(n,data){
      const size=4*n**3;
      const input=device.createBuffer({size:data.byteLength,usage:B.STORAGE|B.COPY_DST});
      const out=device.createBuffer({size,usage:B.STORAGE|B.COPY_SRC});
      const staging=device.createBuffer({size,usage:B.MAP_READ|B.COPY_DST});
      const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:[input,out].map((buffer,binding)=>({binding,resource:{buffer}}))});
      return {
        upload(){queue.writeBuffer(input,0,data);return queue.onSubmittedWorkDone();},
        run(){
          const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
          pass.setPipeline(pipeline);pass.setBindGroup(0,bind);
          pass.dispatchWorkgroups(n**3/128);pass.end();queue.submit([encoder.finish()]);
          return queue.onSubmittedWorkDone();
        },
        async read(){
          const encoder=device.createCommandEncoder();
          encoder.copyBufferToBuffer(out,0,staging,0,size);queue.submit([encoder.finish()]);
          await staging.mapAsync(GPUMapMode.READ);
          const pixels=new Uint32Array(staging.getMappedRange()).slice();
          staging.unmap();
          return pixels;
        },
        close(){input.destroy();out.destroy();staging.destroy();}
      };
    }};
  }

  const backends={WebGL2:webgl(),WebGPU:await webgpu()};
  const results={};
  for(const n of [64,128]){
    const data=fixture(n),ref=new Uint32Array(n**3),times=[];
    const row=results[n]={};
    cpu(data,ref);
    for(let i=0;i<5;i++){
      const start=now();cpu(data,ref);times.push(now()-start);
    }
    row.cpuMs=median(times);
    row.solid=ref.reduce((s,v)=>s+v,0);
    if(!row.solid||row.solid===n**3)throw Error('Degenerate test volume');
    for(const [name,{prepare,...details}] of Object.entries(backends)){
      row[name]=details;
      if(!prepare)continue;
      const job=prepare(n,data),upload=[],run=[],read=[];
      try{
        for(let i=-1;i<5;i++){
          const t=now();await job.upload();
          const u=now();await job.run();
          const r=now(),pixels=await job.read(),end=now();
          for(let j=0;j<ref.length;j++)if(pixels[j]!==ref[j])throw Error(name+' disagrees at '+n+'³ cell '+j);
          if(i>=0){upload.push(u-t);run.push(r-u);read.push(end-r);}
        }
      }finally{job.close();}
      Object.assign(details,{mismatches:0,uploadMs:median(upload),runMs:median(run),readMs:median(read)});
    }
  }
  return results;
}

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
  const page=await browser.newPage();
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Field comparison</title>'}));
  await page.goto('https://benchmark.invalid/');
  const results=await page.evaluate(compare);
  console.log(JSON.stringify({chromium:browser.version(),warmups:1,samples:5,summary:'median wall milliseconds',results},null,2));
}finally{await browser.close();}
