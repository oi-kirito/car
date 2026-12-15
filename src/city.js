import * as T from 'three'
import {track,point} from './track.js'
import {globals,atmosphere,canvasMap,rng} from './graphics.js'

const V=(...a)=>new T.Vector3(...a)
const glass=()=>new T.ShaderMaterial({
  uniforms:globals,
  vertexShader:`
    varying vec3 world,n;
    varying vec2 win;
    varying float id;
    void main(){
      n=normalize(mat3(instanceMatrix)*normal);
      world=(instanceMatrix*vec4(position,1.)).xyz;
      vec3 sz=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
      id=fract(sin(dot(instanceMatrix[3].xz,vec2(.34,2.37)))*431.3);
      win=uv*floor(vec2(abs(normal.x)>.5?sz.z:sz.x,sz.y)/vec2(1.45+id*.8,3.5));
      gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    }`,
  fragmentShader:atmosphere+`
    varying vec3 world,n;
    varying vec2 win;
    varying float id;
    void main(){
      vec3 view=world-cameraPosition;
      vec3 dir=reflect(normalize(view),n);
      float fade=smoothstep(190.,850.,length(view));
      vec2 grid=fract(win);
      float office=noise(floor(win)+floor(id*319.)+.5);
      float floorLight=noise(vec2(floor(win.y),id*237.));
      float vert=step(.91,grid.x);
      float bar=step(id>.55?.82:.945,grid.y);
      float band=step(.9,fract(win.y/6.));
      float lit=step(.79,office*.7+floorLight*.4);
      vec3 tint=mix(vec3(.029,.059,.109),vec3(.153,.136,.181),id);
      tint*=.44+.55*smoothstep(.0,66.,world.y);
      vec3 reflection=mix(vec3(.47,.213,.16),vec3(.051,.097,.182),smoothstep(.02,.32,dir.y));
      float angle=pow(max(0.,dot(dir,sun)),13.);
      reflection+=vec3(2.,.64,.13)*angle;
      reflection*=smoothstep(.0,.33,dir.y+id*.06+.035*noise(dir.xz*27.));
      vec3 pane=tint+reflection*(.65+office*.35);
      pane*=.59+.45*office;
      float blinds=1.-step(.64,grid.y)*step(.53,office);
      pane+=mix(vec3(.66,.79,1.),vec3(1.8,.87,.32),floorLight)*lit*(.44+.56*blinds);
      pane*=.45+.55*smoothstep(0.,.18,grid.y);
      vec3 stone=tint*.96+vec3(.32,.136,.067)*max(0.,dot(n,sun));
      vec3 c=mix(pane,stone,max(vert,bar));
      if(id>.68)c=mix(c,stone*1.7,band);
      if(id<.33)c+=vec3(.044,.104,.16)*step(.91,fract(win.x*.25));
      if(world.y<5.3) {
        vec2 shopUV=vec2(win.x*.45,world.y*.24);
        float door=step(.054,fract(shopUV.x))*step(.07,shopUV.y)*step(shopUV.y,.94);
        float light=noise(vec2(floor(shopUV.x)+.5,id*234.));
        vec3 shop=mix(vec3(.025,.068,.13),vec3(.7,.286,.101),light*light);
        float glow=exp(-abs(shopUV.y-.91)*8.)+.17*step(.83,fract(win.x*2.));
        c=mix(stone*.65,shop*(.48+glow*4.)+pane*.25,door);
      }
      if(abs(n.y)>.5)c=stone;
      c=mix(c,tint+reflection*.55,fade*.63);
      c*=.42+.58*smoothstep(-1.,33.,world.y);
      c*=.75+.33*max(0.,dot(n,sun));
      gl_FragColor=vec4(haze(c,view),1.);
    }`
})

