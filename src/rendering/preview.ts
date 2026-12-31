import * as T from 'three'
import { weaponPattern, weaponStats } from '../core/progression'

const SHOT_STYLES = [
  { core:0xeaffff, glow:0x46dcff, target:0x67cfd5, text:'#eaffff' },
  { core:0xfff2d2, glow:0xff6a2a, target:0xffa15a, text:'#fff2d2' },
  { core:0xfff7dd, glow:0xffa62f, target:0xffc46a, text:'#fff7dd' },
  { core:0xf6ecff, glow:0x8c5bff, target:0xb18cff, text:'#f6ecff' },
]

/** The hangar fires the same volley and interval that the simulation uses. */
export class AttackPreview {
  group=new T.Group()
  private shots:{mesh:T.Object3D;velocity:T.Vector3;life:number}[]=[]
  private timer=0
  private volley=0
  private templates=new Map<number,T.Object3D>()
  private targetMaterial=new T.MeshBasicMaterial({color:0x67cfd5,transparent:true,opacity:.7})
  private target=new T.Group()
  private flashes=0
  private damage=0
  private label=document.createElement('canvas')
  private labelTexture:T.CanvasTexture
  private labelSprite:T.Sprite
  constructor(){
    this.label.width=512;this.label.height=128
    this.labelTexture=new T.CanvasTexture(this.label)
    this.labelSprite=new T.Sprite(new T.SpriteMaterial({map:this.labelTexture,transparent:true,depthTest:false}))
    this.labelSprite.scale.set(360,90,1)
    this.group.add(this.labelSprite)
    const ring=new T.Mesh(new T.RingGeometry(38,41,44),this.targetMaterial)
    this.target.add(ring)
    for(const sign of [-1,1]){
      const line=new T.Mesh(new T.PlaneGeometry(14,2),this.targetMaterial)
      line.position.x=sign*50;this.target.add(line)
    }
    this.group.add(this.target)
  }
  clear(){
    for(const s of this.shots)this.group.remove(s.mesh)
    this.shots=[];this.timer=0;this.volley=0
  }
  private basic(color:number,opacity=1,additive=false){
    return new T.MeshBasicMaterial({color,toneMapped:false,opacity,
      transparent:additive||opacity<1,blending:additive?T.AdditiveBlending:T.NormalBlending,depthWrite:!additive})
  }
  private part(group:T.Object3D,geometry:T.BufferGeometry,material:T.Material,x=0,y=0,rotation=0){
    const mesh=new T.Mesh(geometry,material)
    mesh.position.set(x,y,0);mesh.rotation.z=rotation
    group.add(mesh)
  }
  private projectile(id:number):T.Object3D {
    let template=this.templates.get(id)
    if(!template){
      template=new T.Group()
      const style=SHOT_STYLES[id]??SHOT_STYLES[0]
      if(id===0){
        // Vanguard: a long cyan pulse lance.
        this.part(template,new T.CapsuleGeometry(3.4,31,4,8),this.basic(style.glow,.55,true))
        this.part(template,new T.CapsuleGeometry(1.9,25,4,8),this.basic(style.core))
      }else if(id===1){
        // Gemini: short orange darts that leave from each wing pod.
        this.part(template,new T.CapsuleGeometry(2.3,15,4,8),this.basic(style.glow,.55,true))
        this.part(template,new T.ConeGeometry(2.5,15,6),this.basic(style.core),0,4)
      }else if(id===2){
        // Thunder: a heavy golden slug with a pointed tip.
        this.part(template,new T.CapsuleGeometry(5.2,38,4,8),this.basic(style.glow,.5,true))
        this.part(template,new T.CapsuleGeometry(3,33,4,8),this.basic(style.core))
        this.part(template,new T.ConeGeometry(4.2,14,6),this.basic(style.glow,.9),0,23)
      }else{
        // Halo: a violet energy orb wrapped in a luminous ring.
        this.part(template,new T.SphereGeometry(8.5,12,10),this.basic(style.glow,.35,true))
        this.part(template,new T.SphereGeometry(5.2,12,10),this.basic(style.core))
        this.part(template,new T.TorusGeometry(8.2,1.1,6,24),this.basic(style.glow,.95,true),0,0,.45)
      }
      this.templates.set(id,template)
    }
    return template.clone(true)
  }
  update(dt:number,ship:T.Group,id:number,level:number,active:boolean,range=430){
    this.group.visible=active
    if(!active){this.clear();return}
    ship.updateMatrixWorld(true)
    const direction=new T.Vector3(0,1,0).transformDirection(ship.matrixWorld)
    const origin=new T.Vector3(0,0,0).applyMatrix4(ship.matrixWorld)
    const endpoint=origin.clone().addScaledVector(direction,range)
    const style=SHOT_STYLES[id]??SHOT_STYLES[0]
    this.target.position.copy(endpoint)
    this.target.rotation.copy(ship.rotation)
    const stats=weaponStats(id,level),damage=Math.round(stats.power*10)/10
    if(this.damage!==damage){
      this.damage=damage
      const ctx=this.label.getContext('2d')!
      ctx.clearRect(0,0,512,128);ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='600 42px Ox, sans-serif';ctx.fillStyle=style.text
      ctx.shadowColor='#062939';ctx.shadowBlur=9
      ctx.fillText('LV.'+level+'  ·  HIT '+damage,256,64)
      this.labelTexture.needsUpdate=true
    }
    this.labelSprite.position.copy(endpoint).add(new T.Vector3(0,92,40))
    this.timer-=dt;this.flashes=Math.max(0,this.flashes-dt)
    if(this.timer<=0){
      this.timer+=weaponStats(id,level).interval
      for(const shot of weaponPattern(id,level,this.volley++)){
        const mesh=this.projectile(id)
        mesh.position.copy(new T.Vector3(shot.x/102,shot.y/102,.055).applyMatrix4(ship.matrixWorld))
        mesh.rotation.copy(ship.rotation)
        mesh.scale.x=mesh.scale.z=1+level*.13
        const velocity=direction.clone().multiplyScalar(1150)
        velocity.add(new T.Vector3(shot.vx*2,0,0).transformDirection(ship.matrixWorld).multiplyScalar(Math.abs(shot.vx)*2))
        this.shots.push({mesh,velocity,life:.7});this.group.add(mesh)
      }
    }
    for(let i=this.shots.length-1;i>=0;i--){
      const s=this.shots[i];s.life-=dt;s.mesh.position.addScaledVector(s.velocity,dt)
      const toward=new T.Vector3().subVectors(s.mesh.position,endpoint).dot(direction)
      if(toward>=0||s.life<=0){
        if(toward>=0)this.flashes=.065
        this.group.remove(s.mesh);this.shots.splice(i,1)
      }
    }
    this.targetMaterial.color.setHex(this.flashes?0xffffff:style.target)
    this.target.scale.setScalar(this.flashes?1.2:1)
  }
}
