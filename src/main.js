import {world} from './world.js'
import {Race} from './race.js'
import {track} from './track.js'
import {Sound,telemetry} from './audio.js'

const $=id=>document.getElementById(id)
const race=new Race(track)
const sound=new Sound()
const palette=[['日耀金','#ffb400'],['竞速红','#fb2539'],['冰川蓝','#299fff'],['极光紫','#b16bff'],['珍珠白','#f3f5f8']]
function read(key){
  try{return Number(localStorage.getItem('rush.'+key))||0}catch{return 0}
}
function save(key,value){
  try{localStorage.setItem('rush.'+key,value)}catch{}
}
let best=read('lap'),paint=read('paint'),view=read('view')
let mode='menu',count=0,notice='',until=0,clock=0,acc=0
let last=0,graphics,redraw=true
const input={gas:0,brake:0,left:0,right:0,drift:0,boost:0}
const keys={KeyW:'gas',ArrowUp:'gas',KeyS:'brake',ArrowDown:'brake',KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',ShiftLeft:'boost',ShiftRight:'boost',Space:'drift'}
const down=new Set()
function clear(){
  down.clear()
  for(const k in input)input[k]=0
  document.querySelectorAll('#touch .on').forEach(b=>b.classList.remove('on'))
}
function time(t){
  const ms=Math.round(t*1000)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
function record(){
  $('best').textContent=$('pb').textContent=best?time(best):'--:--.---'
}
function screen(next){
  clear()
  redraw=true
  mode=document.body.dataset.mode=next
  $('menu').inert=mode!=='menu'
  $('tools').inert=mode!=='menu'&&mode!=='race'
  document.activeElement.blur()
  if(mode!=='race')sound.update(0,race.cars[0],input,false)
}
function start(){
  race.reset()
  sound.unlock()
  count=3
  sound.cue('count')
  notice=''
  until=acc=0
  screen('race')
  last=performance.now()
}
function home(){
  sound.cue('click')
  screen('menu')
}
function pause(){
  if(mode==='pause') screen('race')
  else if(mode==='race') screen('pause')
  sound.cue('click')
}
function message(text,duration=1.5){
  notice=text
  until=race.time+duration
}
function finish(){
  sound.cue('finish')
  screen('result')
  $('result').textContent=race.place===1?'冠军！':'第 '+race.place+' 名'
  $('total').textContent='总用时　'+time(race.time)
  $('splits').innerHTML=race.lapTimes.map((s,i)=>{
    const fast=s===race.bestLap
    return '<div class="'+(fast?'fast':'')+'">第 '+(i+1)+' 圈'+(fast?'　·　最快圈':'')+'<b>'+time(s)+'</b></div>'
  }).join('')
}
function nextView(){
  view=view?0:1
  save('view',view)
  sound.cue('click')
}
function mute(value){
  sound.mute(value)
  save('mute',value?1:0)
  $('volume').querySelector('use').setAttribute('href',value?'#silent':'#speaker')
  $('volume').title=(value?'开启':'关闭')+'音效 (M)'
  $('volume').ariaLabel=$('volume').title
  if(!value)sound.cue('click')
}
async function fullscreen(){
  if(document.fullscreenElement)await document.exitFullscreen()
  else if(document.fullscreenEnabled)await document.documentElement.requestFullscreen()
}
function select(index){
  paint=index
  graphics.recolor(palette[index][1])
  Array.from($('paints').querySelectorAll('button')).forEach((b,i)=>b.setAttribute('aria-pressed',i===index))
}
function setup(){
  record()
  mute(!!read('mute'))
  palette.forEach(([name,color],i)=>{
    const b=document.createElement('button')
    b.title=name
    b.ariaLabel=name
    b.style.setProperty('--paint',color)
    b.onclick=()=>{sound.cue('click');select(i);save('paint',i)}
    $('paints').appendChild(b)
  })
  select(palette[paint]?paint:0)
  for(const key of ['play','ready','again','replay'])$(key).onclick=start
  for(const key of ['close','return','home'])$(key).onclick=home
  $('guide').onclick=()=>{sound.cue('click');screen('help')}
  $('stop').onclick=$('resume').onclick=pause
  $('camera').onclick=nextView
  $('volume').onclick=()=>mute(!sound.muted)
  $('full').onclick=fullscreen
  if(!document.fullscreenEnabled)$('full').style.display='none'
  document.addEventListener('fullscreenchange',()=>{
    const el=$('full')
    el.querySelector('use').setAttribute('href',document.fullscreenElement?'#contract':'#expand')
    el.title=el.ariaLabel=(document.fullscreenElement?'退出全屏':'全屏')+' (F)'
  })
  window.addEventListener('resize',()=>{graphics.resize();redraw=true})
  window.addEventListener('blur',()=>{if(mode==='race')pause()})
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='race')pause()})
  window.addEventListener('pointerdown',()=>sound.unlock())
  for(const b of document.querySelectorAll('[data-key]')){
    b.onpointerdown=e=>{
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      input[b.dataset.key]=1
      b.classList.add('on')
    }
    b.onlostpointercapture=()=>{
      input[b.dataset.key]=0
      b.classList.remove('on')
    }
    b.oncontextmenu=e=>e.preventDefault()
  }
  window.addEventListener('keydown',e=>{
    if(e.metaKey||e.ctrlKey||e.altKey)return
    const code=e.code
    sound.unlock()
    if(mode==='race'&&keys[code]){
      e.preventDefault()
      input[keys[code]]=1
      down.add(code)
      return
    }
    if(e.repeat)return
    if(code==='KeyM')mute(!sound.muted)
    if(code==='KeyF')fullscreen()
    if(code==='Escape'){
      if(mode==='help'||mode==='result') home()
      else if(mode==='pause'||mode==='race')pause()
    }
    if(mode==='race'&&code==='KeyC')nextView()
    if(mode==='race'&&code==='KeyR'&&count<=0){
      race.recover()
      message('已回到赛道',.85)
    }
    if(code==='Enter'&&document.activeElement.tagName!=='BUTTON'){
      if(mode==='pause') pause()
      else if(mode!=='race')start()
    }
  })
  window.addEventListener('keyup',e=>{
    down.delete(e.code)
    if(keys[e.code]&&![...down].some(k=>keys[k]===keys[e.code]))input[keys[e.code]]=0
  })
}

