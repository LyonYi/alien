import type { Choice, Controls, Drone, DroneKind, Effect, Enemy, GameState, Kind, Phase, Shot, ShotKind, Warning } from '../types'
import { BOSS_REWARDS, CARDS, ENEMY_STATS, SHIPS, SUPPLIES } from './data'
import { clamp, Encounters } from './encounters'
import { isEnergyShot, weaponStats, weaponPattern, type GlobalSkills } from './progression'

type Round = Shot & {
  power:number; charge:number; pierce:number; hits?:number[]; drone:boolean; tracking?:Enemy
}

const sq = (n:number) => n*n
const distance = (a:{x:number;y:number}, b:{x:number;y:number}) => sq(a.x-b.x)+sq(a.y-b.y)
const SHIP_PRIMARY:ShotKind[] = ['laser','bullet','rail','orb']
const WING_CARD:Record<string,DroneKind> = {
  swarm:'pulse', rapid:'pulse', relay:'pulse', cannon:'rail', rocket:'seeker', intercept:'aegis',
}

// Independent streams: critical hits and enemy activity never perturb drafts.
function rng(seed:number) {
  let value = seed >>> 0
  return () => {
    value = (Math.imul(1664525, value)+1013904223) >>> 0
    return value / 4294967296
  }
}

export class Game implements GameState {
  phase:Phase = 'battle'
  sector=0; wave=1; cycle=0; elite=false
  waveTheme=''; waveThemeDesc=''; waveModifier=''
  time=0; kills=0; score=0; damage=0; combo=0; bestCombo=0; bosses=0
  xp=0; xpNeed=100; upgrades=0
  player:{x:number;y:number;vx:number;vy:number;hp:number;maxHp:number;shield:number;invuln:number;energy:number;beam:number}
  pickups:import('../types').Pickup[]=[]
  earned=0
  sceneFrom=0;sceneBlend=1
  private pickupId=0
  private travelTime=0
  private protectedInvuln=0
  private destination:'route'|'sector'|'victory'='route'
  enemies:Enemy[] = []
  shots:Shot[] = []
  warnings:Warning[] = []
  drones:Drone[] = []
  levels:Record<string,number> = {}
  events:Effect[] = []
  choices:Choice[] = []

  private encounters: Encounters
  private roll:()=>number
  private draft:()=>number
  private pendingLevels=0
  private comboTimer=0
  private repairProgress=0
  private weaponTimer=0
  private beamTick=0
  private arcTick=0
  private heat=0
  private volley=0
  private rage=0
  private prismTimer=0
  private wingBonus=0
  private echoRank=0
  private prismRank=0
  private orbitalRank=0
  private orbitalTimer=5
  private salvoVolley=0
  private afterReward:'sector'|'victory'='sector'
  private accumulator=0

  constructor(public shipId:number, public seed:number, public width=1600, public height=900,
    public skills:GlobalSkills={arsenal:0,plating:0,magnet:0}) {
    if (!SHIPS[shipId]) this.shipId=0
    if (!Number.isFinite(width) || width<600) this.width=1600
    if (!Number.isFinite(height) || height<700) this.height=900
    this.skills={arsenal:skills.arsenal,plating:skills.plating,magnet:skills.magnet,
      analysis:skills.analysis??0,optics:skills.optics??0,salvo:skills.salvo??0,reserve:skills.reserve??0,wing:skills.wing??0}
    this.player={x:this.width/2,y:this.height-90,vx:0,vy:0,hp:4+this.skills.plating,
      maxHp:4+this.skills.plating,shield:this.startingShield(),invuln:0,energy:0,beam:0}
    this.roll = rng(seed ^ 0x273bc112)
    this.draft = rng(seed ^ 0x731fd45a)
    this.encounters = new Encounters(this, rng(seed))
    this.encounters.start()
    // Wing research fields an initial pulse-laser squadron at ranks I/III/V.
    for (let i=0;i<Math.ceil((this.skills.wing??0)/2);i++) this.deployWing('pulse')
  }

  get portrait() { return this.height>this.width }
  private get shipSpec() { return SHIPS[this.shipId] ?? SHIPS[0] }
  private get optics() { return this.skills.optics??0 }
  private get salvo() { return this.skills.salvo??0 }
  private get wingResearch() { return this.skills.wing??0 }
  private get reserve() { return this.skills.reserve??0 }
  private get maxWingmen() { return 6 + this.wingBonus }
  private startingShield() { return this.reserve>0 ? 1+Math.floor((this.reserve-1)/2) : 0 }
  private maxShield() { return 5+Math.floor(this.reserve/3) }
  private get beamRadius() { return this.width*.285*(1+.10*this.level('lens'))*(1+(this.skills.arsenal>=4?.10:0)) }
  private level(id:string) { return this.levels[id] || 0 }

