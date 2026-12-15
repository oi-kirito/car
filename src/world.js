import * as T from 'three'
import {graphics,canvasMap} from './graphics.js'
import {track,point} from './track.js'
import {roadway} from './road.js'
import {city} from './city.js'
import {createCar} from './car.js'

// A short trail of spray clings to the rear wheels on the wet surface.
function tireSpray(ground){
  const mist=canvasMap(128,128,c=>{
    const gradient=c.createRadialGradient(64,64,0,64,64,63)
    gradient.addColorStop(0,'#fbf1fc')
    gradient.addColorStop(.42,'#d3cadd88')
    gradient.addColorStop(1,'#c7c3e300')
    c.fillStyle=gradient
    c.fillRect(0,0,128,128)
  })
  const pool=Array.from({length:28},()=>{
    const sprite=new T.Sprite(new T.SpriteMaterial({map:mist,depthWrite:false}))
    ground.add(sprite)
    sprite.visible=false
    return sprite
  })
  let index=0
  return (car,p,dt,running)=>{
    for(const puff of pool){
      if(!puff.visible)continue
      puff.position.y+=dt*.95
      puff.scale.addScalar(dt*3.6)
      puff.material.opacity*=Math.exp(-dt*8)
      if(!running||puff.material.opacity<.008)puff.visible=false
    }
    if(!running||p.speed<13||dt===0)return
    for(const side of [-1,1]){
      const puff=pool[index++%pool.length]
      puff.position.set(side*(.97+Math.random()*.21),.17,1.68)
      puff.position.applyQuaternion(car.quaternion).add(car.position)
      const size=.44+Math.random()*.3+p.drifting*.4
      puff.scale.set(size*1.6,size,1)
      puff.material.opacity=(p.speed*.00068+p.drifting*.37)*Math.min(1,dt*60)
      puff.visible=true
    }
  }
}

export function world(){
  const {scene,camera,draw,capture,resize}=graphics()
  const ground=roadway(scene)
  city(scene)
  capture(point(46,0,1.1))
  const shade=canvasMap(256,512,(ctx,w,h)=>{
    ctx.fillStyle='black'
    ctx.filter='blur(15px)'
    ctx.fillRect(35,60,186,392)
    ctx.filter='blur(5px)'
    ctx.fillRect(58,68,140,378)
  })
  const shadow=new T.Mesh(new T.PlaneGeometry(3.28,5.96).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x050609,transparent:true,map:shade,opacity:.96,depthWrite:false}))
  const models=[0xffb400,0x168dff,0xff303f,0xe1e7ed,0x9625ff,0x35e9b2].map((color,i)=>{
    const car=createCar(color,i===0)
    scene.add(car)
    const plane=shadow.clone()
    ground.add(plane)
    return {car,plane}
  })
  const spray=tireSpray(ground)
  let boost=0, lean=0
  function render(time,dt,cars,menu,view=0){
    const p=cars[0], s=menu?46:p.s
    const a=track.at(s)
    const portrait=camera.aspect<1.04
    for(let i=0;i<cars.length;i++){
      const c=cars[i], {car,plane}=models[i]
      const pos=menu?s:c.s,d=menu?0:c.d,road=track.at(pos)
      car.visible=plane.visible=!menu||i===0
      if(i!==0&&(!car.visible||Math.abs(Math.sin(Math.PI*(p.s-c.s)/track.length))>.51)){
        car.visible=plane.visible=false
        continue
      }
      const slope=Math.atan((point(pos+1,d).y-point(pos-1,d).y)/2)
      car.position.copy(point(pos,d,.013))
      car.rotation.set(slope,road.yaw,0,'YXZ')
      plane.position.copy(car.position)
      plane.quaternion.copy(car.quaternion)
      car.rotateY(menu?0:c.angle)
      plane.rotateY(menu?0:c.angle)
      car.rotateZ(menu?0:-c.steer*Math.min(.019,.00035*Math.abs(c.speed)))
      car.userData.update(menu?0:c.speed,menu?.19:-c.steer,menu?0:c.brake,menu?0:c.boost,dt)
    }
    const center=models[0].car.position
    spray(models[0].car,p,dt,!menu&&p.s!==0)
    const speed=menu?0:Math.abs(p.speed)
    camera.clearViewOffset()
    if(menu) {
      boost=lean=0
      const az=.707+Math.sin(time*.138)*.05
      const radius=portrait?6.6:7.4
      camera.fov=portrait?2*Math.atan(.43/camera.aspect)*180/Math.PI:34.6*Math.max(1,1.68/camera.aspect)
      camera.position.copy(center).add(V(-radius*Math.sin(az),1.14+.067*Math.sin(time*.22),radius*Math.cos(az)))
      camera.lookAt(center.x,center.y+.69,center.z)
      camera.setViewOffset(innerWidth,innerHeight,-innerWidth*(portrait?0:.127),-innerHeight*(portrait?.163:.13),innerWidth,innerHeight)
    } else {
      lean=T.MathUtils.damp(lean,p.heading*.37,5,dt)
      boost=T.MathUtils.damp(boost,p.boost,5.8,dt)
      const far=view===1
      const dist=(far?8.55:6.54)+Math.min(1.1,speed*.012)+(portrait?1.58:0)
      camera.fov=(far?57:55)+speed*.115+boost*8+(portrait?13:0)
      const behind=point(s-dist,p.d,(far?3.75:2.43)+(portrait?.42:0))
      const aim=point(s+9,p.d*.86,(far?.47:.63)-(portrait?.91:0))
      const offset=V(Math.cos(a.yaw),0,-Math.sin(a.yaw))
      camera.position.copy(behind).addScaledVector(offset,T.MathUtils.clamp(lean*dist,-9.6-p.d,9.6-p.d))
      aim.addScaledVector(offset,-lean*6)
      camera.position.y+=.035*Math.sin(time*130)*p.impact
      camera.lookAt(aim)
      camera.rotateZ(-p.steer*speed*.00032+Math.sin(time*63)*p.impact*.017)
    }
    camera.updateProjectionMatrix()
    draw(time,center,speed,menu?0:boost,ground)
  }
  return {render,resize,recolor(color){models[0].car.userData.paint.color.set(color)}}
}
function V(...args){return new T.Vector3(...args)}