const ctx=$('map').getContext('2d')
const line=new Path2D()
const mapPos=s=>{
  const p=track.at(s)
  return [200+(p.x-211)*.342,200+(p.z+124)*.342]
}
for(let i=0;i<500;i++)line.lineTo(...mapPos(i/500*track.length))
line.closePath()
function minimap(){
  ctx.clearRect(0,0,400,400)
  ctx.lineJoin='round'
  for(const [color,width] of [['#151421bc',23],['#ffffffdc',9]]){
    ctx.lineWidth=width
    ctx.strokeStyle=color
    ctx.stroke(line)
  }
  ctx.fillStyle='#12131d'
  for(let i=-2;i<2;i++)for(let j=0;j<2;j++){
    ctx.fillStyle=(i+j)%2?'white':'#17151b'
    ctx.fillRect(127+i*8,235+j*8,8,8)
  }
  for(let i=race.cars.length-1;i>=0;i--){
    const c=race.cars[i]
    ctx.save()
    ctx.translate(...mapPos(c.s))
    ctx.fillStyle=i?'#ff5548':'#ffcf19'
    ctx.strokeStyle='#171421'
    ctx.lineWidth=4
    ctx.beginPath()
    if(i)ctx.arc(0,0,8.5,0,Math.PI*2)
    else {
      ctx.rotate(-track.at(c.s).yaw-c.angle)
      ctx.moveTo(0,-19);ctx.lineTo(-14,14);ctx.lineTo(0,9);ctx.lineTo(14,14);ctx.closePath()
    }
    ctx.fill();ctx.stroke();ctx.restore()
  }
}
function hud(){
  const p=race.cars[0]
  const {gear,rpm}=telemetry(p.speed,input.gas)
  $('place').textContent=race.place
  $('lap').textContent=race.lap
  $('elapsed').textContent=time(race.time)
  $('speed').textContent=Math.round(Math.abs(p.speed)*3.6)
  $('gear').textContent=gear<0?'R':gear
  $('rpm').style.setProperty('--cut',100-rpm/90+'%')
  $('nitro').style.setProperty('--cut',100-p.nitro*100+'%')
  $('hint').hidden=race.time>3
  const label=count>0?String(Math.ceil(count)):race.time<.8?'GO!':race.time<until?notice:''
  if($('callout').textContent!==label){
    $('callout').textContent=label
    if(label)$('callout').animate([{scale:1.18,opacity:.5},{scale:1,opacity:1}],{duration:170,easing:'ease-out'})
  }
  $('callout').className=count<=0&&race.time>=.8&&race.time<until?'note':''
  minimap()
}
function update(dt){
  if(count>0){
    const n=Math.ceil(count)
    count-=dt
    if(count<=0)sound.cue('go')
    else if(n!==Math.ceil(count))sound.cue('count')
    if(count>0)return
    dt=-count
  }
  acc+=dt
  const step=1/120
  while(acc>=step){
    const laps=race.lapTimes.length
    race.step(step,input)
    acc-=step
    if(laps!==race.lapTimes.length){
      if(!best||race.bestLap<best){
        best=race.bestLap
        record()
        save('lap',best)
      }
      if(race.finished){finish();return}
      message((race.lap===3?'最后一圈':'第 2 圈')+'　'+time(race.lapTimes.at(-1)),2.2)
      sound.cue('lap')
    }
  }
}
function frame(now){
  requestAnimationFrame(frame)
  if(!redraw&&mode!=='race'&&(mode!=='menu'||now-last<30))return
  const dt=Math.max(0,Math.min(.12,(now-last)*.001))
  last=now
  if(mode==='race'){
    update(dt)
    hud()
    sound.update(dt,race.cars[0],input,mode==='race')
  }
  if(mode!=='pause'&&mode!=='help'&&mode!=='result')clock+=dt
  graphics.render(clock,mode==='race'?dt:0,race.cars,mode==='menu'||mode==='help',view)
  redraw=false
}

requestAnimationFrame(()=>{
  try{
    graphics=world()
    setup()
    frame(performance.now())
    $('loading').remove()
  }catch(error){
    $('loading').textContent='无法加载 3D 场景，请在开启硬件加速的 Edge 或 Chrome 中重试。'
    throw error
  }
})
