import * as T from 'three'
import {track,point} from './track.js'
import {globals,atmosphere,canvasMap,rng,sunShadow} from './graphics.js'

function asphaltMap() {
  const r=rng(139)
  const tex=canvasMap(1024,1024,(ctx,w,h)=>{
    const img=ctx.createImageData(w,h)
    const data=img.data
    for(let i=0; i<data.length; i+=4){
      const grit=(r()+r()+r())*85
      data[i]=grit; data[i+1]=r()*255; data[i+2]=r()*255; data[i+3]=255
    }
    ctx.putImageData(img,0,0)
    for(let i=0;i<27;i++){
      let x=r()*w,y=r()*h,a=r()*6
      ctx.beginPath()
      ctx.moveTo(x,y)
      for(let j=0;j<36;j++){
        a+=(r()-.5)*1.7
        ctx.lineTo(x+=Math.cos(a)*4,y+=Math.sin(a)*4)
      }
      ctx.lineWidth=r()*2+.45
      ctx.strokeStyle='rgba(22,32,43,.47)'
      ctx.stroke()
    }
  })
  tex.colorSpace=T.NoColorSpace
  tex.wrapS=tex.wrapT=T.RepeatWrapping
  return tex
}

function asphalt() {
  return new T.ShaderMaterial({
    uniforms:{...globals,grit:{value:asphaltMap()}},
    vertexShader:`
      varying vec3 world;
      varying vec2 road;
      void main(){
        road=uv; world=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader:atmosphere+sunShadow+`
      uniform sampler2D mirror,grit;
      uniform mat4 mirrorVP;
      varying vec3 world;
      varying vec2 road;
      float line(float x,float width){
        float aa=fwidth(x)*.66;
        return 1.-smoothstep(width-aa,width+aa,abs(x));
      }
      void main(){
        float s=road.y,d=abs(road.x);
        vec3 V=world-cameraPosition;
        float dist=length(V);
        vec3 gravel=texture2D(grit,road/7.).rgb-.5;
        float detail=texture2D(grit,road/1.86).r-.5;
        float ripples=noise(road*vec2(9.,17.))-.5;
        float stains=fbm(road*vec2(.67,.25));
        float wet=smoothstep(.38,.69,stains+ripples*.062);
        float lane=line(d-4.85,.088)*step(mod(s,8.),3.82);
        float white=max(lane,line(d-9.75,.115));
        float gold=line(d-.175,.063);
        float finish=max(1.-step(1.35,s),1.-step(1.35,${track.length.toFixed(4)}-s));
        float checker=step(.5,fract(floor(s/.66)*.5+floor(road.x/.66)*.5));
        white=max(white,checker*finish);
        float paint=max(white,gold)*clamp(.88+gravel.r*.79+detail*.26,0.,1.);
        float skid=sin(road.x*1.29+sin(s*.076)*.55);
        float wear=smoothstep(.27,.78,abs(skid));
        vec3 base=mix(vec3(.077,.084,.117),vec3(.033,.038,.055),wet)*(.72+wear*.19+stains*.27);
        base=mix(base,mix(vec3(.88,.41,.035),vec3(.76,.72,.7),white),paint);
        base*=1.+gravel.r*1.5+detail*.75+ripples*.28;
        vec4 proj=mirrorVP*vec4(world,1.);
        vec2 uv=proj.xy/proj.w*.5+.5;
        vec2 distortion=(gravel.gb+vec2(detail,ripples)*.55)*vec2(.012,.069);
        uv+=distortion*(1.17-wet*.55)*min(1.,16./dist);
        vec3 image=texture2D(mirror,clamp(uv,.002,.998)).rgb;
        float grazing=1.-max(.0,-normalize(V).y);
        float reflection=(.048+.27*wet+.14*pow(grazing,4.))*(1.-paint*.73);
        vec3 color=mix(base,min(image,vec3(4.,3.,1.9)),reflection*(1.+detail*.5+gravel.r*.55));
        color*=mix(vec3(.59,.69,.85),vec3(1.11,1.02,.94),sunlight(world));
        color*=1.-.49*smoothstep(8.6,10.7,d);
        gl_FragColor=vec4(haze(color,V),1.);
      }`
  })
}

// Sweep profiles across samples so barriers, kerbs and stripe textures follow the banking.
export function roadway(scene) {
  const ground=new T.Group()
  scene.add(ground)
  const count=Math.ceil(track.length/1.9)
  function strip(parent,pts,mat){
    const pos=[],uv=[],idx=[],n=pts.length
    for(let i=0;i<=count;i++) {
      const s=i/count*track.length
      for(let j=0;j<n;j++) {
        const [d,h]=pts[j],p=point(s,d,h)
        pos.push(...p)
        uv.push(d,s)
        const a=i*n+j
        if(i<count && j<n-1) idx.push(a,a+1,a+n,a+1,a+n+1,a+n)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(idx)
    if(mat.isMeshLambertMaterial) g.computeVertexNormals()
    parent.add(new T.Mesh(g,mat))
  }
  const solid=color=>new T.MeshLambertMaterial({color,side:T.DoubleSide})
  strip(ground,[[-10.55,0],[10.55,0]],asphalt())
  const barrier=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:globals,
    vertexShader:`varying vec3 v; varying float m;
      void main(){v=position; m=uv.y;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,
    fragmentShader:atmosphere+`
      varying vec3 v; varying float m;
      void main(){
        float panel=step(mod(m,4.),.042);
        float n=noise(vec2(m*1.5,v.y*2.));
        vec3 c=vec3(.184,.17,.183)*(.72+n*.5)*(1.-.64*panel);
        gl_FragColor=vec4(haze(c,v-cameraPosition),1.);
      }`
  })
  for(const t of [-1,1]){
    strip(ground,[[10.5*t,.07],[15.8*t,.07],[15.8*t,-3]],solid(0x605661))
    strip(scene,[[10.5*t,-.01],[10.53*t,.23],[10.74*t,.5],[10.74*t,.77]],barrier)
    strip(scene,[[10.74*t,.77],[11.11*t,.77],[11.11*t,0]],solid(0xd6b99f))
    strip(scene,[[10.726*t,.565],[10.726*t,.68]],solid(0x353748))
    strip(scene,[[10.715*t,.694],[10.715*t,.74]],new T.MeshBasicMaterial({color:new T.Color(1.88,.46,.07),side:T.DoubleSide}))
  }
  return ground
}