function palmCrown(random){
  const map=canvasMap(256,512,(c,w,h)=>{
    c.fillStyle='#485537'
    c.fillRect(125,0,6,510)
    for(let i=0;i<75;i++){
      const y=i*6.65
      const size=Math.sin(Math.PI*(.11+.89*i/75))**.45
      for(const t of [-1,1]){
        const x=t*(82+random()*44)*size
        const v=10+random()*65+52*i/75
        c.beginPath()
        c.moveTo(128,y)
        c.quadraticCurveTo(128+x*.63,y+4,128+x,y+v)
        c.quadraticCurveTo(128+x*.5,y+8,128,y+6)
        c.fillStyle=['#345039','#415f3a','#243731','#495636','#686634'][Math.floor(random()*5)]
        c.fill()
      }
    }
  })
  const pos=[],uv=[],indices=[]
  for(let i=0;i<17;i++){
    const a=i*2.4, w=.48+random()*.24,len=3.3+random()*2.8, slope=i/16*5.8-2.2
    for(let j=0;j<=8;j++){
      const t=j/8,r=len*t*(1.03-.22*t*t)
      for(let k=-1;k<=1;k++){
        const x=w*k*(.22+.78*Math.sin(Math.PI*t)**.4), z=r
        pos.push(x*Math.cos(a)-z*Math.sin(a),slope*t+Math.sin(t*Math.PI)*1.35-.79*Math.abs(x),x*Math.sin(a)+z*Math.cos(a))
        uv.push((k+1)/2,1-t)
        const n=pos.length/3-1
        if(k<1&&j<8)indices.push(n,n+3,n+1,n+1,n+3,n+4)
      }
    }
  }
  const geom=new T.BufferGeometry()
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geom.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geom.setIndex(indices)
  geom.computeVertexNormals()
  return [geom,new T.MeshLambertMaterial({map,alphaTest:.26,side:T.DoubleSide})]
}

