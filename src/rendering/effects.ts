import type { Effect, Enemy, GameState, Shot, Warning } from '../types'

type ParticleKind = 'spark' | 'dust' | 'ring' | 'burst' | 'ember' | 'arc'
interface Particle {
  x:number; y:number; vx:number; vy:number; life:number; max:number
  size:number; color:string; kind:ParticleKind; drag:number; spin:number; angle:number
}
interface NumberPop { x:number; y:number; text:string; life:number; max:number; color:string; size:number }
interface ArcLine { x:number; y:number; x2:number; y2:number; life:number; max:number; color:string }

const TAU = Math.PI * 2
const clamp = (n:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, n))

const colors = {
  cyan:'#58e9ff', pale:'#d9fbff', blue:'#3b88ff', orange:'#ff9a3c', gold:'#ffe276',
  red:'#ff496b', pink:'#ff6fd8', violet:'#bd8cff', green:'#80ffbd', white:'#ffffff',
}

function rand(seed:number):number {
  // A cheap local generator keeps event bursts stable without touching game RNG.
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

function rgba(hex:string, alpha:number):string {
  const value = hex.replace('#','')
  const r = parseInt(value.slice(0,2),16)
  const g = parseInt(value.slice(2,4),16)
  const b = parseInt(value.slice(4,6),16)
  return `rgba(${r},${g},${b},${clamp(alpha,0,1)})`
}

function hexColor(kind:Shot['kind'], hostile:boolean):string {
  if (hostile) {
    if (kind === 'plasma') return colors.orange
    if (kind === 'orb') return colors.violet
    if (kind === 'missile') return colors.orange
    if (kind === 'mine') return colors.green
    return colors.red
  }
  if (kind === 'rocket') return colors.orange
  if (kind === 'pierce') return colors.gold
  if (kind === 'orb') return colors.violet
  if (kind === 'plasma') return colors.orange
  if (kind === 'rail') return colors.gold
  if (kind === 'laser') return colors.cyan
  if (kind === 'shard') return colors.pink
  return colors.cyan
}

export class Effects {
  private readonly ctx:CanvasRenderingContext2D
  private particles:Particle[] = []
  private numbers:NumberPop[] = []
  private arcs:ArcLine[] = []
  private now = 0
  private flashTime = 0
  private beamPulse = 0
  private quality = 2
  private serial = 1
  private worldWidth = 1
  private worldHeight = 1

  constructor(private canvas:HTMLCanvasElement) {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Effects requires a 2D canvas context')
    this.ctx = context
    this.ctx.lineCap = 'round'
    this.ctx.lineJoin = 'round'
  }

  reset():void {
    this.particles.length = 0
    this.numbers.length = 0
    this.arcs.length = 0
    this.now = 0
    this.flashTime = 0
    this.beamPulse = 0
  }

  event(e:Effect):void {
    this.serial += 1
    const seed = this.serial + e.x * .037 + e.y * .013
    switch (e.kind) {
      case 'hit':
        this.addRing(e.x,e.y,e.crit ? colors.gold : colors.cyan,e.crit ? 39 : 24,e.crit ? .28 : .20)
        this.addNumber(e.x,e.y - 26,String(e.damage ?? 0),e.crit ? colors.gold : colors.white,e.crit ? 25 : 20)
        this.sparks(e.x,e.y,e.crit ? 14 : 7,e.crit ? colors.gold : colors.cyan,seed, e.crit ? 130 : 90)
        break
      case 'kill':
        this.explosion(e.x,e.y,seed,false)
        break
      case 'bossKill':
        this.explosion(e.x,e.y,seed,true)
        this.addNumber(e.x,e.y - 74,'BOSS DOWN',colors.gold,29)
        break
      case 'hurt':
        this.flashTime = Math.max(this.flashTime,.18)
        this.sparks(e.x,e.y,24,colors.red,seed,180)
        this.addRing(e.x,e.y,colors.red,84,.40)
        break
      case 'shield':
        this.addRing(e.x,e.y,colors.cyan,62,.42)
        this.sparks(e.x,e.y,20,colors.cyan,seed,130)
        break
      case 'fire':
        this.sparks(e.x,e.y,6,colors.pale,seed,110)
        this.addRing(e.x,e.y,colors.cyan,21,.13)
        break
      case 'enemyFire':
        this.sparks(e.x,e.y,8,colors.orange,seed,110)
        this.addRing(e.x,e.y,colors.orange,26,.15)
        break
      case 'beam':
        this.beamPulse = .8
        this.addRing(e.x,e.y,colors.cyan,100,.45)
        this.sparks(e.x,e.y,26,colors.cyan,seed,240)
        break
      case 'arc':
        if (e.x2 !== undefined && e.y2 !== undefined) this.arcs.push({x:e.x,y:e.y,x2:e.x2,y2:e.y2,life:.22,max:.22,color:colors.violet})
        this.sparks(e.x2 ?? e.x,e.y2 ?? e.y,6,colors.violet,seed,120)
        break
      case 'heal':
        this.addRing(e.x,e.y,colors.green,64,.62)
        this.sparks(e.x,e.y,18,colors.green,seed,120)
        this.addNumber(e.x,e.y-46,'+' + String(e.damage ?? 1),colors.green,24)
        break
      case 'ready':
        this.addRing(e.x,e.y,colors.gold,48,.5)
        this.addNumber(e.x,e.y-40,'READY',colors.gold,18)
        break
      case 'resource':
        this.addNumber(e.x,e.y-12,'+'+(e.damage??0)+' ◈',colors.gold,18)
        this.addRing(e.x,e.y,colors.gold,24,.24)
        break
      case 'wave':
        this.addNumber(e.x,e.y,'WAVE',colors.cyan,20)
        break
      case 'boss':
        this.addNumber(e.x,e.y,'BOSS SIGNAL',colors.red,20)
        this.addRing(e.x,e.y,colors.red,96,.8)
        break
      case 'phase':
        this.addNumber(e.x,e.y-62,'PHASE '+String(e.damage??2),colors.red,26)
        this.addRing(e.x,e.y,colors.red,150,.6)
        this.sparks(e.x,e.y,24,colors.orange,seed,180)
        break
      case 'echo':
        this.addRing(e.x,e.y,colors.cyan,Number(e.damage??320),.62)
        this.addRing(e.x,e.y,colors.pale,Number(e.damage??320)*.62,.46)
        this.sparks(e.x,e.y,34,colors.cyan,seed,260)
        this.addNumber(e.x,e.y-72,'PHASE ECHO',colors.cyan,22)
        break
      case 'orbital':
        if (e.x2!==undefined && e.y2!==undefined) {
          this.arcs.push({x:e.x,y:e.y,x2:e.x2,y2:e.y2,life:.38,max:.38,color:colors.gold})
          this.addRing(e.x2,e.y2,colors.gold,72,.38)
          this.sparks(e.x2,e.y2,22,colors.gold,seed,190)
          this.addNumber(e.x2,e.y2-52,'ORBITAL',colors.gold,20)
        }
        break
      case 'shieldBreak':
        this.flashTime=Math.max(this.flashTime,.1)
        this.addRing(e.x,e.y,colors.pink,e.damage?118:92,.5)
        this.sparks(e.x,e.y,26,colors.pink,seed,210)
        this.addNumber(e.x,e.y-58,e.damage?'FORCE BREAK':'PHASE DOWN',colors.pink,21)
        break
      case 'shieldRestore':
        this.addRing(e.x,e.y,colors.violet,130,.62)
        this.addRing(e.x,e.y,colors.cyan,88,.42)
        this.sparks(e.x,e.y,22,colors.violet,seed,170)
        this.addNumber(e.x,e.y-50,'FORCE ONLINE',colors.violet,19)
        break
      case 'berserk':
        this.flashTime=Math.max(this.flashTime,.2)
        this.addNumber(e.x,e.y-84,'BERSERK',colors.gold,34)
        this.addRing(e.x,e.y,colors.gold,190,.72)
        this.addRing(e.x,e.y,colors.red,135,.55)
        this.sparks(e.x,e.y,42,colors.orange,seed,290)
        break
    }
  }

  draw(g:GameState, deltaSeconds:number, quality:number, flash:boolean):void {
    this.quality = clamp(Math.round(quality),0,2)
    const dt = clamp(deltaSeconds,0,.08)
    this.now += dt
    this.beamPulse = Math.max(0,this.beamPulse-dt)
    this.flashTime = Math.max(0,this.flashTime-dt)
    this.worldWidth = Math.max(1,g.width)
    this.worldHeight = Math.max(1,g.height)
    const sx = this.canvas.width / this.worldWidth
    const sy = this.canvas.height / this.worldHeight
    this.ctx.setTransform(sx,0,0,sy,0,0)
    this.ctx.clearRect(0,0,this.worldWidth,this.worldHeight)
    this.ctx.globalCompositeOperation = 'source-over'

    this.drawWarnings(g.warnings)
    this.drawPickups(g)
    this.drawBeam(g)
    this.drawShots(g.shots,g.shipId)
    this.drawBossForcefields(g.enemies)
    this.drawBars(g.enemies)
    this.drawShield(g)
    this.drawParticles(dt)
    this.drawArcs(dt)
    this.drawNumbers(dt)

    if (flash && this.flashTime > 0) {
      this.ctx.fillStyle = rgba(colors.red,Math.min(.19,this.flashTime * .9))
      this.ctx.fillRect(0,0,this.worldWidth,this.worldHeight)
    }
  }

  private drawPickups(g:GameState){
    const c=this.ctx
    c.save()
    for(const drop of g.pickups){
      c.save();c.translate(drop.x,drop.y)
      c.rotate(drop.age*.8)
      const r=drop.value>=40?16:drop.value>=10?12:8
      c.shadowColor='#ffc862';c.shadowBlur=16
      c.fillStyle='#ffd587';c.strokeStyle='#fff5ce';c.lineWidth=1.5
      c.beginPath();c.moveTo(0,-r);c.lineTo(r*.7,0);c.lineTo(0,r);c.lineTo(-r*.7,0);c.closePath()
      c.fill();c.stroke()
      c.restore()
    }
    c.restore()
  }

  private addRing(x:number,y:number,color:string,size:number,life:number):void {
    this.addParticle({x,y,vx:0,vy:0,life,max:life,size,color,kind:'ring',drag:1,spin:0,angle:0})
  }

  private addParticle(p:Particle):void {
    const max = this.quality === 0 ? 340 : this.quality === 1 ? 620 : 920
    if (this.particles.length >= max) {
      // Rings and sparks are expendable. Preserve the newest burst by evicting
      // the particle with the least remaining life.
      let index = 0
      for (let i=1;i<this.particles.length;i++) if (this.particles[i].life < this.particles[index].life) index=i
      this.particles[index] = p
    } else this.particles.push(p)
  }

  private sparks(x:number,y:number,count:number,color:string,seed:number,speed:number):void {
    const amount = this.quality === 0 ? Math.ceil(count*.45) : this.quality === 1 ? Math.ceil(count*.75) : count
    for (let i=0;i<amount;i++) {
      const a = rand(seed+i*2.31)*TAU
      const velocity = speed * (.42 + rand(seed+i*4.17)*.78)
      const life = .18 + rand(seed+i*6.9)*.35
      this.addParticle({x,y,vx:Math.cos(a)*velocity,vy:Math.sin(a)*velocity,life,max:life,
        size:1.4+rand(seed+i*8.4)*3.2,color,kind:'spark',drag:.90,spin:0,angle:a})
    }
  }

  private explosion(x:number,y:number,seed:number,boss:boolean):void {
    const count = boss ? 90 : 33
    const color = boss ? colors.gold : colors.orange
    this.addRing(x,y,boss ? colors.gold : colors.orange,boss ? 180 : 92,boss ? .78 : .40)
    this.addRing(x,y,boss ? colors.red : colors.cyan,boss ? 114 : 55,boss ? .50 : .25)
    this.sparks(x,y,count,color,seed,boss ? 330 : 230)
    for (let i=0;i<(boss ? 24 : 7);i++) {
      const a = rand(seed+31+i)*TAU
      const life = .45 + rand(seed+37+i)*.50
      this.addParticle({x,y,vx:Math.cos(a)*(50+rand(seed+39+i)*100),vy:Math.sin(a)*(50+rand(seed+41+i)*100),life,max:life,
        size:boss ? 4+rand(seed+i)*7 : 2+rand(seed+i)*4,color:i%3===0?colors.red:color,kind:'ember',drag:.96,spin:0,angle:a})
    }
  }

  private addNumber(x:number,y:number,text:string,color:string,size:number):void {
    if (this.numbers.length > 40) this.numbers.shift()
    this.numbers.push({x,y,text,life:1.0,max:1.0,color,size})
  }

  private drawWarnings(warnings:Warning[]):void {
    const ctx=this.ctx
    for (const w of warnings) {
      const color=w.active ? colors.red : colors.orange
      const alpha=w.active ? .90 : .38 + .16*Math.sin(this.now*12)
      const dx=w.x2-w.x,dy=w.y2-w.y,len=Math.hypot(dx,dy)||1
      const ux=dx/len,uy=dy/len
      ctx.save()
      ctx.globalCompositeOperation='lighter'
      ctx.setLineDash(w.active ? [] : [14,12])
      ctx.lineWidth=w.active ? w.width*.60 : 3
      ctx.strokeStyle=rgba(color,alpha*.26)
      ctx.beginPath();ctx.moveTo(w.x,w.y);ctx.lineTo(w.x2,w.y2);ctx.stroke()
      ctx.lineWidth=w.active ? Math.max(2,w.width*.10) : 1
      ctx.strokeStyle=rgba(color,alpha)
      ctx.beginPath();ctx.moveTo(w.x,w.y);ctx.lineTo(w.x2,w.y2);ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle=rgba(color,alpha)
      ctx.beginPath();ctx.arc(w.x,w.y,5+Math.sin(this.now*15)*2,0,TAU);ctx.fill()
      if (!w.active) {
        ctx.font='600 12px Oxanium, sans-serif';ctx.textAlign='left';ctx.fillText('LOCK',w.x+10,w.y-8)
      }
      if (w.active) {
        ctx.strokeStyle=rgba(colors.white,.7);ctx.lineWidth=2
        ctx.beginPath();ctx.moveTo(w.x-8,w.y);ctx.lineTo(w.x+8,w.y);ctx.stroke()
      }
      ctx.restore()
    }
  }

  private drawBeam(g:GameState):void {
    const p=g.player
    if (p.beam <= 0 && this.beamPulse <= 0) return
    const ctx=this.ctx
    if (g.shipId!==3) {
      // Non-beam ultimates pulse around the ship instead of drawing the beam.
      if (p.beam<=0) return
      const color=g.shipId===0?colors.cyan:g.shipId===1?colors.orange:colors.gold
      const radius=52+Math.sin(this.now*15)*8
      ctx.save();ctx.globalCompositeOperation='lighter'
      ctx.strokeStyle=rgba(color,.55+.25*Math.sin(this.now*22));ctx.lineWidth=3
      ctx.beginPath();ctx.arc(p.x,p.y,radius,0,TAU);ctx.stroke()
      ctx.strokeStyle=rgba(color,.18);ctx.lineWidth=9
      ctx.beginPath();ctx.arc(p.x,p.y,radius+6,0,TAU);ctx.stroke()
      ctx.restore()
      return
    }
    const progress=p.beam>0 ? 1 : this.beamPulse/.8
    const width=Math.min(912,this.worldWidth*.57)
    const alpha=.18 + .12*Math.sin(this.now*42)
    ctx.save();ctx.globalCompositeOperation='lighter'
    const grad=ctx.createLinearGradient(p.x-width/2,0,p.x+width/2,0)
    grad.addColorStop(0,'rgba(52,193,255,0)');grad.addColorStop(.25,rgba(colors.cyan,alpha*.28))
    grad.addColorStop(.5,rgba(colors.pale,alpha));grad.addColorStop(.75,rgba(colors.cyan,alpha*.28));grad.addColorStop(1,'rgba(52,193,255,0)')
    ctx.fillStyle=grad;ctx.fillRect(p.x-width/2,0,width,p.y+30)
    ctx.fillStyle=rgba(colors.cyan,.11+progress*.10);ctx.fillRect(p.x-36*progress,0,72*progress,p.y+30)
    ctx.fillStyle=rgba(colors.white,.72);ctx.fillRect(p.x-3,0,6,p.y+30)
    for(let i=0;i<5;i++) {
      const y=(this.now*740+i*190)%Math.max(100,p.y+20)
      ctx.fillStyle=rgba(colors.pale,.3);ctx.fillRect(p.x-7,y,14,26+progress*24)
    }
    ctx.restore()
  }

  private drawShots(shots:Shot[],shipId:number):void {
    const ctx=this.ctx
    ctx.save();ctx.globalCompositeOperation='lighter'
    for (const s of shots) {
      if (s.hostile||s.kind==='rocket'||s.kind==='plasma'||s.kind==='bolt') this.drawBasicShot(s)
      else if (s.kind==='laser') this.drawLaserShot(s)
      else if (s.kind==='rail') this.drawRailShot(s)
      else if (s.kind==='shard') this.drawShardShot(s)
      else this.drawShipShot(s,shipId)
    }
    ctx.restore()
  }

  private drawBasicShot(s:Shot):void {
    const ctx=this.ctx
    const color=hexColor(s.kind,s.hostile)
    if (s.kind==='mine') {
      const r=Math.max(11,s.r*1.25)
      const pulse=.5+.5*Math.sin(this.now*11+s.x*.05)
      ctx.strokeStyle=rgba(color,.22);ctx.lineWidth=6
      ctx.beginPath();ctx.arc(s.x,s.y,r+5+pulse*4,0,TAU);ctx.stroke()
      ctx.fillStyle=rgba(colors.pink,.23);ctx.beginPath();ctx.arc(s.x,s.y,r,0,TAU);ctx.fill()
      ctx.strokeStyle=rgba(color,.95);ctx.lineWidth=2
      ctx.beginPath();ctx.arc(s.x,s.y,r,0,TAU);ctx.stroke()
      ctx.save();ctx.translate(s.x,s.y);ctx.rotate(this.now*2.4+s.x*.01)
      ctx.strokeStyle=rgba(colors.pale,.8);ctx.lineWidth=1.5
      for(let i=0;i<4;i++) {
        const a=i*Math.PI/2
        ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.5,Math.sin(a)*r*.5)
        ctx.lineTo(Math.cos(a)*r*.9,Math.sin(a)*r*.9);ctx.stroke()
      }
      ctx.restore()
      ctx.fillStyle=rgba(colors.white,.95);ctx.beginPath();ctx.arc(s.x,s.y,3+pulse*1.5,0,TAU);ctx.fill()
      return
    }
    const speed=Math.hypot(s.vx,s.vy)||1
    const ux=s.vx/speed,uy=s.vy/speed
    const length=s.kind==='rocket'?34:s.kind==='missile'?31:s.kind==='plasma'?28:Math.max(20,s.r*3.4)
    ctx.strokeStyle=rgba(color,.18);ctx.lineWidth=Math.max(5,s.r*2.5)
    ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*4,s.y+uy*4);ctx.stroke()
    ctx.strokeStyle=rgba(color,.95);ctx.lineWidth=Math.max(2,s.r*.75)
    ctx.beginPath();ctx.moveTo(s.x-ux*length*.75,s.y-uy*length*.75);ctx.lineTo(s.x+ux*3,s.y+uy*3);ctx.stroke()
    ctx.fillStyle=colors.white;ctx.beginPath();ctx.arc(s.x+ux*2,s.y+uy*2,Math.max(1.5,s.r*.46),0,TAU);ctx.fill()
    if (s.kind==='rocket'||s.kind==='missile') {
      ctx.strokeStyle=rgba(colors.orange,.95);ctx.lineWidth=2
      ctx.beginPath();ctx.moveTo(s.x-ux*12-uy*5,s.y-uy*12+ux*5);ctx.lineTo(s.x-ux*12+uy*5,s.y-uy*12-ux*5);ctx.stroke()
    }
  }

  private drawBossForcefields(enemies:Enemy[]):void {
    const ctx=this.ctx
    for(const e of enemies) {
      if(e.kind!=='boss' || !e.maxShield || e.shieldMode==='none') continue
      const ratio=clamp((e.shield??0)/e.maxShield,0,1)
      const radius=Math.max(e.w*.66,e.h*1.02)+10+Math.sin(this.now*3+e.id)*3
      const broken=(e.shieldBreak??0)>0
      const active=!!e.shieldActive && ratio>0
      const color=e.shieldMode==='phase' ? colors.violet : colors.gold
      ctx.save();ctx.globalCompositeOperation='lighter'
      if(active) {
        const alpha=.28+ratio*.28
        ctx.setLineDash([18,9,5,9]);ctx.lineDashOffset=-this.now*38
        ctx.strokeStyle=rgba(color,alpha);ctx.lineWidth=3
        ctx.beginPath();ctx.ellipse(e.x,e.y,radius,radius*.78,0,0,TAU);ctx.stroke()
        ctx.setLineDash([]);ctx.strokeStyle=rgba(color,.12);ctx.lineWidth=13
        ctx.beginPath();ctx.ellipse(e.x,e.y,radius,radius*.78,0,0,TAU);ctx.stroke()
        ctx.fillStyle=rgba(color,.06);ctx.beginPath();ctx.ellipse(e.x,e.y,radius,radius*.78,0,0,TAU);ctx.fill()
      } else if(broken) {
        ctx.setLineDash([4,14]);ctx.lineDashOffset=this.now*24
        ctx.strokeStyle=rgba(colors.pink,.42+.18*Math.sin(this.now*14));ctx.lineWidth=2
        ctx.beginPath();ctx.ellipse(e.x,e.y,radius,radius*.78,0,0,TAU);ctx.stroke()
      } else if(e.shieldMode==='phase') {
        ctx.setLineDash([8,18]);ctx.lineDashOffset=-this.now*12
        ctx.strokeStyle=rgba(color,.22);ctx.lineWidth=2
        ctx.beginPath();ctx.ellipse(e.x,e.y,radius*.9,radius*.7,0,0,TAU);ctx.stroke()
      }
      ctx.restore()
    }
  }

  private drawLaserShot(s:Shot):void {
    const ctx=this.ctx
    const speed=Math.hypot(s.vx,s.vy)||1
    const ux=s.vx/speed,uy=s.vy/speed
    const length=54+s.r*3.2
    ctx.strokeStyle=rgba(colors.blue,.25);ctx.lineWidth=Math.max(7,s.r*2.1)
    ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*7,s.y+uy*7);ctx.stroke()
    ctx.strokeStyle=rgba(colors.cyan,.94);ctx.lineWidth=Math.max(2.2,s.r*.48)
    ctx.beginPath();ctx.moveTo(s.x-ux*length*.88,s.y-uy*length*.88);ctx.lineTo(s.x+ux*6,s.y+uy*6);ctx.stroke()
    ctx.strokeStyle=rgba(colors.white,.98);ctx.lineWidth=Math.max(1.1,s.r*.2)
    ctx.beginPath();ctx.moveTo(s.x-ux*length*.58,s.y-uy*length*.58);ctx.lineTo(s.x+ux*4,s.y+uy*4);ctx.stroke()
    // Forked stabilizers distinguish continuous pulse lasers from ballistic tracers.
    const nx=-uy,ny=ux
    ctx.strokeStyle=rgba(colors.pale,.68);ctx.lineWidth=1.2
    for (const side of [-1,1]) {
      ctx.beginPath()
      ctx.moveTo(s.x-ux*length*.72+nx*side*4,s.y-uy*length*.72+ny*side*4)
      ctx.lineTo(s.x-ux*length*.42,s.y-uy*length*.42);ctx.stroke()
    }
    ctx.fillStyle=rgba(colors.white,.98);ctx.beginPath();ctx.arc(s.x+ux*3,s.y+uy*3,Math.max(1.4,s.r*.32),0,TAU);ctx.fill()
  }

  private drawRailShot(s:Shot):void {
    const ctx=this.ctx
    const speed=Math.hypot(s.vx,s.vy)||1
    const ux=s.vx/speed,uy=s.vy/speed
    const length=82+s.r*4.5
    ctx.strokeStyle=rgba(colors.blue,.2);ctx.lineWidth=Math.max(10,s.r*2.2)
    ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*8,s.y+uy*8);ctx.stroke()
    ctx.strokeStyle=rgba(colors.gold,.92);ctx.lineWidth=Math.max(3.4,s.r*.58)
    ctx.beginPath();ctx.moveTo(s.x-ux*length*.92,s.y-uy*length*.92);ctx.lineTo(s.x+ux*6,s.y+uy*6);ctx.stroke()
    ctx.strokeStyle=rgba(colors.white,.98);ctx.lineWidth=Math.max(1.6,s.r*.24)
    ctx.beginPath();ctx.moveTo(s.x-ux*length*.72,s.y-uy*length*.72);ctx.lineTo(s.x+ux*5,s.y+uy*5);ctx.stroke()
    // A slim magnetic sleeve around the slug sells the railgun identity.
    ctx.strokeStyle=rgba(colors.cyan,.58);ctx.lineWidth=1.4
    for (const side of [-1,1]) {
      ctx.beginPath()
      ctx.moveTo(s.x-ux*length*.52-uy*side*s.r*.9,s.y-uy*length*.52+ux*side*s.r*.9)
      ctx.lineTo(s.x-ux*length*.72-uy*side*s.r*.9,s.y-uy*length*.72+ux*side*s.r*.9)
      ctx.stroke()
    }
  }

  private drawShardShot(s:Shot):void {
    const ctx=this.ctx
    const speed=Math.hypot(s.vx,s.vy)||1
    const ux=s.vx/speed,uy=s.vy/speed
    const r=Math.max(5,s.r*1.45)
    const tail=22+r*1.2
    ctx.strokeStyle=rgba(colors.pink,.25);ctx.lineWidth=r*1.3
    ctx.beginPath();ctx.moveTo(s.x-ux*tail,s.y-uy*tail);ctx.lineTo(s.x+ux*3,s.y+uy*3);ctx.stroke()
    ctx.fillStyle=rgba(colors.violet,.95)
    ctx.beginPath();ctx.moveTo(s.x+ux*r,s.y+uy*r)
    ctx.lineTo(s.x-uy*r*.62,s.y+ux*r*.62)
    ctx.lineTo(s.x-ux*r*.66,s.y-uy*r*.66)
    ctx.lineTo(s.x+uy*r*.62,s.y-ux*r*.62);ctx.closePath();ctx.fill()
    ctx.fillStyle=rgba(colors.white,.98);ctx.beginPath();ctx.arc(s.x,s.y,r*.34,0,TAU);ctx.fill()
  }

  private drawShipShot(s:Shot,shipId:number):void {
    const ctx=this.ctx
    const speed=Math.hypot(s.vx,s.vy)||1
    const ux=s.vx/speed,uy=s.vy/speed
    if (shipId===0) {
      // Vanguard pulse lance with forked tail stabilizers.
      const length=34+s.r*1.4
      ctx.strokeStyle=rgba(colors.blue,.22);ctx.lineWidth=s.r*1.5
      ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*5,s.y+uy*5);ctx.stroke()
      ctx.strokeStyle=rgba(colors.cyan,.92);ctx.lineWidth=Math.max(2.2,s.r*.5)
      ctx.beginPath();ctx.moveTo(s.x-ux*length*.86,s.y-uy*length*.86);ctx.lineTo(s.x+ux*4,s.y+uy*4);ctx.stroke()
      ctx.strokeStyle=rgba(colors.white,.98);ctx.lineWidth=Math.max(1.3,s.r*.24)
      ctx.beginPath();ctx.moveTo(s.x-ux*length*.62,s.y-uy*length*.62);ctx.lineTo(s.x+ux*3,s.y+uy*3);ctx.stroke()
      const nx=-uy,ny=ux
      ctx.strokeStyle=rgba(colors.pale,.6);ctx.lineWidth=1.2
      for (const side of [-1,1]) {
        ctx.beginPath()
        ctx.moveTo(s.x-ux*length*.78+nx*side*3,s.y-uy*length*.78+ny*side*3)
        ctx.lineTo(s.x-ux*length*.55,s.y-uy*length*.55);ctx.stroke()
      }
    } else if (shipId===1) {
      // Gemini compact orange dart with split embers behind it.
      const length=16+s.r*.8
      ctx.strokeStyle=rgba(colors.orange,.25);ctx.lineWidth=Math.max(4,s.r)
      ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*5,s.y+uy*5);ctx.stroke()
      ctx.strokeStyle=rgba(colors.gold,.95);ctx.lineWidth=Math.max(2,s.r*.42)
      ctx.beginPath();ctx.moveTo(s.x-ux*length*.7,s.y-uy*length*.7);ctx.lineTo(s.x+ux*4,s.y+uy*4);ctx.stroke()
      ctx.fillStyle=rgba(colors.white,.98);ctx.beginPath();ctx.arc(s.x+ux*3,s.y+uy*3,Math.max(1.4,s.r*.35),0,TAU);ctx.fill()
      const nx=-uy,ny=ux
      ctx.strokeStyle=rgba(colors.orange,.8);ctx.lineWidth=1.5
      for (const side of [-1,1]) {
        ctx.beginPath()
        ctx.moveTo(s.x-ux*length*.55+nx*side*2.6,s.y-uy*length*.55+ny*side*2.6)
        ctx.lineTo(s.x-ux*length*1.1+nx*side*4,s.y-uy*length*1.1+ny*side*4);ctx.stroke()
      }
    } else if (shipId===2) {
      // Thunder heavy golden rail slug.
      const boost=((s as {pierce?:number}).pierce??0)>20?1.5:1
      const length=(38+s.r*2.2)*boost
      ctx.strokeStyle=rgba(colors.orange,.24);ctx.lineWidth=Math.max(8,s.r*1.5)
      ctx.beginPath();ctx.moveTo(s.x-ux*length,s.y-uy*length);ctx.lineTo(s.x+ux*7,s.y+uy*7);ctx.stroke()
      ctx.strokeStyle=rgba(colors.gold,.95);ctx.lineWidth=Math.max(3.5,s.r*.6)
      ctx.beginPath();ctx.moveTo(s.x-ux*length*.86,s.y-uy*length*.86);ctx.lineTo(s.x+ux*6,s.y+uy*6);ctx.stroke()
      ctx.strokeStyle=rgba(colors.white,.98);ctx.lineWidth=Math.max(1.8,s.r*.28)
      ctx.beginPath();ctx.moveTo(s.x-ux*length*.62,s.y-uy*length*.62);ctx.lineTo(s.x+ux*4,s.y+uy*4);ctx.stroke()
      ctx.fillStyle=rgba(colors.gold,.95)
      ctx.beginPath();ctx.moveTo(s.x+ux*8,s.y+uy*8)
      ctx.lineTo(s.x-ux*2-uy*4,s.y-uy*2+ux*4)
      ctx.lineTo(s.x-ux*2+uy*4,s.y-uy*2-ux*4);ctx.closePath();ctx.fill()
    } else {
      // Halo violet energy orb with a rotating halo ring.
      const r=Math.max(5,s.r)
      const glow=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,r*2.6)
      glow.addColorStop(0,rgba(colors.pale,.95));glow.addColorStop(.35,rgba(colors.violet,.62));glow.addColorStop(1,'rgba(120,80,255,0)')
      ctx.fillStyle=glow;ctx.beginPath();ctx.arc(s.x,s.y,r*2.6,0,TAU);ctx.fill()
      ctx.fillStyle=rgba(colors.white,.98);ctx.beginPath();ctx.arc(s.x,s.y,r*.58,0,TAU);ctx.fill()
      ctx.save();ctx.translate(s.x,s.y);ctx.rotate(this.now*9+s.x*.02);ctx.scale(1,.55)
      ctx.strokeStyle=rgba(colors.violet,.92);ctx.lineWidth=Math.max(1.5,r*.22)
      ctx.beginPath();ctx.arc(0,0,r*1.45,0,TAU);ctx.stroke()
      ctx.strokeStyle=rgba(colors.pale,.7);ctx.lineWidth=1
      ctx.beginPath();ctx.arc(0,0,r*1.95,0,TAU);ctx.stroke()
      ctx.restore()
    }
  }

  private drawBars(enemies:Enemy[]):void {
    const ctx=this.ctx
    for (const e of enemies) {
      if (e.kind==='boss' || e.hp<=0 || e.y < -e.h) continue
      const width=Math.max(34,e.w*.72),x=e.x-width/2,y=e.y-e.h*.53-10
      const ratio=clamp(e.hp/e.maxHp,0,1)
      ctx.fillStyle='rgba(2,8,19,.82)';ctx.fillRect(x-1,y-1,width+2,6)
      ctx.fillStyle=ratio<.3?colors.red:e.kind==='elite'?colors.gold:colors.cyan
      ctx.fillRect(x,y,width*ratio,4)
      ctx.fillStyle='rgba(190,229,255,.18)';ctx.fillRect(x,y+4,width,1)
      if (e.mark) {
        ctx.fillStyle=colors.gold
        for(let i=0;i<Math.min(3,e.mark);i++){
          const mx=x+width-8-i*9
          ctx.beginPath();ctx.moveTo(mx,y-3);ctx.lineTo(mx+4,y-7);ctx.lineTo(mx+8,y-3);ctx.lineTo(mx+4,y+1);ctx.closePath();ctx.fill()
        }
      }
    }
  }

  private drawShield(g:GameState):void {
    const p=g.player
    if (p.shield<=0 && p.invuln<=0) return
    const ctx=this.ctx
    const radius=31+Math.sin(this.now*5)*2
    ctx.save();ctx.globalCompositeOperation='lighter'
    const alpha=p.invuln>0 ? .74 : .30
    ctx.strokeStyle=rgba(p.invuln>0?colors.white:colors.cyan,alpha)
    ctx.lineWidth=p.invuln>0?3:2
    ctx.beginPath();ctx.arc(p.x,p.y,radius,-Math.PI*.84,Math.PI*.84);ctx.stroke()
    ctx.strokeStyle=rgba(colors.cyan,.17);ctx.lineWidth=7
    ctx.beginPath();ctx.arc(p.x,p.y,radius+2,-Math.PI*.74,Math.PI*.70);ctx.stroke()
    if (p.shield>0) {
      ctx.font='700 11px Oxanium, sans-serif';ctx.textAlign='center';ctx.fillStyle=rgba(colors.pale,.8)
      ctx.fillText('SHIELD ×'+p.shield,p.x,p.y+43)
    }
    ctx.restore()
  }

  private drawParticles(dt:number):void {
    const ctx=this.ctx
    ctx.save();ctx.globalCompositeOperation='lighter'
    const alive:Particle[]=[]
    for(const p of this.particles) {
      p.life-=dt
      if(p.life<=0) continue
      const age=1-p.life/p.max
      p.x+=p.vx*dt;p.y+=p.vy*dt;p.vx*=Math.pow(p.drag,dt*60);p.vy*=Math.pow(p.drag,dt*60)
      p.angle+=p.spin*dt
      const alpha=Math.sin(Math.PI*clamp(p.life/p.max,0,1))
      if(p.kind==='ring') {
        const radius=p.size*(.55+age*1.25)
        ctx.strokeStyle=rgba(p.color,alpha*.75);ctx.lineWidth=Math.max(1.2,3*(1-age))
        ctx.beginPath();ctx.arc(p.x,p.y,radius,0,TAU);ctx.stroke()
      } else if(p.kind==='spark') {
        const len=p.size*(2+age*3)
        const speed=Math.hypot(p.vx,p.vy)||1
        ctx.strokeStyle=rgba(p.color,alpha);ctx.lineWidth=Math.max(.7,p.size*(1-age*.4))
        ctx.beginPath();ctx.moveTo(p.x-p.vx/speed*len,p.y-p.vy/speed*len);ctx.lineTo(p.x+p.vx/speed*p.size*.12,p.y+p.vy/speed*p.size*.12);ctx.stroke()
      } else if(p.kind==='ember') {
        ctx.fillStyle=rgba(p.color,alpha);ctx.beginPath();ctx.arc(p.x,p.y,p.size*(.35+alpha*.65),0,TAU);ctx.fill()
      } else {
        ctx.fillStyle=rgba(p.color,alpha*.6);ctx.beginPath();ctx.arc(p.x,p.y,p.size*(1-age),0,TAU);ctx.fill()
      }
      alive.push(p)
    }
    this.particles=alive
    ctx.restore()
  }

  private drawArcs(dt:number):void {
    const ctx=this.ctx
    const alive:ArcLine[]=[]
    ctx.save();ctx.globalCompositeOperation='lighter'
    for(const a of this.arcs) {
      a.life-=dt;if(a.life<=0)continue
      const fade=a.life/a.max,dx=a.x2-a.x,dy=a.y2-a.y,len=Math.hypot(dx,dy)||1
      const nx=-dy/len,ny=dx/len
      ctx.strokeStyle=rgba(a.color,fade*.35);ctx.lineWidth=8
      ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(a.x2,a.y2);ctx.stroke()
      ctx.strokeStyle=rgba(colors.pale,fade);ctx.lineWidth=2
      ctx.beginPath();ctx.moveTo(a.x,a.y)
      const segments=Math.max(3,Math.floor(len/45))
      for(let i=1;i<=segments;i++) {
        const t=i/segments,off=(i===segments?0:Math.sin(i*9+this.now*70)*10)
        ctx.lineTo(a.x+dx*t+nx*off,a.y+dy*t+ny*off)
      }
      ctx.stroke();alive.push(a)
    }
    this.arcs=alive;ctx.restore()
  }

  private drawNumbers(dt:number):void {
    const ctx=this.ctx
    const alive:NumberPop[]=[]
    ctx.save();ctx.textAlign='center';ctx.globalCompositeOperation='lighter'
    for(const n of this.numbers) {
      n.life-=dt;if(n.life<=0)continue
      const t=1-n.life/n.max
      ctx.globalAlpha=clamp(n.life/.28,0,1)
      ctx.font=`800 ${n.size}px Oxanium, sans-serif`
      ctx.strokeStyle='rgba(1,8,20,.85)';ctx.lineWidth=4;ctx.strokeText(n.text,n.x,n.y-t*34)
      ctx.fillStyle=n.color;ctx.fillText(n.text,n.x,n.y-t*34)
      alive.push(n)
    }
    ctx.globalAlpha=1;ctx.restore();this.numbers=alive
  }
}