  // Vanguard turns its kill streak into engine stacks. Other hulls keep
  // combo as a score multiplier only.
  private comboEngine() {
    if (this.shipId!==0) return {power:0, rate:0}
    const mastery=this.level('momentum')
    const stacks=Math.min(5+mastery+(this.skills.arsenal>=2?1:0), Math.floor(this.combo/10))
    return {power:stacks*(.06+.02*mastery+(this.skills.arsenal>=4?.015:0)), rate:stacks*.025}
  }

  private markCap() { return 3+(this.skills.arsenal>=2?1:0) }
  private markBonus() { return .08+.04*this.level('armorbreak')+(this.skills.arsenal>=4?.02:0) }

  // Called by the host once per 1/60 s of game time. Non-battle phases are
  // transactional: choice screens and victory cannot advance any timer.
  step(dt:number, controls:Controls) {
    if (this.phase !== 'battle'&&this.phase!=='travel') { this.accumulator=0; return }
    if (!Number.isFinite(dt) || dt<=0) return
    this.accumulator+=Math.min(dt,.25)
    const fixed=1/60
    let count=0
    while(this.accumulator+1e-10>=fixed&&(this.phase==='battle'||this.phase==='travel')&&count<15){
      this.advance(fixed,controls)
      this.accumulator-=fixed
      count++
    }
    if(this.phase!=='battle'&&this.phase!=='travel')this.accumulator=0
  }

  private advance(dt:number, controls:Controls) {
    this.time += dt
    this.comboTimer -= dt
    if (this.comboTimer <= 0) this.combo = 0
    this.rage = Math.max(0,this.rage-dt)
    this.heat = Math.max(0,this.heat-dt)
    this.prismTimer = Math.max(0,this.prismTimer-dt)
    if(this.shipId===2)for(const e of this.enemies){
      if(e.markTime===undefined)continue
      e.markTime-=dt
      if(e.markTime<=0){e.mark=0;e.markTime=undefined}
    }
    this.movePlayer(dt, controls)
    if(this.phase==='travel')this.encounters.drain(dt)
    else this.encounters.tick(dt)
    this.weapons(dt,controls)
    this.updateDrones(dt)
    this.updateShots(dt)
    this.updateOrbital(dt)
    this.updatePickups(dt)
    if (this.player.hp<=0) return
    this.enemies = this.enemies.filter(e => e.hp > 0 && e.y < this.height+80)
    this.warnings = this.warnings.filter(w => (w as Warning & {owner?:Enemy}).owner?.hp !== 0)
    if(this.phase==='travel'){
      this.travelTime+=dt
      if(this.destination==='sector')this.sceneBlend=Math.min(1,this.travelTime/6)
      const complete=this.destination==='sector'?this.travelTime>=6:
        this.travelTime>=1.8&&this.enemies.length===0&&this.pickups.length===0
      if(complete||this.travelTime>=8)this.completeTravel()
      return
    }
    if (this.wave === 7 && !this.enemies.some(e=>e.kind === 'boss')) {
      this.finishBoss()
      return
    }
    this.checkContact()
    if (this.player.hp <= 0) return
    if (this.pendingLevels > 0) {
      this.pendingLevels--
      this.offer()
      return
    }
    if (this.wave < 7 && this.encounters.done) this.finishWave()
  }

  private gainXp(amount:number) {
    const efficiency=(1+.08*(this.skills.analysis??0))*(this.elite?1.25:1)
    this.xp += amount*efficiency
    while (this.xp >= this.xpNeed) {
      this.xp -= this.xpNeed
      this.xpNeed += 20
      this.upgrades++
      this.pendingLevels++
    }
  }

  private movePlayer(dt:number, {axis,axisY=0,targetX,targetY}:Controls) {
    const p=this.player, speed=this.level('speed')
    const maximum=SHIPS[this.shipId].speed*(1+.15*speed)
    let target = Number.isFinite(targetX)
      ? clamp((clamp(targetX!,58,this.width-58)-p.x)*5,-maximum,maximum)
      : clamp(axis,-1,1)*maximum
    const minY=100,maxY=this.height-64
    let targetV=Number.isFinite(targetY)?clamp((clamp(targetY!,minY,maxY)-p.y)*5,-maximum,maximum):clamp(axisY,-1,1)*maximum
    const length=Math.hypot(target,targetV)
    if(length>maximum){target*=maximum/length;targetV*=maximum/length}
    const dv = 10000*dt*(1+.3*speed)
    p.vx += clamp(target-p.vx,-dv,dv)
    p.vy += clamp(targetV-p.vy,-dv,dv)
    p.x = clamp(p.x+p.vx*dt,58,this.width-58)
    p.y = clamp(p.y+p.vy*dt,minY,maxY)
    if (p.x===58 || p.x===this.width-58) p.vx=0
    if(p.y===minY||p.y===maxY)p.vy=0
    p.invuln = Math.max(0,p.invuln-dt)
  }

