import * as T from 'three'
import { createSpace } from './space'
import { makeShip, makeEnemy, bossForm } from './models'
import { Effects } from './effects'
import type { DroneKind, Effect, GameState, Kind } from '../types'
import type { Profile } from '../profile'
import { AttackPreview } from './preview'

const TAU=2*Math.PI
function glowTexture(){
  const el=document.createElement('canvas')
  el.width=el.height=128
  const ctx=el.getContext('2d')!, grad=ctx.createRadialGradient(64,64,0,64,64,64)
  for(const [offset,opacity] of [[0,1],[.1,.94],[.28,.5],[.52,.14],[1,0]]) grad.addColorStop(offset,'rgba(255,255,255,'+opacity+')')
  ctx.fillStyle=grad;ctx.fillRect(0,0,128,128)
  return new T.CanvasTexture(el)
}

// Each enemy class shares geometry and per-surface draw calls for a whole squadron.
class Squadron {
  group=new T.Group()
  batches:T.InstancedMesh[]=[]
  constructor(kind:Kind,sector:number,form=1){
    const template=makeEnemy(kind,sector,form)
    for(const part of template.children as T.Mesh[]){
      // The late-game enemy cap reaches 92, so each shared hull mesh must hold
      // that many simultaneous instances.
      const batch=new T.InstancedMesh(part.geometry,part.material,kind==='boss'?1:96)
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batch.frustumCulled=false
      batch.count=0
      this.group.add(batch)
      this.batches.push(batch)
    }
  }
  emit(matrix:T.Matrix4,color:T.Color){
    for(const b of this.batches){
      b.setMatrixAt(b.count,matrix)
      b.setColorAt(b.count++,color)
    }
  }
  flush(){
    this.group.visible=!!this.batches[0]?.count
    if(this.group.visible)for(const b of this.batches) {
      b.instanceMatrix.needsUpdate=true
      b.instanceColor!.needsUpdate=true
    }
  }
}

