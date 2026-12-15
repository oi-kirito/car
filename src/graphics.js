import * as T from 'three'

export function rng(seed) {
  return () => ((seed = Math.imul(seed,1664525) + 1013904223 >>> 0)/4294967296)
}
export function canvasMap(w,h,draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'),w,h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

export const sun = new T.Vector3(.755,.17,-.656).normalize()
const rand = rng(323)
const noise = new T.DataTexture(Uint8Array.from({length:256*256},()=>rand()*256),256,256,T.RedFormat)
noise.wrapS = noise.wrapT = T.RepeatWrapping
noise.magFilter = noise.minFilter = T.LinearFilter
noise.needsUpdate = true
export const globals = {
  noiseMap:{value:noise}, sun:{value:sun}, clock:{value:0},
  mirror:{value:null}, mirrorVP:{value:new T.Matrix4()},
  sunDepth:{value:null}, sunVP:{value:new T.Matrix4()}
}
export const sunShadow=`
  uniform sampler2D sunDepth;
  uniform mat4 sunVP;
  float sunlight(vec3 pos) {
    vec3 q=(sunVP*vec4(pos,1.)).xyz*.5+.5;
    vec2 delta=abs(q.xy-.5);
    float fade=smoothstep(.35,.48,max(delta.x,delta.y));
    if(fade>=1.)return 1.;
    float lit=0.;
    for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
      lit+=step(q.z-.00031,textureLod(sunDepth,q.xy+vec2(float(i),float(j))/1536.,0.).r);
    }
    return mix(lit/9.,1.,fade);
  }
`
export const atmosphere = `
  uniform vec3 sun;
  uniform sampler2D noiseMap;
  uniform float clock;
  float noise(vec2 p){return texture2D(noiseMap,p/256.).x;}
  float fbm(vec2 p){
    float f=0.; float a=.51;
    for(int i=0;i<6;i++){
      f+=a*noise(p); p=mat2(1.76,1.02,-1.02,1.76)*p+14.2; a*=.5;
    }
    return f;
  }
  vec3 haze(vec3 col,vec3 dp){
    float d=length(dp);
    float towards=pow(max(0.,dot(normalize(dp),sun)),15.);
    vec3 tint=mix(vec3(.232,.215,.365),vec3(.94,.33,.174),towards);
    return mix(col,tint,1.-exp(-d*.00132));
  }
`
export function scenery(scene) {
  const sky = new T.Mesh(new T.SphereGeometry(1850,44,24), new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, uniforms:globals,
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
    fragmentShader:atmosphere+`
      varying vec3 ray;
      void main(){
        vec3 d=normalize(ray);
        float h=max(.0,d.y);
        float r=length(sun-d);
        float glow=exp(-2.7*r);
        vec3 top=mix(vec3(.038,.132,.373),vec3(.02,.067,.221),smoothstep(.33,1.,h));
        vec3 lower=mix(vec3(.94,.286,.229),vec3(1.5,.56,.163),glow);
        vec3 sky=mix(lower,top,1.-exp(-h*6.2));
        sky+=vec3(.45,.13,.07)*exp(-h*13.);
        vec2 uv=d.xz/(h+.034)*vec2(1.4,2.7);
        uv.x+=clock*.003;
        float n=fbm(uv);
        float clouds=fbm(uv*2.+n*1.8);
        float cover=smoothstep(.43,.72,clouds*.56+n*.44)*smoothstep(0.,.09,h);
        vec3 cloud=mix(vec3(1.53,.622,.337),vec3(.25,.17,.31),smoothstep(.42,.74,n+h*.16));
        sky=mix(sky,cloud+vec3(.48,.16,.068)*glow,cover*.91);
        sky+=vec3(1.62,.4,.087)*glow*glow;
        sky+=vec3(2.9,1.4,.37)*exp(-r*19.);
        sky+=vec3(7.,6.,3.)*(1.-smoothstep(.044,.046,r));
        gl_FragColor=vec4(sky,1.);
      }`
  }))
  sky.frustumCulled=false
  sky.renderOrder=50
  scene.add(sky)
  const sea=new T.Mesh(new T.PlaneGeometry(3400,3400),new T.ShaderMaterial({
    uniforms:globals,
    vertexShader:`
      varying vec3 world;
      void main(){
        world=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:atmosphere+`
      varying vec3 world;
      void main(){
        vec2 p=world.xz*vec2(.4,2.);
        float n=noise(p+clock*.25)+noise(p*2.-clock*.47)*.5+noise(p*4.+clock*.2)*.25;
        vec3 v=normalize(world-cameraPosition);
        float glint=pow(max(dot(reflect(v,normalize(vec3(.04*(n-.87),1.,(n-.87)*.31))),sun),0.),190.);
        vec3 c=mix(vec3(.018,.075,.133),vec3(.15,.25,.32),n*.57)+vec3(3.,1.32,.42)*glint;
        gl_FragColor=vec4(haze(c,world-cameraPosition),1.);
      }`
  }))
  sea.rotation.x=-Math.PI/2
  sea.position.y=-2.1
  scene.add(sea)
  scene.fog=new T.FogExp2(0xefaa97,.00192)
  const light=new T.DirectionalLight(0xffd399,3.12)
  light.position.copy(sun).multiplyScalar(120)
  const rim=new T.DirectionalLight(0xffefff,1.88)
  rim.position.set(-4,3,2.3)
  scene.add(new T.HemisphereLight(0xffecff,0xb07f90,1.18),light,rim)
  return sea
}

// HDR camera, wet-road reflection, and two low-resolution glow passes.
export function graphics() {
  const renderer=new T.WebGLRenderer({powerPreference:'high-performance', antialias:false})
  document.body.prepend(renderer.domElement)
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(56,1,.09,2150)
  const sea=scenery(scene)
  const mirrorCamera=new T.PerspectiveCamera()
  const shadowCamera=new T.OrthographicCamera(-38,38,29,-29,1,500)
  const shadows=new T.WebGLRenderTarget(1536,1536,{depthTexture:new T.DepthTexture(1536,1536)})
  const caster=new T.MeshBasicMaterial({colorWrite:false,side:T.DoubleSide})
  globals.sunDepth.value=shadows.depthTexture
  const target=(depthBuffer=true,samples=0)=> new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,depthBuffer,samples})
  const reflection=target(), frame=target(true,4), small=target(false), bloom=target(false)
  globals.mirror.value=reflection.texture
  const uniforms={
    frame:{value:frame.texture}, source:{value:small.texture}, glow:{value:bloom.texture},
    stepUV:{value:new T.Vector2()}, speed:{value:0}, boost:{value:0},
    clock:globals.clock
  }
  const quad=new T.Mesh(new T.PlaneGeometry(2,2))
  quad.frustumCulled=false
  const pass=fragmentShader=>new T.ShaderMaterial({uniforms,
    vertexShader:'varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:'varying vec2 uv0; uniform sampler2D frame,source,glow; uniform vec2 stepUV; uniform float speed,boost,clock;\n'+fragmentShader,
    depthTest:false,depthWrite:false})
  const blur=pass(`
    void main(){
      vec3 c=vec3(0.);
      for(int i=-6;i<=6;i++){
        vec3 s=min(texture2D(source,uv0+float(i)*stepUV).rgb,vec3(7.));
        if(stepUV.x>0.) s=max(s-.68,0.);
        c+=s*exp(-float(i*i)*.055)*.14;
      }
      gl_FragColor=vec4(c,1.);
    }`)
  const composite=pass(`
    void main(){
      vec2 p=uv0-.5;
      float edge=dot(p,p);
      vec3 c=texture2D(frame,uv0).rgb;
      if(speed>.01){
        vec2 dir=p*edge*(speed*.009+boost*.013);
        for(int i=1;i<9;i++) c+=texture2D(frame,uv0-dir*float(i)).rgb;
        c/=9.;
      }
      c+=texture2D(glow,uv0).rgb*.255;
      c*=1.05-.74*edge;
      c=mix(c,vec3(dot(c,vec3(.21,.72,.07))),-.085);
      c=max(vec3(0.),c-.004);
      vec3 high=max(vec3(0.),c-.62);
      c=min(c,vec3(.62))+.38*(1.-exp(-high*2.45));
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      gl_FragColor.rgb+=(grain-.5)/190.;
    }`)
  function resize(scale=1) {
    const ratio=Math.min(window.devicePixelRatio,1.75,Math.sqrt(2700000/(innerWidth*innerHeight)))*scale
    const w=Math.round(innerWidth*ratio), h=Math.round(innerHeight*ratio)
    renderer.setSize(w,h,false)
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
    frame.setSize(w,h)
    reflection.setSize(Math.ceil(w*.52),Math.ceil(h*.52))
    for(const rt of [small,bloom]) rt.setSize(Math.ceil(w/4),Math.ceil(h/4))
  }
  function capture(p) {
    const env=new T.WebGLCubeRenderTarget(256,{type:T.HalfFloatType, generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
    const cube=new T.CubeCamera(.1,2150,env)
    cube.position.copy(p)
    const strip=new T.Mesh(new T.BoxGeometry(.15,2.1,27),new T.MeshBasicMaterial({color:new T.Color(4,3.6,3.1)}))
    strip.position.copy(p).add(new T.Vector3(-9,3.15,-7))
    scene.add(strip)
    cube.update(renderer,scene)
    scene.remove(strip)
    strip.geometry.dispose()
    strip.material.dispose()
    scene.environment=env.texture
    scene.environmentIntensity=.92
  }
  function draw(time,center,speed,boost,ground) {
    globals.clock.value=time
    uniforms.boost.value=boost
    uniforms.speed.value=T.MathUtils.smoothstep(speed,29,93)
    const m=mirrorCamera
    m.copy(camera)
    m.position.y=2*(center.y-.013)-camera.position.y
    m.quaternion.x*=-1
    m.quaternion.z*=-1
    m.projectionMatrix.elements[9]*=-1
    m.updateMatrixWorld()
    globals.mirrorVP.value.multiplyMatrices(m.projectionMatrix,m.matrixWorldInverse)
    sea.visible=ground.visible=false
    shadowCamera.position.copy(center).addScaledVector(sun,320)
    shadowCamera.position.y+=57
    shadowCamera.lookAt(center)
    shadowCamera.updateMatrixWorld()
    globals.sunVP.value.multiplyMatrices(shadowCamera.projectionMatrix,shadowCamera.matrixWorldInverse)
    scene.overrideMaterial=caster
    renderer.setRenderTarget(shadows)
    renderer.render(scene,shadowCamera)
    scene.overrideMaterial=null
    renderer.setRenderTarget(reflection)
    renderer.render(scene,m)
    sea.visible=ground.visible=true
    renderer.setRenderTarget(frame)
    renderer.render(scene,camera)
    quad.material=blur
    uniforms.source.value=frame.texture
    uniforms.stepUV.value.set(1/small.width,0)
    renderer.setRenderTarget(small)
    renderer.render(quad,camera)
    uniforms.source.value=small.texture
    uniforms.stepUV.value.set(0,1/small.height)
    renderer.setRenderTarget(bloom)
    renderer.render(quad,camera)
    quad.material=composite
    renderer.setRenderTarget(null)
    renderer.render(quad,camera)
  }
  resize()
  return {scene,camera,resize,capture,draw,renderer}
}