  private weapons(dt:number, c:Controls) {
    const p=this.player, ship=weaponStats(this.shipId,this.skills.arsenal), spec=this.shipSpec
    if (p.beam > 0) {
      p.beam = Math.max(0,p.beam-dt)
      if (p.beam < 1e-8) this.stopUltimate()
    }
    if (c.beam && p.energy>=100 && !p.beam) {
      p.energy=0
      p.beam=spec.ultTime+.5*this.level('duration')
      this.heat=p.beam+4
      this.beamTick=this.arcTick=0
      this.events.push({kind:'beam',x:p.x,y:p.y})
    }
    if (p.beam > 0) {
      if (spec.ultKind==='beam') {
        this.beamTick-=dt
        if (this.beamTick < -1e-8) {
          this.beamTick += .1
          for (const e of this.enemies) {
            if (e.y > -e.h*.2 && e.y <= p.y && Math.abs(e.x-p.x) < this.beamRadius+e.w*.4)
              this.hit(e, 25*ship.beam*(1+.35*this.level('burn'))*(1+.08*this.level('lens'))*(1+(this.skills.arsenal>=2?.12:0))*(1+.08*this.optics), false, true, true)
          }
        }
      }
      this.arcTick-=dt
      if (this.level('arc') && this.arcTick < -1e-8) {
        this.arcTick += .25
        const targets=this.enemies.filter(e=>e.hp>0 && e.y>0 && e.y<p.y)
          .sort((a,b)=>distance(a,p)-distance(b,p))
        for (const e of targets.slice(0,2)) {
          this.events.push({kind:'arc',x:p.x,y:p.y-36,x2:e.x,y2:e.y})
          this.hit(e,25*this.level('arc'))
        }
      }
    }
    this.weaponTimer -= dt
    if (this.weaponTimer > 1e-8) return
    const combo=this.comboEngine()
    const storm=p.beam>0 && spec.ultKind==='storm' ? .6 : 0
    const barrage=p.beam>0 && spec.ultKind==='barrage' ? .9 : 0
    const rate = 1+.22*this.level('rate')+combo.rate+storm+barrage+(this.heat>0 ? .35*this.level('overdrive') : 0)
    this.weaponTimer += ship.interval/rate
    const ultPower=1+.35*this.level('burn')
    const multiplier=1+.28*this.level('power')+(this.rage>0 ? .5*this.level('resolve') : 0)+combo.power
    const pierce = ship.pierce+this.level('pierce')
    const primary = SHIP_PRIMARY[this.shipId] ?? 'bullet'
    this.events.push({kind:'fire',x:p.x,y:p.y-38})
    for (const pattern of weaponPattern(this.shipId,this.skills.arsenal,this.volley++)) {
      const x=p.x+pattern.x,power=pattern.power*multiplier
      const muzzleY=p.y-pattern.y
      // Auxiliary hardpoints are wing-mounted lasers on every hull, including
      // the otherwise kinetic Gemini. This gives weapon research a visible
      // high-tier upgrade path instead of just adding more bullets.
      const kind:ShotKind = pattern.auxiliary ? 'laser' : primary
      this.round(x,muzzleY,pattern.vx,-1200,power,pattern.charge,pierce,false,undefined,kind)
      if(pattern.auxiliary)continue
      for (let j=1;j<=this.level('wings');j++) {
        for (const dir of [-1,1]) {
          this.round(x+dir*14,muzzleY-6,dir*j*172,-1150,power*.35,pattern.charge*.35,pierce,false,undefined,primary)
        }
      }
      if (p.beam>0 && spec.ultKind==='storm') {
        for (const dir of [-1,1]) for (const [vx,vy] of [[260,-1180],[520,-1120]]) {
          this.round(x+dir*18,muzzleY-4,dir*vx,vy,power*.55*ultPower,pattern.charge*.45,pierce,false,undefined,'plasma')
        }
      }
      if (p.beam>0 && spec.ultKind==='barrage') {
        for (const dir of [-1,1])
          this.round(x+dir*22,muzzleY-2,dir*220,-1190,power*.5*ultPower,pattern.charge*.4,pierce,false,undefined,'bullet')
      }
      if (p.beam>0 && spec.ultKind==='rail') {
        this.round(x,muzzleY,0,-1500,power*(2.2+.55*this.level('railcore'))*ultPower,2,999,false,undefined,'rail')
      }
    }
    // Salvo overclock is a rule-changing global upgrade: every few volleys it
    // adds a free full-lane focus laser instead of another passive multiplier.
    this.salvoVolley++
    if (this.salvo>0 && this.salvoVolley % Math.max(2,6-this.salvo) === 0) {
      this.round(p.x,p.y-46,0,-1650,ship.power*2.2*multiplier,.6,2,false,undefined,'laser')
      this.events.push({kind:'fire',x:p.x,y:p.y-56})
    }
  }