export class Renderer {
  private canvas=document.querySelector<HTMLCanvasElement>('#world')!
  private overlay=document.querySelector<HTMLCanvasElement>('#effects')!
  private fx = new Effects(this.overlay)
  private gl = new T.WebGLRenderer({canvas:this.canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-800,800,450,-450,1,5000)
  private sky = createSpace()
  private preview=new AttackPreview()
  private halo=glowTexture()
  private heroes: T.Group[]=[]
  private fighters:T.Group[]=[]
  private batches=new Map<string,Squadron>()
  private dummy=new T.Object3D()
  private color=new T.Color()
  private droneModels:{model:T.Group;kind:DroneKind}[]=[]
  private time=0
  private recoil=0
  private quality=2
  private auto=2
  private autoTime=0
  private frameCount=0
  private maxDist=0
  private isMenu=true
  private worldW=1600
  private worldH=900
  private portrait=false
  private drag=0
  private zoom=1
  private normal=new T.Vector2()
  private target=new T.Vector2()
  private key = new T.DirectionalLight(0xfff6eb,2.4)
  private lastShip=-1
  private shipBlend=1
  private rim = new T.DirectionalLight(0x86dbff,3.1)
  constructor(private profile:Profile){
    this.gl.autoClear=false
    this.gl.setClearColor(0x020913)
    this.camera.position.z=2000
    this.key.position.set(-3,4,6)
    this.rim.position.set(4,2,-1)
    const fill=new T.DirectionalLight(0x7eb8ff,.66)
    fill.position.set(1,-4,2)
    this.scene.add(new T.HemisphereLight(0xecfaff,0xa9c7ff,1.48),this.key,this.rim,fill)
    this.scene.add(this.preview.group)
    this.resize()
    window.addEventListener('resize',()=>this.resize())
    window.addEventListener('pointermove',e=>{
      this.target.set(e.clientX/innerWidth-.5,e.clientY/innerHeight-.5)
      if(this.isMenu&&e.buttons===1&&!(e.target as HTMLElement).closest('button,input,.panel'))this.drag+=e.movementX*.007
    })
    window.addEventListener('dblclick',()=>this.drag=0)
  }
  resize(){
    this.portrait=this.isMenu ? innerHeight>innerWidth : this.worldW<this.worldH
    if(this.isMenu&&this.portrait)this.worldH=900*innerHeight/innerWidth
    document.body.classList.toggle('portrait',this.portrait)
    document.body.classList.toggle('rotate-lock',!this.isMenu&&this.portrait&&innerWidth>innerHeight*.94)
    const designW=this.isMenu&&this.portrait?900:this.isMenu?1600:this.worldW
    const designH=this.isMenu&&this.portrait?900*innerHeight/innerWidth:this.isMenu?900:this.worldH
    const scale=Math.min(innerWidth/designW,innerHeight/designH)
    document.documentElement.style.setProperty('--scale',String(scale))
    document.documentElement.style.setProperty('--stage-height',designH+'px')
    this.quality=this.profile.quality===3?this.auto:this.profile.quality
    const dpr=Math.min(devicePixelRatio,2)
    const w=this.isMenu?innerWidth:designW*scale
    const h=this.isMenu?innerHeight:this.worldH*scale
    const pixels=Math.min(dpr,[560,900,1440][this.quality]/h)
    this.gl.setSize(Math.round(w*pixels),Math.round(h*pixels),false)
    this.overlay.width=Math.round(this.worldW*scale*Math.min(dpr,1.5))
    this.overlay.height=Math.round(this.worldH*scale*Math.min(dpr,1.5))
    this.camera.left=-w/(2*scale);this.camera.right=-this.camera.left
    this.camera.top=h/(2*scale);this.camera.bottom=-this.camera.top
    this.camera.updateProjectionMatrix()
  }
  reset(){
    this.drag=0;this.recoil=0;this.zoom=1
    this.fx.reset()
    this.overlay.getContext('2d')!.clearRect(-2000,-2000,6000,6000)
    this.overlay.style.transform=''
  }
  event(e:Effect){
    this.fx.event(e)
    if(this.profile.shake){
      const amp=e.kind==='hurt'?13:e.kind==='bossKill'?19:e.kind==='kill'?2.1:e.kind==='beam'?8:e.kind==='phase'?10:e.kind==='echo'?11:e.kind==='orbital'?7:e.kind==='shieldBreak'?8:e.kind==='berserk'?17:0
      this.recoil=Math.max(this.recoil,amp)
    }
  }
  private fighter(id:number,hero:boolean){
    const ship=makeShip(id,hero)
    const tint=[0x179bff,0xff5114,0xff990e,0xb644ff][id]
    for(const sign of [-1,1]){
      for(let i=0;i<3;i++) {
        const s=new T.Sprite(new T.SpriteMaterial({map:this.halo,blending:T.AdditiveBlending,
          transparent:true,depthWrite:false,color:i===2?0xcaefff:tint,opacity:i===0?.72:.96}))
        s.position.set(sign*(id===2?.12:.13),-.456,0)
        s.scale.set(i===1?.64:i===2?.18:.39,i===1?.03:i===2?.13:.39,1)
        s.name='flare'
        ship.add(s)
      }
    }
    this.scene.add(ship)
    return ship
  }
  private menu(id:number,dt:number,dock:boolean,portrait=this.portrait,preview=false,previewNext=false){
    if(id!==this.lastShip){this.lastShip=id;this.shipBlend=0;this.preview.clear()}
    this.shipBlend=Math.min(1,this.shipBlend+dt*4)
    const ship=this.heroes[id]??=this.fighter(id,true)
    ship.visible=true
    this.normal.lerp(this.target,Math.min(1,dt*3))
    const n=this.normal,t=this.time
    // Hangar previews are deliberately compact. The weapon test lane remains
    // visible around the model, while the large cinematic ship is reserved
    // for the main menu.
    const scale=preview?(portrait?160:140):portrait?(dock?700:650):dock?750:714
    ship.scale.setScalar(scale*(.92+.08*(1-(1-this.shipBlend)**3)))
    ship.position.set((portrait?0:314)+n.x*(portrait?10:19),
      portrait?this.worldH/2-800+Math.sin(t*.85)*7-n.y*10:
        46+Math.sin(t*.85)*8-n.y*12,0)
    ship.rotation.set(portrait?-.33:-.66+Math.cos(t*.54)*.043+n.y*.13,
      (portrait?0:.3)+Math.sin(t*.49)*.065+n.x*.18,
      (portrait?-.38:-.94)+this.drag+(dock?.15*Math.sin(t*.8):.023*Math.sin(t*.67)))
    if(preview){
      ship.rotation.set(-.18,0,-.04)
      ship.position.y=this.worldH/2-(portrait?1380:630)
      this.preview.update(dt,ship,id,Math.min(5,this.profile.arsenal+(previewNext?1:0)),true,portrait?760:430)
    }else this.preview.update(0,ship,id,0,false)
    for(const item of ship.children) {
      if(item.name==='jet')item.scale.y=1+.016*Math.sin(t*38)
      if(item.name==='flare'&&item instanceof T.Sprite)item.material.opacity=.88+Math.sin(t*22)*.1
    }
    this.key.intensity=2.43
  }
  private battle(g:GameState,dt:number){
    if(this.worldW!==g.width||this.worldH!==g.height){
      this.worldW=g.width;this.worldH=g.height
      this.resize()
    }
    const t=g.time,p=g.player
    this.key.intensity=3.0
    const ship=this.fighters[g.shipId]??=this.fighter(g.shipId,false)
    ship.visible=!p.invuln||Math.sin(t*26)>-.55
    ship.position.set(p.x-g.width/2,g.height/2-p.y,40)
    ship.scale.setScalar(102)
    ship.rotation.set(-.22+p.vy*.0002,p.vx*.00072,-p.vx*.00014)
    for(let i=0;i<g.drones.length;i++){
      const d=g.drones[i]
      const visual=({pulse:3,rail:2,seeker:1,aegis:0} as Record<DroneKind,number>)[d.kind]
      let slot=this.droneModels[i]
      if(!slot || slot.kind!==d.kind){
        if(slot)this.scene.remove(slot.model)
        slot={model:this.fighter(visual,false),kind:d.kind}
        this.droneModels[i]=slot
      }
      const model=slot.model
      model.visible=true
      model.position.set(d.x-g.width/2,g.height/2-d.y,39)
      model.scale.setScalar(d.kind==='aegis'?46:d.kind==='rail'?42:40)
      model.rotation.set(-.3,Math.sin(t*4+i)*.4,Math.sin(t*2+i*4)*.24)
    }
    for(const e of g.enemies){
      const enemySector=e.sector??g.sector
      const boss=e.kind==='boss'
      const form=boss ? bossForm(e.bar??1,e.bars??1) : 1
      // A new form is a new cached model, so every broken health bar swaps the
      // whole boss silhouette instead of tinting the original geometry.
      const key=boss ? enemySector+'-boss-'+form : enemySector+'-'+e.kind
      let fleet=this.batches.get(key)
      if(!fleet){
        fleet=new Squadron(e.kind,enemySector,form)
        this.batches.set(key,fleet)
        this.scene.add(fleet.group)
      }
      this.dummy.position.set(e.x-g.width/2,g.height/2-e.y,boss?8:0)
      this.dummy.scale.setScalar(e.w)
      this.dummy.rotation.set(boss?.12:.04,Math.sin(t*2.1+e.id)*(boss?.09:.22),Math.sin(t*1.5+e.id)*.04)
      this.dummy.updateMatrix()
      this.color.setScalar(e.flash&&this.profile.flash?3.8:1)
      fleet.emit(this.dummy.matrix,this.color)
    }
    const amp=this.recoil
    this.recoil=Math.max(0,amp-dt*38)
    const dx=amp*Math.cos(t*TAU*31),dy=amp*Math.sin(t*TAU*23)
    this.camera.position.set(-dx,dy,2000)
    this.overlay.style.transform=amp>0?'translate(-50%,-50%) translate('+dx*innerWidth/g.width+'px,'+dy*innerHeight/g.height+'px)':''
    this.fx.draw(g,dt,this.quality,this.profile.flash)
  }
  draw(dt:number,g:GameState|null,id:number,dock:boolean,realDt:number,preview=false,previewNext=false){
    const menu=!g
    const nextPortrait=menu?innerHeight>innerWidth:!!g?.portrait
    if(this.isMenu!==menu||this.portrait!==nextPortrait||(!menu&&!!g&&(this.worldW!==g.width||this.worldH!==g.height))){
      this.isMenu=menu
      this.portrait=nextPortrait
      this.worldW=menu?(this.portrait?900:1600):g!.width
      this.worldH=menu?(this.portrait?900*innerHeight/innerWidth:900):g!.height
      document.body.classList.toggle('lobby',menu)
      document.body.classList.toggle('portrait',this.portrait)
      this.resize()
    }
    if(this.profile.quality===3&&realDt>0&&realDt<.6){
      this.frameCount++
      this.autoTime+=realDt
      this.maxDist=Math.max(this.maxDist,realDt)
      if(this.autoTime>3){
        const fps=(this.frameCount-1)/(this.autoTime-this.maxDist)
        if(fps<35&&this.auto>0){this.auto--;this.resize()}
        this.frameCount=0;this.autoTime=this.maxDist=0
      }
    }
    this.time+=dt
    for(const group of [this.heroes,this.fighters])for(const ship of group)if(ship)ship.visible=false
    for(const slot of this.droneModels)slot.model.visible=false
    for(const f of this.batches.values())for(const b of f.batches)b.count=0
    this.camera.position.set(0,0,2000)
    if(g){this.preview.group.visible=false;this.battle(g,dt)}
    else this.menu(id,dt,dock,this.portrait,preview,previewNext)
    for(const f of this.batches.values())f.flush()
    this.sky.update(this.time,g?.sector||0,menu,this.quality,innerWidth/innerHeight,g?.sceneFrom,g?.sceneBlend,dt)
    this.gl.clear()
    this.gl.render(this.sky.scene,this.sky.camera)
    this.gl.clearDepth()
    this.gl.render(this.scene,this.camera)
  }
}
