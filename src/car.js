import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {globals,sunShadow} from './graphics.js'

const V = (x,y,z) => new THREE.Vector3(x,y,z)
const mix = THREE.MathUtils.lerp
const tau = Math.PI * 2
const axle = 1.39

function paintedTexture(w,h,draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'))
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

let plate, flare, grille, flame
function textures() {
  if (plate) return
  plate = paintedTexture(384,128,c => {
    c.fillStyle = '#e8e6d9'
    c.fillRect(0,0,384,128)
    c.fillStyle = '#202026'
    c.textAlign = 'center'
    c.font = 'bold 21px Arial'
    c.fillText('C O A S T A L   •   G T',192,26)
    c.font = 'italic 900 94px Arial'
    c.fillText('APEX',186,111)
    for (let x of [19,365]) {
      c.beginPath()
      c.arc(x,65,6,0,tau)
      c.fill()
    }
  })
  flare = paintedTexture(128,128,c => {
    const g = c.createRadialGradient(64,64,0,64,64,64)
    for (const [t,a] of [[0,1],[.12,.7],[.33,.3],[.6,.1],[1,0]])
      g.addColorStop(t,'rgba(255,255,255,'+a+')')
    c.fillStyle = g
    c.fillRect(0,0,128,128)
  })
  flame = paintedTexture(256,128,c => {
    for(let x=0;x<256;x++){
      const end=115+11*Math.cos(x*.49)+9*Math.sin(x*.88)
      const g=c.createLinearGradient(0,127,0,127-end)
      g.addColorStop(0,'#edffff')
      g.addColorStop(.11,'#6eeaff')
      g.addColorStop(.34,'#0788ffc7')
      g.addColorStop(.56,'#5241ffa0')
      g.addColorStop(.79,'#e856fd44')
      g.addColorStop(1,'#ff6b4300')
      c.fillStyle=g
      c.fillRect(x,0,1,128)
    }
  })
  grille = paintedTexture(1024,192,c => {
    c.fillStyle = '#08090e'
    c.fillRect(0,0,1024,192)
    c.strokeStyle = '#30303a'
    c.lineWidth = 1.25
    for(let j=0;j<18;j++) for(let i=0;i<70;i++){
      c.beginPath()
      for(let k=0;k<6;k++) c.lineTo(i*16+(j%2)*8+8*Math.cos(tau*k/6+Math.PI/6),j*12+7*Math.sin(tau*k/6+Math.PI/6))
      c.closePath()
      c.stroke()
    }
  })
}

export function createCar(color=0xffb300, detailed=true) {
  if (detailed) textures()
  const car = new THREE.Group()
  const finish = (color,roughness=.4,metalness=.55,opts={}) =>
    new THREE.MeshStandardMaterial({color,metalness,roughness,side:THREE.DoubleSide,...opts})
  const unlit = (color,opts={}) =>
    new THREE.MeshBasicMaterial({color,toneMapped:false,side:THREE.DoubleSide,...opts})
  const paint = detailed ? new THREE.MeshPhysicalMaterial({
    color,roughness:.23,metalness:.41,clearcoat:1,clearcoatRoughness:.095,side:THREE.DoubleSide
  }) : finish(color,.26,.36)
  const glass = finish(0x10182a,.105,.57,{envMapIntensity:1.12})
  const carbon = finish(0x191923,.425,.56)
  // Shade the lower body and soften bright reflections in the city's shadows.
  for(const mat of [paint,glass,carbon])mat.onBeforeCompile=shader=>{
    shader.uniforms.sunDepth=globals.sunDepth
    shader.uniforms.sunVP=globals.sunVP
    shader.vertexShader='varying vec3 bodyPos, worldPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      bodyPos=position;
      worldPos=(modelMatrix*vec4(position,1.)).xyz;`)
    shader.fragmentShader=sunShadow+'varying vec3 bodyPos, worldPos;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float ao=.43+.57*smoothstep(.08,.8,bodyPos.y);
      float wing=exp(-pow(abs(bodyPos.z-1.95)*5.,2.))*smoothstep(.71,.81,bodyPos.y);
      float light=sunlight(worldPos+vec3(0.,1.4,0.));
      outgoingLight*=mix(vec3(.8,.83,.95),vec3(1.),light);
      outgoingLight*=mix(.42,1.,ao)*(1.-.42*wing);
      if(roughness>.4) outgoingLight=outgoingLight/(1.+outgoingLight*4.6);
      else outgoingLight=min(outgoingLight,vec3((.68+2.*light)*smoothstep(-.1,.68,bodyPos.y)+.23));
      #include <opaque_fragment>
    `)
  }
  const alloy = finish(0x82868c,.25,.8)
  const rubber = finish(0x15151c,.82,.04)
  const shadow = unlit(0x06060a)
  const lens = finish(0x670014,.15,.52)
  const led = unlit(new THREE.Color(2.4,.11,.088))
  const lamp = unlit(new THREE.Color(1.5,2.4,3))
  const jet = unlit(detailed?0xffffff:0x54cbff,{map:detailed?flame:null,transparent:true,
    blending:THREE.AdditiveBlending,depthWrite:false,forceSinglePass:true})
  const trim = detailed ? finish(0xffffff,.65,.14,{map:grille}) : shadow
  const batches = new Map()

  // Surfaces of the same material share a draw call.
  function add(mat,geometry) {
    if(!batches.has(mat)) batches.set(mat,[])
    batches.get(mat).push(geometry)
  }
  function flush(to) {
    for (const [mat,parts] of batches) {
      const geom = parts.length === 1 ? parts[0] : mergeGeometries(parts)
      const mesh = new THREE.Mesh(geom,mat)
      mesh.castShadow = !mat.transparent
      to.add(mesh)
      if (parts.length > 1) for(const g of parts) g.dispose()
    }
    batches.clear()
  }
  function box(m,p,size,rot=[0,0,0]){
    const g = new THREE.BoxGeometry(...size)
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)))
    add(m,g.translate(...p))
  }
  function rod(m,points,r,curve=false){
    const path = new THREE.CatmullRomCurve3(points.map(p=>V(...p)))
    add(m,new THREE.TubeGeometry(path,curve?points.length*4:points.length-1,r,detailed?7:4))
  }
  function patch(m,rows){
    const pos=[],uv=[],ix=[]
    const n=rows.length, w=rows[0].length
    rows.forEach((row,i)=>row.forEach((p,j)=>{
      pos.push(...p)
      uv.push(i/(n-1),j/(w-1))
      const q=i*w+j
      if(i && j) ix.push(q-w-1,q-1,q-w,q-w,q-1,q)
    }))
    const g=new THREE.BufferGeometry()
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
    g.setIndex(ix)
    g.computeVertexNormals()
    add(m,g)
  }
  const series=(count,fn)=>Array.from({length:count+1},(_,i)=>fn(i/count))
  const sides=[-1,1]

  // Longitudinal stations specify half width, deck height and fender crest.
  const profile=[
    [-2.25,.963,.495,.6],[-2.02,.991,.558,.717],[-1.74,1.012,.593,.821],
    [-1.39,1.018,.637,.857],[-1.06,.997,.688,.816],[-.71,.963,.732,.793],
    [-.37,.942,.75,.778],[0,.95,.754,.783],[.47,.975,.763,.806],
    [.85,1.028,.766,.86],[1.14,1.052,.777,.894],[1.39,1.057,.785,.901],
    [1.65,1.054,.785,.892],[1.96,1.034,.8,.865],[2.22,.999,.843,.85]
  ]
  const spline=new THREE.CatmullRomCurve3(profile.map(([z,w,h,f])=>V(w,h,f)),false,'catmullrom')
  const stations=[]
  for (let i=0;i<profile.length-1;i++) {
    const steps=detailed ? 8 : 3
    for(let j=0;j<steps;j++) stations.push(mix(profile[i][0],profile[i+1][0],j/steps))
  }
  stations.push(2.22)
  // Include exact tangents of the wheel wells.
  for(const s of sides) for(const t of sides)
    for(const d of [.387,.395,.407]) stations.push(s*axle+t*d)
  stations.sort((a,b)=>a-b)
  const endZ=(s,x)=>s*((s<0?2.25:2.22)-(s<0?.23:.155)*x*x)
  const section=(z,s)=>{
    let i=0
    while(i<profile.length-2 && profile[i+1][0]<z) i++
    const t=(z-profile[i][0])/(profile[i+1][0]-profile[i][0])
    const {x:w,y:h,z:f}=spline.getPoint((i+t)/(profile.length-1))
    const d=Math.abs(Math.abs(z)-axle)
    const arch=d<=.395001 ? .351+Math.sqrt(Math.max(0,.395**2-d**2)) : .119
    const span=f-.079-.119
    const P=(x,y)=>[s*x*w,y,z-Math.sign(z)*(z<0?.23:.155)*x*x*w*w*Math.max(0,(Math.abs(z)-1.8)/(z<0?.45:.42))**2]
    return [
      P(0,h),P(.36,h-.007),P(.5,h-.014),P(.62,mix(h,f,.14)-.009),
      P(.744,mix(h,f,.68)),P(.824,mix(h,f,.934)),P(.89,f),
      P(.935,f-.005),P(.977,f-.026),P(.996,f-.057),P(1,f-.079),
      ...[.94,.71,.43,.10,0].map(t=>{
        const y=Math.max(.119+span*t,arch)
        const bulge=(y-.119)/span
        const scallop=.043*Math.sin(bulge*3.14)*Math.max(0,1-z*z)
        return P(.969+.031*bulge**3+.012*Math.max(0,1-bulge*3)-scallop,y)
      }),P(.86,arch)
    ]
  }
  for(const s of sides){
    const body=stations.map(z=>section(z,s))
    patch(paint,body.map(row=>row.slice(0,16)))
    patch(shadow,body.map(row=>[row[15],row[16],[s*.78,.11,row[16][2]]]))
    for(const row of [body[0],body.at(-1)]) {
      const cap=row.slice(0,11).map(([x,y,z])=>[[x,.116,z],[x,y,z]])
      patch(paint,cap)
    }
    // Raised rocker and recessed split cooling duct.
    patch(carbon,[
      [[s*.898,.17,-1.05],[s*1.007,.108,-1.05],[s*1.007,.074,-1.05],[s*.77,.078,-1.05]],
      [[s*.903,.16,.55],[s*1.016,.108,.6],[s*1.016,.074,.6],[s*.77,.078,.58]],
      [[s*.98,.24,1.018],[s*1.059,.139,1.019],[s*1.059,.073,1.019],[s*.77,.078,1.019]]
    ])
    const flank=(z,y,lift=.005)=>{
      const row=section(z,s)
      let i=9
      while(i<14 && y<row[i+1][1]) i++
      const [x1,y1]=row[i], [x2,y2]=row[i+1]
      return [mix(x1,x2,(y-y1)/(y2-y1))+s*lift,y,z]
    }
    patch(shadow,series(detailed?24:7,t=>{
      const z=.165+.814*t
      return series(detailed?7:3,u=>flank(z,mix(.176+.074*t,.189+.496*t,u),.009))
    }))
    patch(carbon,series(detailed?18:7,t=>{
      const z=.07+.901*t
      return [flank(z,.119+.13*t**3,.011),flank(z,.146+.178*t**2,.047),flank(z,.168+.438*t**3,.017)]
    }))
    if(detailed){
      const cut=new THREE.CatmullRomCurve3([[-.748,.739],[-.791,.61],[-.79,.27],[-.73,.176],[-.57,.167],[.128,.169],[.309,.302],[.463,.51],[.5,.738]].map(([z,y])=>V(0,y,z)))
      rod(carbon,series(58,t=>{const {z,y}=cut.getPoint(t);return flank(z,y,.002)}),.0036)
      box(carbon,[s*.96,.67,.329],[.026,.026,.142],[0,.046*s,0])
      box(alloy,[s*.975,.677,.329],[.006,.007,.107],[0,.046*s,0])
      rod(paint,[[s*.782,.778,-.748],[s*.927,.839,-.654],[s*1.006,.865,-.63]],.021)
      const mirror=new THREE.SphereGeometry(1,18,10).scale(.142,.054,.093)
      add(paint,mirror.translate(s*1.026,.872,-.62))
      add(glass,new THREE.SphereGeometry(1,16,8).scale(.115,.043,.024).translate(s*1.035,.871,-.541))
    }else{
      box(carbon,[s*.923,.81,-.666],[.269,.034,.043],[0,-s*.42,s*.31])
      add(paint,new THREE.SphereGeometry(1,9,5).scale(.141,.049,.091).translate(s*1.026,.865,-.62))
    }
  }
  box(shadow,[0,.115,0],[1.55,.056,4.18])

  // The roof, compound windshield and flank glazing share one canopy.
  const roof=[
    // z, crown, eave height, eave width, sill height, sill width
    [-1.16,.658,.657,.635,.643,.747],[-1.02,.744,.733,.673,.718,.771],
    [-.73,.895,.867,.66,.762,.806],[-.48,1.031,.989,.614,.771,.83],
    [-.266,1.126,1.074,.575,.776,.833],[-.135,1.161,1.104,.568,.78,.833],
    [.06,1.187,1.128,.564,.79,.834],[.37,1.193,1.133,.565,.827,.835],
    [.567,1.17,1.109,.577,.846,.841],[.747,1.129,1.078,.59,.861,.845],
    [1.08,1.004,.974,.63,.866,.854],[1.443,.876,.864,.694,.846,.893],
    [1.69,.772,.789,.71,.786,.887]
  ]
  for(const s of sides){
    const can=roof.map(([z,h,k,a,b,w])=>[
      [0,h,z],[s*a*.56,mix(h,k,.194),z+.015],[s*a*.9,mix(h,k,.536),z+.037],
      [s*a*.963,mix(h,k,.744),z+.047],[s*a,k,z+.055],
      [s*mix(a,w,.53),mix(k,b,.463),z+.055],[s*w,b,z+.055],
      [s*(w+.01),b-.07,z+.055]
    ])
    if(s===1){
      const across=([mid,a,b,c])=>[...[c,b,a].map(([x,y,z])=>[-x,y,z]),mid,a,b,c]
      patch(glass,can.slice(0,6).map(across))
      patch(paint,can.slice(5,10).map(across))
      patch(glass,can.slice(9).map(across))
    }
    patch(paint,can.map(row=>row.slice(3,5)))
    patch(glass,can.slice(0,9).map(row=>row.slice(4)))
    patch(paint,can.slice(8).map(row=>row.slice(4)))
    if(detailed){
      rod(carbon,can.slice(1,9).map(row=>row[6]),.014,true)
      rod(carbon,can.slice(2,10).map(row=>row[4]),.012,true)
      rod(carbon,[[s*.576,1.13,.383],[s*.718,.999,.396],[s*.839,.825,.414]],.016)
      const hood=stations.filter(z=>z< -1.12).map(z=>section(z,s)[2])
      rod(carbon,hood,.004)
    }
    // Recessed air vents on both sides of the engine cover.
    patch(carbon,[
      [[s*.463,.853,1.512],[s*.677,.867,1.512]],
      [[s*.439,.826,1.762],[s*.701,.846,1.762]],
      [[s*.414,.807,1.97],[s*.686,.837,1.97]]
    ])
    if(detailed) for(let i=0;i<5;i++) box(carbon,[s*.565,.861-i*.007,1.585+i*.079],[.204,.022,.042],[.34,0,.07*s])
  }
  for(let i=0;i<7;i++) box(carbon,[0,1.084-i*.042,1.01+i*.119],[1.12,.026,.104],[.29,0,0])

  // Curved rear fascia follows the same plan view as the body.
  function fascia(m,dir,stations,depth){
    patch(m,stations.map(([x,lo,hi])=>[[x,lo,endZ(dir,x)+dir*depth],[x,hi,endZ(dir,x)+dir*depth]]))
  }
  const strip=(m,dir,x1,x2,y,h,d)=>fascia(m,dir,series(24,u=>[mix(x1,x2,u),y,y+h]),d)
  strip(carbon,1,-.982,.982,.099,.373,.013)
  strip(trim,1,-.92,.92,.451,.289,.017)
  strip(glass,1,-.968,.968,.668,.115,.026)
  patch(paint,series(30,t=>{
    const x=1.994*t-.997, z=endZ(1,x)
    return [[x,.455,z+.018],[x,.45,z+.049],[x,.417,z+.066],[x,.396,z+.05],[x,.393,z]]
  }))
  for(const dir of sides) patch(carbon,series(24,t=>{
    const x=(dir<0?.976:.998)*(2*t-1), z=endZ(dir,x)
    return [[x,.12,z-.19*dir],[x,.122,z+.065*dir],[x,.074,z+.096*dir],[x,.074,z-.19*dir]]
  }))
  strip(trim,-1,-.909,.909,.137,.244,.024)
  for(const s of sides){
    const facet=(m,dir,coords,d)=>fascia(m,dir,coords.map(([x,a,b])=>[x*s,a,b]),d)
    facet(carbon,1,[[.365,.392,.459],[.538,.391,.453],[.808,.387,.48],[.993,.212,.592]],.029)
    facet(paint,1,[[.643,.402,.444],[.831,.4,.473],[.946,.262,.551],[.996,.205,.561]],.058)
    // The scoops wrap around both rear quarters below the LED signature.
    patch(paint,[
      [[s*.996,.205,2.124],[s*.996,.56,2.124]],
      [[s*1.021,.177,2.055],[s*1.033,.54,2.055]],
      [[s*1.024,.145,1.851],[s*1.049,.423,1.838]]
    ])
    patch(carbon,[
      [[s*.995,.56,2.099],[s*.995,.722,2.099]],
      [[s*1.033,.54,2.055],[s*1.038,.721,2.055]],
      [[s*1.049,.423,1.838],[s*1.051,.604,1.838]]
    ])
    patch(lens,[
      [[s*.981,.69,2.112],[s*.981,.791,2.112]],
      [[s*1.039,.691,2.048],[s*1.037,.777,2.048]],
      [[s*1.054,.681,1.912],[s*1.058,.712,1.912]]
    ])
    patch(led,[
      [[s*.977,.763,2.122],[s*.977,.777,2.122]],
      [[s*1.041,.744,2.05],[s*1.04,.762,2.05]],
      [[s*1.057,.695,1.916],[s*1.06,.704,1.916]]
    ])
    facet(carbon,1,[[.824,.462,.468],[.916,.45,.697],[.995,.427,.712]],.031)
    facet(lens,1,[[.087,.709,.75],[.238,.682,.761],[.719,.643,.765],[.983,.69,.79]],.04)
    facet(led,1,[[.102,.723,.742],[.365,.714,.744],[.729,.704,.746],[.977,.763,.777]],.049)
    facet(led,1,[[.212,.688,.695],[.484,.671,.686],[.718,.659,.676],[.855,.698,.709]],.055)
    facet(led,1,[[.742,.309,.323],[.89,.278,.296]],.043)
    facet(carbon,-1,[[.377,.133,.372],[.552,.134,.381],[.574,.137,.304]],.031)
    facet(paint,-1,[[.429,.123,.145],[.556,.126,.391],[.626,.374,.387]],.046)
    facet(glass,-1,[[.494,.424,.465],[.657,.397,.51],[.968,.458,.568]],.029)
    facet(lamp,-1,[[.51,.441,.452],[.669,.454,.487],[.96,.538,.552]],.044)
    facet(lamp,-1,[[.644,.413,.421],[.789,.433,.451],[.887,.457,.46]],.044)
    if(detailed){
      for(let j=0;j<4;j++){
        const x=(.22+j*.142)*s
        box(carbon,[x,.139,endZ(1,x)+.058],[.021,.157,.191],[.51,0,-s*.08])
      }
      for(let i=0;i<3;i++){
        const x=.555+.069*i
        facet(led,1,[[x,.672,.673],[x+.012,.672,.682],[x+.054,.707,.712],[x+.062,.706,.712]],.053)
      }
    }
    // Twin metal exhausts with deeply inset tips.
    const x=.52*s, z=endZ(1,x)+.087
    const tip=(mat,r,y,depth,delta)=>{
      const g=new THREE.CylinderGeometry(r,r,.132,24,1,true)
      add(mat,g.rotateX(Math.PI/2).scale(1,y,1).translate(x,.277,z+delta))
      add(mat,new THREE.RingGeometry(r-depth,r,24).scale(1,y,1).translate(x,.277,z+.066+delta))
    }
    tip(alloy,.124,.77,.014,0)
    tip(shadow,.111,.77,.111,-.004)
  }
  for(const s of sides) rod(alloy,[[s*.055,.699,2.277],[0,.746,2.278]],.009)
  if(detailed){
    box(carbon,[0,.525,2.263],[.451,.173,.051])
    add(unlit(0xffffff,{map:plate}),new THREE.PlaneGeometry(.413,.139).translate(0,.525,2.289))
    for(const s of sides) rod(alloy,[[s*.045,.413,-2.279],[0,.462,-2.279]],.008)
    patch(trim,series(12,t=>{
      const x=.676*t-.338
      return [[x,.164,endZ(1,x)+.03],[x*1.05,.369,endZ(1,x)+.041]]
    }))
    box(carbon,[0,.226,2.264],[.232,.092,.041])
    box(lens,[0,.226,2.286],[.212,.063,.01])
    for(let i=-4;i<=4;i++) box(led,[i*.022,.226,2.295],[.014,.037,.006])
  }
  // Raised, swept carbon rear wing and tapered pylons.
  for(const s of sides){
    patch(carbon,[
      [[s*.481,.806,1.811],[s*.483,.826,2.036]],
      [[s*.471,.979,2.026],[s*.47,.983,2.143]]
    ])
    box(carbon,[s*.47,.9,2.037],[.055,.235,.108],[.53,0,0])
    box(carbon,[s*1.017,1.023,2.018],[.028,.136,.31],[-.185,.1*s,.092*s])
    box(paint,[s*1.032,1.029,2.018],[.007,.026,.305],[-.185,.1*s,.092*s])
  }
  patch(carbon,series(20,u=>{
    const x=2*u-1, z=2.09-.079*x*x, y=.987+.043*x*x
    return [[x*1.019,y,z-.127],[x*1.019,y+.021,z-.104],[x*1.019,y+.04,z+.101],
      [x*1.019,y-.007,z+.102],[x*1.019,y-.025,z-.093],[x*1.019,y,z-.127]]
  }))
  flush(car)

  const wheels=[]
  const cuts=detailed?56:18
  for (const s of sides) for (const dir of sides) {
    const wheel=new THREE.Group()
    const pivot=new THREE.Group()
    pivot.position.set(s*(dir>0?.88:.858),.35,dir*axle)
    // Profile is revolved about the axle, including the sidewall ridges.
    const rim=(mat,profile)=>patch(mat,series(cuts,t=>profile.map(([x,r])=>
      [s*x,r*Math.cos(t*tau),r*Math.sin(t*tau)])))
    rim(rubber,detailed ? [
      [-.142,.006],[-.142,.306],[-.123,.338],[-.107,.35],
      [-.059,.35],[-.056,.344],[-.052,.35],[.052,.35],[.056,.344],[.059,.35],
      [.106,.35],[.127,.339],[.139,.32],[.14,.296],[.137,.292],[.14,.29],[.136,.272]
    ] : [[-.13,.0],[-.13,.35],[.11,.35],[.139,.32],[.136,.26]])
    rim(carbon,[[.14,.273],[.143,.249],[.037,.24],[.037,.001]])
    rim(alloy,[[.141,.271],[.145,.268],[.145,.261]])
    if(detailed){
      rim(alloy,[[.046,.05],[.046,.201],[.056,.202],[.056,.06]])
      rim(carbon,[[.108,.002],[.108,.061],[.05,.072]])
      rim(alloy,[[.115,.003],[.115,.029],[.1,.03]])
      for(let i=0;i<25;i++){
        const angle=tau*i/25
        for(const r of [.164,.185])
          add(carbon,new THREE.CircleGeometry(.005,5).rotateY(s*Math.PI/2).translate(s*.057,r*Math.cos(angle),r*Math.sin(angle)))
      }
      box(lens,[s*.075,0,-dir*.158],[.042,.193,.062])
      flush(pivot)
    }
    for(let i=0;i<5;i++){
      const a=i*tau/5
      const polar=(r,t,x)=>[s*x,r*Math.cos(a+t),r*Math.sin(a+t)]
      for(const d of sides) {
        patch(carbon,[[.027,0,.101],[.123,.108,.126],[.257,.293,.14]].map(([r,off,x])=>
          [polar(r,d*off-.014/r,x-.031),polar(r,d*off-.014/r,x),
           polar(r,d*off+.014/r,x),polar(r,d*off+.014/r,x-.031)]))
        patch(alloy,[[.038,0,.103],[.123,.108,.128],[.257,.293,.142]].map(([r,off,x])=>
          [polar(r,d*off-.008/r,x),polar(r,d*off+.003/r,x)]))
      }
    }
    flush(wheel)
    pivot.add(wheel)
    car.add(pivot)
    wheels.push({wheel,pivot,front:dir<0})
  }
  const nitro=new THREE.Group()
  const glow = new THREE.SpriteMaterial({map:flare||null,color:0xff1018,transparent:true,
    depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false,opacity:.59})
  const blue=glow.clone()
  blue.color.setHex(0x008dff)
  for (const s of sides) {
    if(detailed){
      const light=new THREE.Sprite(glow)
      light.position.set(s*.599,.718,2.247)
      light.scale.set(1.04,.326,1)
      car.add(light)
      const bloom=new THREE.Sprite(blue)
      bloom.position.set(s*.52,.277,.24)
      bloom.scale.set(.78,.78,1)
      nitro.add(bloom)
    }
    add(jet,new THREE.CylinderGeometry(.049,.103,1.26,18,1,true).rotateX(Math.PI/2).translate(s*.52,.277,.63))
    if(detailed) add(jet,new THREE.ConeGeometry(.069,.93,14).rotateX(Math.PI/2).translate(s*.52,.277,.465))
  }
  flush(nitro)
  nitro.position.z=2.329
  nitro.visible=false
  car.add(nitro)
  car.userData.paint=paint
  car.userData.update=(speed,steer,brake,boost,dt)=>{
    for(const {wheel,pivot,front} of wheels){
      wheel.rotation.x -= speed*dt/.35
      if(front) pivot.rotation.y=-steer*.32
    }
    glow.opacity=.56+brake*.44
    led.color.setRGB(2.4+brake*4,.11+.32*brake,.088+.16*brake)
    nitro.visible=boost>0
    if(boost>0) {
      jet.opacity=.87*boost
      blue.opacity=.8*boost
      nitro.scale.z=.2+boost*(.6+Math.random()*.52)
    }
  }
  return car
}