  private stopUltimate() {
    this.player.beam=0
    this.charge(15*this.level('refund'), false)
    if (this.echoRank>0) this.releaseEcho()
  }

  private releaseEcho() {
    const p=this.player
    const radius=320+70*this.echoRank
    const ratio=.08+.015*(this.echoRank-1)
    const flat=130+80*(this.echoRank-1)
    this.shots=this.shots.filter(s=>!s.hostile || distance(s,p)>sq(radius))
    for (const e of this.enemies.filter(e=>e.hp>0 && distance(e,p)<sq(radius+Math.max(e.w,e.h)*.4))) {
      this.hit(e,flat+e.maxHp*ratio,false,true,false)
    }
    this.events.push({kind:'echo',x:p.x,y:p.y,damage:radius})
  }

  private updateOrbital(dt:number) {
    if (!this.orbitalRank) return
    this.orbitalTimer -= dt
    if (this.orbitalTimer>0) return
    const targets=this.enemies.filter(e=>e.hp>0 && e.y>-e.h).sort((a,b)=>b.hp-a.hp)
    if (!targets.length) { this.orbitalTimer=0; return }
    const target=targets[0]
    const power=Math.min(560,180+target.maxHp*.06+70*(this.orbitalRank-1))
    this.events.push({kind:'orbital',x:target.x,y:48,x2:target.x,y2:target.y,damage:power})
    this.shots=this.shots.filter(s=>!s.hostile || distance(s,target)>sq(110))
    this.hit(target,power,false,true,false)
    this.orbitalTimer=Math.max(4.5,8-.7*(this.orbitalRank-1))
  }

  private round(x:number,y:number,vx:number,vy:number,power:number,charge:number,pierce:number,
                drone=false,tracking?:Enemy,style?:ShotKind) {
    const kind:ShotKind=style ?? (tracking ? 'rocket' : pierce ? 'pierce' : 'bullet')
    // Every even optics rank adds one more pierce to energy projectiles. It is
    // applied here so main guns, wing lasers, ultimates and drones share it.
    if (isEnergyShot(kind)) pierce += Math.floor(this.optics/2)
    const round:Round = {
      x,y,vx,vy,power,charge,pierce,drone,tracking,hostile:false,
      kind,
      r:kind==='rocket' ? 8 : kind==='rail' ? 9 : kind==='orb' ? 8 : drone ? 4 : kind==='shard' ? 5 : 6,
    }
    this.shots.push(round)
  }

  private deployWing(kind:DroneKind) {
    if (this.drones.length>=this.maxWingmen) return false
    this.drones.push({x:this.player.x,y:this.player.y-44,kind,cooldown:0})
    return true
  }

  private updateDrones(dt:number) {
    const p=this.player
    if (!this.drones.length) return
    const wingPower = 1+.08*this.wingResearch
    const targets = this.enemies.filter(e=>e.y>0 && e.hp>0 && e.y<p.y-78)
    targets.sort((a,b)=>distance(a,p)-distance(b,p))
    for (let i=0; i<this.drones.length; i++) {
      const d=this.drones[i], dir = i%2 ? 1 : -1
      const offset = 97+Math.floor(i/2)*67
      d.x = clamp(p.x+dir*offset+Math.sin(this.time*3+i)*10,19,this.width-19)
      d.y = p.y-42-(i>=2 ? 50 : 0)+Math.sin(this.time*4+i)*11
      d.cooldown=Math.max(0,d.cooldown-dt)
      if (d.kind==='aegis') {
        // Aegis wingmen never fire. They delete incoming bullets on a local
        // cooldown, so stacking them changes defense rather than raw DPS.
        if (d.cooldown>0) continue
        const radius=205*(1+.14*this.level('intercept'))
        const danger=this.shots.filter(s=>s.hostile && distance(s,p)<sq(radius))
          .sort((a,b)=>distance(a,p)-distance(b,p))[0]
        if (!danger) continue
        this.shots=this.shots.filter(s=>s!==danger)
        d.cooldown=Math.max(.55,2.8/(1+.22*this.level('intercept')))
        this.events.push({kind:'arc',x:d.x,y:d.y,x2:danger.x,y2:danger.y})
        continue
      }
      if (!targets.length || d.cooldown>0) continue
      const e=targets[i % targets.length]
      if (d.kind==='pulse') {
        d.cooldown=.42/(1+.35*this.level('rapid'))
        const t=Math.max(.03,Math.hypot(e.x-d.x,e.y-d.y)/1120)
        this.round(d.x,d.y,(e.x-d.x)/t,(e.y-d.y)/t,
          10*wingPower*(1+.15*this.level('rapid')),.45+2*this.level('relay'),0,true,undefined,'laser')
      } else if (d.kind==='rail') {
        d.cooldown=1.65/(1+.14*this.level('rapid'))
        const t=Math.max(.03,Math.hypot(e.x-d.x,e.y-d.y)/1500)
        this.round(d.x,d.y,(e.x-d.x)/t,(e.y-d.y)/t,
          34*wingPower*(1+.6*this.level('cannon')),1.4+2*this.level('relay'),2,true,undefined,'rail')
      } else {
        d.cooldown=1.35/(1+.18*this.level('rapid'))
        const missiles=1+Math.floor(this.level('rocket')/2)
        const power=38*wingPower*(1+.45*this.level('rocket'))
        for (let j=0;j<missiles;j++) {
          const goal=targets[(i+j)%targets.length]
          this.round(d.x,d.y,0,-700,power,.35+2*this.level('relay'),0,true,goal,'rocket')
        }
      }
    }
  }