export function city(scene) {
  const rand=rng(147), pick=a=>a[Math.floor(rand()*a.length)]
  const solid=new T.MeshLambertMaterial()
  const bright=new T.MeshBasicMaterial()
  const facade=glass()
  const cube=new T.BoxGeometry(1,1,1)
  const data=new Map()
  const up=V(0,1,0)
  function add(geo,mat,p,size,rot,color){
    if(!data.has(mat)) data.set(mat,new Map())
    const key=geo.id+':'+Math.floor(p.x/440)+':'+Math.floor(p.z/440)
    const buckets=data.get(mat)
    if(!buckets.has(key))buckets.set(key,{geo,items:[]})
    const q=typeof rot==='number'?new T.Quaternion().setFromAxisAngle(up,rot):rot
    buckets.get(key).items.push([new T.Matrix4().compose(p,q,size),color])
  }
  const box=(p,x,y,z,yaw,color,mat=solid)=>add(cube,mat,p,V(x,y,z),yaw,color)
  function beam(a,b,w,color,mat=solid,depth=w,geo=cube){
    const v=b.clone().sub(a)
    add(geo,mat,a.clone().lerp(b,.5),V(w,v.length(),depth),new T.Quaternion().setFromUnitVectors(up,v.normalize()),color)
  }
  const amber=new T.Color(4,1.12,.22), white=new T.Color(3,2.1,1.36), red=new T.Color(4,.024,.011)
  const mint=new T.Color(.12,1.57,2.5)
  const samples=Array.from({length:406},(_,i)=>point(i*track.length/406))
  const lots=[]
  function tower(x,z,w,h,b=w,yaw=0,force=false) {
    if(!force&&samples.some(p=>Math.hypot(p.x-x,p.z-z)<Math.max(w,b)*.69+17))return
    if(!force&&lots.some(([a,c,r])=>Math.abs(a-x)<(w+r)*.51&&Math.abs(c-z)<(b+r)*.51))return
    lots.push([x,z,w])
    const part=(height,sw,sh,sd,color,mat)=>box(V(x,height,z),sw,sh,sd,yaw,color,mat)
    const angle=Math.atan2(x-2,-z-46)
    if(angle>.558&&angle<1.19) h=Math.min(h,Math.hypot(x-2,z+46)*(.044+.19*Math.abs(angle-.859))*(.52+.48*Math.sin(x)**2))
    if(x>0 && x<275 && z<-260 && z>-470)h*=.50
    const style=rand()
    part(h*.5-2,w,h+4,b,0xffffff,facade)
    const lit=pick([amber,white,mint,red])
    const band=pick([0x222537,0x252735,0x625566,0x84737b])
    part(h,w+.45,.94,b+.45,band)
    if(style>.54||h>120){
      part(h-.7,w+.61,.27,b+.61,lit,bright)
      part(h*1.05,w*.76,h*.1,b*.83,0xffffff,facade)
      part(h*1.10,w*.77,.83,b*.85,band)
      if(style>.78||h>130) {
        part(h*1.12,w*.49,h*.053,b*.55,band)
        part(h*1.2,.51,h*.15,.51,band)
        part(h*1.276,.84,.84,.84,red,bright)
      }
    } else part(h+1.6,w*.47,3.2,b*.41,band)
    if(style<.25){
      for(let y=5;y<h;y+=5)part(y,w+.9,.51,b+.9,band)
    }
    if(style>.61) for(const t of [-1,1]){
      const dx=t*(w/2+.03)
      for(const f of [-.47,0,.47])box(V(x+dx*Math.cos(yaw)+b*f*Math.sin(yaw),h*.55,z-dx*Math.sin(yaw)+b*f*Math.cos(yaw)),.34,h*.89,.74,yaw,band)
      box(V(x+dx*Math.cos(yaw)+b*.5*Math.sin(yaw),h*.57,z-dx*Math.sin(yaw)+b*.5*Math.cos(yaw)),.24,h*.79,.24,yaw,lit,bright)
    }
    part(1.4,w+1,9,b+1,0xffffff,facade)
    part(5.4,w+1.2,.29,b+1.2,lit,bright)
  }
  // The peninsula faces the start straight. Keep an open channel for the setting sun.
  for(const spec of [[74,-318,43,130],[120,-345,28,181],[166,-353,38,97],[202,-366,34,125],[246,-383,32,66],[21,-310,31,94],[-30,-394,37,124],[320,-429,31,77]]) tower(...spec)
  for(let i=0;i<1800;i++){
    const x=rand()*1470-505,z=rand()*1420-926
    if(x>4&&x<677&&z<246&&z>-286)continue
    if(x>272&&x<669&&z<-285&&z>-447)continue
    const w=15+rand()*36,h=16+rand()**2*139
    tower(x,z,w,h,17+rand()*26,rand()>.6?.26:0)
  }
  for(let s=0;s<track.length;s+=39){
    if(s>1640&&s<2290)continue
    for(const sign of [-1,1]){
      if((s<260||s>2970)&&sign===1)continue
      if(rand()<.3)continue
      const p=point(s,sign*(33+rand()*5))
      tower(p.x,p.z,21,12+rand()**2*61,26,track.at(s).yaw)
    }
  }
  // Stepped crowns and slender spires give the waterfront its silhouette.
  for(const [x,z,w,h] of [[168,-302,21,65],[210,-346,28,74],[234,-388,13,62],[255,-372,19,49],[202,-308,14,32],[707,-518,43,86],[765,-492,39,129],[757,-422,31,71]]){
    for(let i=0;i<4;i++){
      const y=h*(1+i*.069),size=w*(1-i*.21)
      box(V(x,i===0?y/2-2:y-h*.038,z),size,i===0?h+4:h*.078,size,.28,0xffffff,facade)
      box(V(x,y,z),size+.25,.32,size+.25,.28,i%2===0?white:amber,bright)
    }
    for(const t of [-1,1])box(V(x+t*w*.41,h*.53,z+w*.32),.42,h*.95,.44,0,white,bright)
    if(h>60){
      box(V(x,h*1.32,z),.33,h*.24,.33,0,0x302d37)
      box(V(x,h*1.44,z),.68,.68,.68,0,red,bright)
    }
  }
  for(const [x,z,w,d] of [[-422,-100,816,1850],[262,-715,740,682],[995,-20,636,1600],[267,560,820,628],[107,-355,318,127]]){
    box(V(x,-2.2,z),w,3.35,d,0,0x373348)
  }

  const [leaves,leafMat]=palmCrown(rand)
  const trunk=new T.CylinderGeometry(.55,1,1,8)
  function palm(p,h){
    const crown=p.clone().add(V(rand()*2-1,h,rand()*2-1))
    beam(p,crown,.26,0x503639,solid,.26,trunk)
    const size=h/10
    add(leaves,leafMat,crown,V(size,size,size),rand()*6.28,0xffffff)
  }
  for(let s=7;s<track.length;s+=16+rand()*8){
    if(s>1750&&s<2260)continue
    for(const t of [-1,1]) {
      if(t===1&&s<207)continue
      if(rand()<.23)continue
      palm(point(s,t*(12.4+rand()*2)),7+rand()*5.5)
    }
  }
  for(const [s,h] of [[31,11],[43,11],[76,9.5],[111,11],[126,8],[145,10],[164,7],[190,9]])palm(point(s,13),h)
  const iron=0x242738
  for(let s=13;s<track.length;s+=34){
    for(const t of [-1,1]){
      if(t===1&&s<198) continue
      const yaw=track.at(s).yaw
      const on=(d,y)=>point(s,d*t,y)
      const ht=8.3
      beam(on(11.56,0),on(11.56,ht-1.8),.16,iron)
      beam(on(11.56,ht-1.84),on(10.51,ht-.34),.15,iron)
      beam(on(10.51,ht-.34),on(8.26,ht),.154,iron)
      box(on(8.22,ht),1.77,.13,.41,yaw,iron)
      box(on(8.22,ht-.09),1.58,.07,.34,yaw,white,bright)
      box(on(11.56,.55),.33,1.1,.33,yaw,iron)
    }
  }
  // The suspension bridge
  const cable=0x762f36, steel=0xb34230
  for(const t of [-1,1]) {
    const edge=(s,y)=>point(s,t*12,y)
    for(const s of [1870,2130]){
      beam(edge(s,-15),edge(s,64),3.2,steel,solid,4.3)
      beam(point(s,0,53),edge(s,53),3.1,steel)
      beam(point(s,0,26),edge(s,26),2.6,steel)
      beam(point(s,0,53),edge(s,28),1,steel)
      beam(point(s,0,26),edge(s,51),1,steel)
      beam(edge(s,64),edge(s,65),.55,red,bright)
      beam(point(s,t*10.3,2),point(s,t*10.3,63),.12,amber,bright)
    }
    const high=s=>s<1870?3+(s-1770)*.61:s>2130?64-(s-2130)*.61:9+55*((s-2000)/130)**2
    for(let s=1770;s<2230;s+=5){
      beam(edge(s,high(s)),edge(s+5,high(s+5)),.59,cable)
      if(s%10===0){
        beam(edge(s,high(s)),edge(s,.4),.123,steel)
        box(edge(s,high(s)+.38),.4,.4,.4,0,white,bright)
      }
      beam(edge(s,-1.2),edge(s+5,-1.2),2.35,steel)
    }
  }

  // Racing signs and illuminated corner arrows
  const sign=(w,h,draw)=>new T.MeshBasicMaterial({map:canvasMap(w,h,draw),side:T.DoubleSide})
  const plane=new T.PlaneGeometry()
  const board=(s,d,y,w,h,rot,mat)=>add(plane,mat,point(s,d,y),V(w,h,1),track.at(s).yaw+rot,0xffffff)
  const arrows=[-1,1].map(t=>sign(256,128,(c,w,h)=>{
    c.fillStyle='#131520';c.fillRect(0,0,w,h)
    c.fillStyle='#ffca18'
    if(t<0){c.translate(w,0);c.scale(-1,1)}
    for(let x=0;x<252;x+=84){
      c.beginPath()
      for(const [u,v] of [[3,5],[47,5],[83,64],[47,123],[3,123],[39,64]])c.lineTo(x+u,v)
      c.fill()
    }
  }))
  for(let s=0;s<track.length;s+=9){
    const k=track.at(s).k
    if(Math.abs(k)<.0072)continue
    const side=Math.sign(k)
    board(s,side*11.9,1.82,4.73,1.96,-side*1.12,arrows[k>0?0:1])
  }
  const banner=(label,bg,ink)=>sign(1024,128,(c,w,h)=>{
    c.fillStyle=bg;c.fillRect(0,0,w,h);c.fillStyle=ink
    c.font='italic 900 101px Arial';c.textAlign='center'
    c.fillText(label,512,100)
    for(const x of [0,38,76,114,892,930,968,1006]){
      c.beginPath()
      for(const [u,v] of [[-29,128],[19,0],[40,0],[-8,128]]) c.lineTo(x+u,v)
      c.fill()
    }
  })
  const signs=[banner('APEX  RUSH','#12131c','#ffcc12'),banner('V O L T A','#d52d27','#fff'),banner('S U R G E','#153b5c','#60efff'),banner('N I T R O','#ffcb1c','#151520')]
  for(let s=0;s<track.length;s+=24){
    if(s<210||s>3140||Math.abs(track.at(s).k)>.006||rand()<.51)continue
    const side=pick([-1,1]),sign=pick(signs)
    for(let i=0;i<2;i++)board(s+10*i,side*10.94,1.44,9.85,1.25,-side*Math.PI/2,sign)
  }
  for(const [s,id] of [[0,0],[690,1],[1260,2],[1760,3],[2460,0],[2890,1]]){
    for(const t of [-1,1]) beam(point(s,t*11.5),point(s,t*11.5,8.6),.68,iron)
    box(point(s,0,7.32),24,2.7,1,track.at(s).yaw,iron)
    board(s-.54,0,7.33,23.94,2.55,0,signs[id])
    box(point(s,0,5.94),23.9,.095,1,track.at(s).yaw,id===0?amber:mint,bright)
    for(let d=-8;d<=8;d+=4)box(point(s-.54,d,5.73),1.37,.19,.26,track.at(s).yaw,white,bright)
  }
  for(const [mat,buckets] of data) for(const {geo,items} of buckets.values()){
    const mesh=new T.InstancedMesh(geo,mat,items.length)
    items.forEach(([matrix,color],i)=>{
      mesh.setMatrixAt(i,matrix)
      if(mat!==facade)mesh.setColorAt(i,color?.isColor?color:new T.Color(color))
    })
    scene.add(mesh)
  }
}