  private updateShots(dt:number) {
    const p=this.player
    const active:Shot[]=[]
    for (const s of this.shots) {
      const round=s as Round
      if (s.hostile && s.kind==='missile') this.steerMissile(s,dt)
      if (s.hostile && s.kind==='mine') {
        s.fuse=(s.fuse??0)-dt
        if (s.fuse<=0) { this.burstMine(s); continue }
      }
      if (round.tracking) {
        if (round.tracking.hp<=0) round.tracking=this.enemies.find(e=>e.hp>0 && e.y>0)
        if (round.tracking) {
          const dx=round.tracking.x-s.x,dy=round.tracking.y-s.y
        const k=900/Math.max(1,Math.hypot(dx,dy))
          s.vx=dx*k
          s.vy=dy*k
        }
      }
      s.x+=s.vx*dt
      s.y+=s.vy*dt
      if (s.x < -20 || s.x>this.width+20 || s.y < -25 || s.y > this.height+25) continue
      if (s.hostile) {
        if (p.beam && Math.abs(s.x-p.x)<this.beamRadius+s.r && s.y<=p.y+20) continue
        if (!p.invuln && Math.abs(s.x-p.x)<19+s.r && Math.abs(s.y-p.y)<13+s.r) {
          this.hurt()
          continue
        }
      } else if (this.collideRound(round)) continue
      active.push(s)
    }
    this.shots=active
    if (this.justHit) this.clearNearby()
  }

  private steerMissile(s:Shot,dt:number) {
    const p=this.player, speed=Math.hypot(s.vx,s.vy)||1
    const current=Math.atan2(s.vx,s.vy)
    const wanted=Math.atan2(p.x-s.x,p.y-s.y)
    let delta=(wanted-current+Math.PI*3)%(Math.PI*2)-Math.PI
    delta=clamp(delta,-2.35*dt,2.35*dt)
    const angle=current+delta
    s.vx=Math.sin(angle)*speed
    s.vy=Math.cos(angle)*speed
  }

  private burstMine(s:Shot) {
    // Gravity mines do not simply disappear: the fuse releases a full ring of
    // energy orbs, so shooting through the field matters even after detonation.
    const count=this.sector===1 ? 9 : 8
    const speed=138+this.sector*22
    for (let i=0;i<count;i++) {
      const angle=i*(Math.PI*2/count)+s.x*.001
      this.shots.push({x:s.x,y:s.y,vx:Math.sin(angle)*speed,vy:Math.cos(angle)*speed,r:9,hostile:true,kind:'orb'})
    }
    this.events.push({kind:'enemyFire',x:s.x,y:s.y})
  }

  private collideRound(s:Round) {
    for (const e of this.enemies) {
      if (e.hp<=0 || e.y<0 || s.hits?.includes(e.id)
          || Math.abs(s.x-e.x)>e.w*.45+s.r || Math.abs(s.y-e.y)>e.h*.43+s.r) continue
      const crit = this.roll() < this.level('crit')*.15
      const energy = isEnergyShot(s.kind)
      let power = s.power*(crit ? 2 : 1)*(energy ? 1+.12*this.optics : 1)
      if (this.shipId===1 && !s.drone) {
        const near = clamp(1-Math.hypot(e.x-this.player.x,e.y-this.player.y)/
          (this.height*.42*(1+.15*this.level('pointblank'))),0,1)
        power *= 1+(.5+.15*this.level('pointblank')+(this.skills.arsenal>=2?.1:0))*near
      }
      this.hit(e,power,crit)
      this.charge(s.charge)
      const blast=this.level('blast')
      if (blast && !s.drone) {
        for (const other of this.enemies) {
          if (other!==e && other.hp>0 && distance(e,other)<sq(216)) this.hit(other,power*.3*blast)
        }
      }
      if (this.prismRank && energy && s.kind!=='shard' && this.prismTimer<=0
          && this.roll()<Math.min(.7,.2+.1*this.prismRank)) {
        this.prismBurst(e,power)
      }
      if (s.pierce-- <= 0) return true
      s.hits??=[]
      s.hits.push(e.id)
    }
    return false
  }

  private prismBurst(from:Enemy,power:number) {
    const candidates=this.enemies.filter(e=>e!==from && e.hp>0 && e.y>0 && e.y<this.height)
    if (!candidates.length) return
    this.prismTimer=.32
    const rank=this.prismRank
    const count=2+Math.floor((rank-1)/2)
    const shardPower=power*(.3+.05*(rank-1))
    for (let i=0;i<count;i++) {
      const target=candidates[(this.kills+i+this.volley)%candidates.length]
      this.round(from.x,from.y,0,-520,shardPower,.08,0,true,target,'shard')
    }
  }

  private charge(amount:number, weapon=true) {
    const p=this.player
    if ((weapon && p.beam) || p.energy>=100) return
    const conduit = weapon && this.shipId===3 ? 1.15 : 1
    p.energy = Math.min(100,p.energy+amount*(weapon ? 1+.3*this.level('charge') : 1)*conduit)
    if (p.energy>=100) this.events.push({kind:'ready',x:p.x,y:p.y})
  }

  private hit(e:Enemy, amount:number, crit=false, chain=true, fromBeam=false) {
    if (e.hp<=0) return
    if (this.shipId===2 && e.mark) amount *= 1+e.mark*this.markBonus()
    const applyMark=()=>{
      if (this.shipId===2 && e.hp>0) {
        e.mark=Math.min(this.markCap(),(e.mark??0)+1)
        e.markTime=4+this.level('armorbreak')
      }
    }
    let incoming=amount
    if (e.kind==='boss' && e.shieldActive && (e.shield??0)>0) {
      const absorbed=Math.min(e.shield??0,Math.round(incoming))
      e.shield=Math.max(0,(e.shield??0)-absorbed)
      incoming-=absorbed
      this.damage+=absorbed
      e.flash=.065
      this.events.push({kind:'hit',x:e.x,y:e.y,damage:absorbed,crit})
      applyMark()
      if ((e.shield??0)<=0) this.breakBossShield(e)
      if (incoming<=0) return
    } else if (e.kind==='boss' && (e.shieldBreak??0)>0) {
      // The recoil window is the player's payoff for deliberately breaking
      // the force field: all damage is amplified until it comes back online.
      incoming*=1.25
    }
    if(e.armor) incoming*=Math.max(.25,1-e.armor)
    const damage = Math.min(e.hp,Math.max(0,Math.round(incoming)))
    if (damage<=0) return
    e.hp-=damage
    this.damage+=damage
    e.flash=.065
    this.events.push({kind:'hit',x:e.x,y:e.y,damage,crit})
    applyMark()
    if (e.hp>0) {
      return
    }
    if (e.kind==='boss' && (e.bar??1)<(e.bars??1)) {
      // Each health bar is a separate phase. Only the last bar allowed the
      // boss to die; earlier bars refill and reset the force field.
      e.bar=(e.bar??1)+1
      if(e.bar===e.bars){
        // The final bar is the berserk phase: tougher hull, real armor and a
        // much more aggressive attack script (handled by Encounters).
        e.maxHp=Math.round(e.maxHp*1.35)
        e.armor=Math.max(e.armor??0,.25)
      }
      e.hp=e.maxHp
      e.bossPhase=e.bar
      this.resetBossShield(e)
      this.events.push({kind:'phase',x:e.x,y:e.y,damage:e.bar})
      if(e.bar===e.bars)this.events.push({kind:'berserk',x:e.x,y:e.y,damage:e.bar})
      return
    }
    const boss=e.kind==='boss'
    this.events.push({kind:boss ? 'bossKill' : 'kill',x:e.x,y:e.y})
    this.kills++
    if (!boss && this.wave !== 7) {
      this.gainXp((ENEMY_STATS[e.kind as Exclude<Kind,'boss'>].xp || 0) * (this.elite ? 1.25 : 1))
    }
    if (this.shipId===3 && chain && fromBeam && this.player.beam>0) {
      const mastery=this.level('chain')
      const ratio=.35*(1+.35*mastery), radius=180*(1+.15*mastery)
      const blast=Math.min(400,e.maxHp*ratio)
      for (const other of this.enemies) {
        if (other===e || other.hp<=0 || distance(e,other)>=sq(radius)) continue
        this.events.push({kind:'arc',x:e.x,y:e.y,x2:other.x,y2:other.y})
        this.hit(other,blast,false,false,false)
      }
    }
    if (this.shipId===1) {
      const interval=weaponStats(this.shipId,this.skills.arsenal).interval
      this.weaponTimer=Math.max(-interval,this.weaponTimer-(.03+.035*this.level('twinload')+(this.skills.arsenal>=4?.02:0)))
    }
    const value=(boss?60:e.kind==='elite'?10:e.kind==='guard'?4:2)*(this.waveModifier==='rich'?2:1)
    this.pickups.push({id:++this.pickupId,x:e.x,y:e.y,value,age:0,attracted:false})
    this.combo++
    this.bestCombo=Math.max(this.bestCombo,this.combo)
    this.comboTimer=4
    const base=e.kind==='boss' ? 3000 : ENEMY_STATS[e.kind].score
    const multiplier=1+.2*Math.min(10,Math.floor(this.combo/10))
    this.score+=Math.round(base*multiplier*(this.elite ? 1.35 : 1)*(1+.3*this.sector+this.cycle))
    this.repairProgress+=this.level('repair')
    if (this.repairProgress>=75) {
      this.repairProgress-=75
      this.heal(1)
    }
  }

  private breakBossShield(e:Enemy) {
    e.shield=0
    e.shieldActive=false
    e.shieldBreak=e.shieldMode==='phase' ? 3.2 : 3.8
    e.shieldTimer=0
    this.events.push({kind:'shieldBreak',x:e.x,y:e.y,damage:1})
  }

  private resetBossShield(e:Enemy) {
    if (!e.shieldMode || e.shieldMode==='none' || !e.maxShield) return
    e.shield=e.maxShield
    e.shieldActive=true
    e.shieldBreak=0
    e.shieldTimer=e.shieldMode==='phase' ? 5.6 : 0
  }

  private checkContact() {
    const p=this.player
    if (p.invuln || p.hp<=0) return
    const contact=this.enemies.some(e=>Math.abs(e.x-p.x)<e.w*.38+18 && Math.abs(e.y-p.y)<e.h*.4+12)
    const laser=this.warnings.some(w=>{
      if (!w.active) return false
      const dx=w.x2-w.x,dy=w.y2-w.y,len=dx*dx+dy*dy
      if(!len)return false
      const t=clamp(((p.x-w.x)*dx+(p.y-w.y)*dy)/len,0,1)
      return Math.hypot(p.x-w.x-t*dx,p.y-w.y-t*dy)<w.width/2+15
    })
    if (contact || laser) {
      this.hurt()
      this.clearNearby()
    }
  }

  private justHit=false
  private hurt() {
    const p=this.player
    if (p.invuln>0 || p.hp<=0) return
    this.justHit=true
    this.combo=this.shipId===0 ? Math.floor(this.combo*.2*this.level('surge')) : 0
    const shield=p.shield>0
    if (shield) p.shield--
    else p.hp--
    this.events.push({kind:shield ? 'shield' : 'hurt',x:p.x,y:p.y})
    p.invuln=1.5+.6*this.level('phase')
    this.rage=6
    this.charge(30*this.level('resolve'),false)
    if (p.hp===0) this.phase='dead'
  }

  private clearNearby() {
    const radius=259+65*this.level('phase')
    this.shots=this.shots.filter(s=>!s.hostile || distance(s,this.player)>sq(radius))
    this.justHit=false
  }

  private heal(amount:number) {
    const p=this.player, restored=Math.min(p.maxHp-p.hp,amount)
    if (p.hp>0 && restored>0) {
      p.hp+=restored
      this.events.push({kind:'heal',x:p.x,y:p.y,damage:restored})
    }
  }

  private updatePickups(dt:number){
    const p=this.player
    this.pickups=this.pickups.filter(drop=>{
      drop.age+=dt
      const dx=p.x-drop.x,dy=p.y-drop.y,d=Math.hypot(dx,dy)
      drop.attracted ||= d<150+45*this.skills.magnet||this.phase==='travel'
      if(d<34){this.earned+=drop.value;this.events.push({kind:'resource',x:drop.x,y:drop.y,damage:drop.value});return false}
      if(drop.attracted){
        const step=Math.min(d,(570+drop.age*65)*(1+.15*this.skills.magnet)*dt)
        drop.x+=dx/d*step;drop.y+=dy/d*step
      }else drop.y+=54*dt
      return drop.y<this.height+40
    })
  }

  private beginTravel(destination:'route'|'sector'|'victory'){
    this.phase='travel';this.travelTime=0;this.destination=destination
    this.protectedInvuln=this.player.invuln
    this.warnings=[];this.player.invuln=Math.max(this.player.invuln,9)
  }

  private completeTravel(){
    this.enemies=this.enemies.filter(e=>e.hp>0&&e.y<this.height+80)
    this.player.invuln=Math.max(1.5,this.protectedInvuln-this.travelTime)
    if(this.destination==='route')this.phase='route'
    else if(this.destination==='victory')this.phase='victory'
    else {this.sceneBlend=1;this.phase='battle';this.encounters.start()}
  }

  private finishWave() {
    if (this.wave===3) { this.beginTravel('route'); return }
    if (this.wave===6) {
      this.wave=7
      this.phase='battle'
      this.encounters.start()
      return
    }
    this.wave++
    this.encounters.start()
  }

  private finishBoss() {
    this.bosses++
    this.heal(1)
    this.afterReward=this.sector===2 && this.cycle===0 ? 'victory' : 'sector'
    this.offerBossReward()
    this.phase='reward'
  }

  private offerBossReward() {
    // Every boss offers one resource safety net plus two rule-changing
    // rewards. The mechanic pool is drawn without replacement and the three
    // cards are shuffled so choices rotate between bosses and endless cycles.
    const utility=BOSS_REWARDS.filter(c=>!c.mechanic)
    const mechanics=BOSS_REWARDS.filter(c=>c.mechanic)
    const picks:Choice[]=[]
    picks.push(utility[Math.floor(this.draft()*utility.length)] ?? BOSS_REWARDS[0])
    const pool=mechanics.slice()
    while (picks.length<3 && pool.length) {
      picks.push(pool.splice(Math.floor(this.draft()*pool.length),1)[0])
    }
    for (let i=picks.length-1;i>0;i--) {
      const j=Math.floor(this.draft()*(i+1))
      ;[picks[i],picks[j]]=[picks[j],picks[i]]
    }
    this.choices=picks
  }

  private nextSector() {
    this.sceneFrom=this.sector
    if (++this.sector===3) {
      this.sector=0
      this.cycle++
    }
    this.elite=false
    this.player.shield=Math.min(this.maxShield(),Math.max(this.level('shield'),this.startingShield(),this.player.shield))
    this.wave=1
    this.sceneBlend=0
    this.beginTravel('sector')
  }

  private offer() {
    this.phase='upgrade'
    const available=CARDS.filter(c=>this.level(c.id)<3 && (c.ship===undefined || c.ship===this.shipId))
    this.choices=[]
    while (this.choices.length<3 && available.length) {
      const weights=available.map(c=>Math.max(.05,c.weights?.[this.shipId] ?? 1))
      let roll=this.draft()*weights.reduce((sum,weight)=>sum+weight,0)
      let index=weights.length-1
      for (let i=0;i<weights.length;i++) {
        roll-=weights[i]
        if (roll<0){index=i;break}
      }
      const [card]=available.splice(index,1)
      this.choices.push(card)
    }
    this.choices.push(...SUPPLIES.slice(0,3-this.choices.length))
  }

  choose(index:number) {
    if (this.phase==='reward') {
      if (!Number.isInteger(index) || !this.choices[index]) return
      const choice=this.choices[index]
      if (choice.id==='boss-repair') {
        if (this.player.hp===this.player.maxHp) this.score+=3000
        else this.heal(2)
      } else if (choice.id==='boss-crystals') this.earned+=60
      else if (choice.id==='boss-echo') this.echoRank++
      else if (choice.id==='boss-prism') this.prismRank++
      else if (choice.id==='boss-orbital') { this.orbitalRank++; this.orbitalTimer=Math.min(this.orbitalTimer,3) }
      else if (choice.id==='boss-wing') {
        this.wingBonus+=2
        this.deployWing('rail')
        this.deployWing('aegis')
      }
      this.choices=[]
      if (this.afterReward==='victory') this.beginTravel('victory')
      else this.nextSector()
      return
    }
    if (this.phase!=='upgrade' || !Number.isInteger(index) || !this.choices[index]) return
    const {id,category}=this.choices[index]
    const p=this.player
    if (id==='patch') {
      if (p.hp===p.maxHp) this.score+=2000
      else this.heal(2)
    } else if (id==='barrier') {
      if (p.shield>=this.maxShield()) this.score+=2000
      else p.shield++
    } else if (id==='bounty') this.score+=5000
    else {
      this.levels[id]=this.level(id)+1
      if (id==='armor') { p.maxHp++; this.heal(1) }
      if (id==='shield') p.shield=Math.min(this.maxShield(),p.shield+1)
      if (category===2) this.deployWing(WING_CARD[id] ?? 'pulse')
    }
    this.choices=[]
    if (this.pendingLevels>0) {
      this.pendingLevels--
      this.offer()
    } else {
      this.phase='battle'
    }
  }

  route(elite:boolean) {
    if (this.phase!=='route') return
    this.elite=elite
    if (!elite) {
      if (this.player.hp===this.player.maxHp) {
        if (this.player.shield<this.maxShield()) this.player.shield++
        else this.score+=2000
      } else this.heal(2)
    }
    this.wave=4
    this.phase='battle'
    this.encounters.start()
  }

  endless() {
    if (this.phase==='victory') this.nextSector()
  }
}
