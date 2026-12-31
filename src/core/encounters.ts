import type { Enemy, GameState, Kind, SpawnCard, SpawnEntry, Warning, WaveModifier, WaveTheme } from '../types'
import { ENEMY_STATS, FORMATIONS, MODIFIERS, SECTORS, THEMES } from './data'

export const clamp = (n:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, n))
export const WAVE_SECONDS = 25

const CARD_COST: Record<string, number> = { s:1, g:1.6, d:1.6, a:2.6, n:2.2, h:1.6, e:8 }

// Formation shapes. `pair` and `column` stack identical hulls front-to-back so
// a straight shot can pass through them: pierce needs vertical firing lanes,
// not just a wide row.
type Layout = 'pair' | 'column' | 'wedge' | 'line'
const LAYOUTS: Layout[] = ['pair', 'column', 'wedge', 'line']

type MoveEntry = Exclude<SpawnEntry, 'pincer'>
interface Actor extends Enemy {
  age:number; home:number; row:number; dir:number; next:number; pattern:number
  diveX?:number; diveY?:number; diveStart?:number
  passing?:boolean
  entry:MoveEntry; side:number
  bossPhase?:number
}
interface Telegraph extends Warning {
  owner:Actor; timer:number; dive:boolean; target:number; targetY:number
}
interface PlanItem { at:number; card:SpawnCard; entry:SpawnEntry }

// Enemy positions and telegraphs are simulation state. No frame count,
// wall-clock timer or renderer randomness affects an encounter.
export class Encounters {
  private nextId = 0
  private spawn = 0
  private clock = 0
  private cooldown = 0
  private laserDelay = 0
  private emptyFor = 0
  private lastSpawn = 0
  private plan: PlanItem[] = []
  private planIndex = 0
  private theme: WaveTheme = THEMES[0]
  private lastTheme = ''
  private lastCard = ''
  private get enemies() { return this.g.enemies as Actor[] }
  private get warnings() { return this.g.warnings as Telegraph[] }
  private get heightScale() { return this.g.height/900 }
  constructor(private g:GameState, private random:()=>number) {}

  start() {
    this.clock = this.spawn = this.cooldown = this.laserDelay = this.emptyFor = 0
    this.lastSpawn = 0
    for (const e of this.enemies) {
      e.passing = true
    }
    const g = this.g
    g.events.push({ kind:g.wave === 7 ? 'boss' : 'wave', x:g.width/2, y:180*this.heightScale })
    if (g.wave === 7) {
      this.plan = []; this.planIndex = 0
      g.waveTheme = '首领战'
      g.waveThemeDesc = '击破战区守卫'
      g.waveModifier = ''
      this.add('boss', g.width/2, 202*this.heightScale, 1)
      return
    }
    this.plan = this.makePlan()
    this.planIndex = 0
    this.spawnNext()
  }

  private cost(row:string) {
    let total = 0
    for (const ch of row) total += CARD_COST[ch] ?? 1.5
    return total
  }
  private themeOpen(theme:WaveTheme) {
    return (theme.minSector ?? 0) <= this.g.sector && (theme.minWave ?? 1) <= this.g.wave
  }
  private cardOpen(card:SpawnCard) {
    return (card.minSector ?? 0) <= this.g.sector && (card.minWave ?? 1) <= this.g.wave
  }
  private modifierOpen(modifier:WaveModifier) {
    return (modifier.minSector ?? 0) <= this.g.sector && (modifier.minWave ?? 1) <= this.g.wave
  }
  private pickWeighted<T>(items:T[], weight:(item:T)=>number):T {
    let total = 0
    for (const item of items) total += Math.max(.01, weight(item))
    let roll = this.random()*total
    for (const item of items) {
      roll -= Math.max(.01, weight(item))
      if (roll < 0) return item
    }
    return items[items.length-1]
  }

  // A wave is a themed mini-programme: a build-up card, two peak cards and a
  // closing card, drawn from the theme's seeded card pool. Cards never repeat
  // back to back, at least two arrival edges are guaranteed, and the pressure
  // budget keeps expensive formations from overflowing a single wave.
  private makePlan():PlanItem[] {
    const g = this.g
    const open = THEMES.filter(t => this.themeOpen(t))
    const freshThemes = open.filter(t => t.id !== this.lastTheme)
    const endlessWeight = g.cycle > 0 ? 1 + .15*g.cycle : 1
    const theme = this.pickWeighted(freshThemes.length ? freshThemes : open,
      t => t.weight * (g.elite && t.id === 'elite' ? 2 : 1) * (t.id==='elite' || t.id==='barrage' ? endlessWeight : 1))
    this.theme = theme
    this.lastTheme = theme.id
    g.waveTheme = theme.name
    g.waveThemeDesc = theme.desc
    // Wave modifiers layer on top of the theme and become more common in
    // endless cycles.
    const chance = g.cycle > 0 ? Math.min(.8, .5 + .05*g.cycle)
      : g.sector === 0 ? (g.wave >= 2 ? .28 : 0) : .45
    let modifier:WaveModifier | null = null
    if (this.random() < chance) {
      const openModifiers = MODIFIERS.filter(m => this.modifierOpen(m))
      if (openModifiers.length) modifier = this.pickWeighted(openModifiers,
        m => m.weight * (g.cycle > 0 && (m.id === 'escort' || m.id === 'rapid') ? 1.3 : 1))
    }
    g.waveModifier = modifier?.id ?? ''
    const plan: PlanItem[] = []
    let budget = 38 + g.sector*5 + g.cycle*8 + (modifier?.id === 'reinforce' ? 18 : 0)
    let last = this.lastCard
    const limit = Math.min(5, (theme.maxCards ?? 4) + (modifier?.id === 'reinforce' ? 1 : 0))
    for (let i=0; i<limit; i++) {
      const cards = theme.cards.filter(c => this.cardOpen(c))
      if (!cards.length) break
      const fresh = cards.filter(c => c.id !== last)
      const pool = (fresh.length ? fresh : cards).filter(c => this.cost(c.row) <= budget)
      if (!pool.length) break
      const card = this.pickWeighted(pool, c => c.weight)
      const entry = card.entries[Math.floor(this.random()*card.entries.length)] ?? 'top'
      budget -= this.cost(card.row)
      plan.push({ at:0, card, entry })
      last = card.id
    }
    if (!plan.length && theme.cards.length) {
      const card = theme.cards[0]
      plan.push({ at:0, card, entry:card.entries[0] })
    }
    if (new Set(plan.map(item => item.entry)).size < 2) {
      for (const item of plan) {
        const alternate = item.card.entries.find(entry => entry !== item.entry)
        if (alternate) { item.entry = alternate; break }
      }
    }
    const count = plan.length
    const roll = this.random()
    const baseTimes = count <= 1 ? [0] : count === 2 ? [0,12] : count === 3 ? [0,8,16.5]
      : count === 4 ? [0,6.2,11.8,18] : [0,5,9.4,14,19.2]
    for (let i=0; i<count; i++) {
      plan[i].at = i === 0 ? 0 : baseTimes[i] + roll*1.1
    }
    if (g.elite) {
      const escort:SpawnCard = { id:'elite-route', row:'esg', entries:['top','left','right'], weight:1 }
      plan.push({ at:9.2 + this.random()*1.3, card:escort, entry:'top' })
    }
    if (modifier?.id === 'escort') {
      const escort:SpawnCard = { id:'modifier-escort', row:'esg', entries:['top','left','right'], weight:1 }
      plan.push({ at:10.4 + this.random()*1.2, card:escort, entry:'top' })
    }
    plan.sort((a,b) => a.at - b.at)
    return plan
  }

  private spawnNext() {
    const item = this.plan[this.planIndex]
    if (!item) return
    this.planIndex++
    this.lastCard = item.card.id
    this.spawnCard(item.card, item.entry)
    this.lastSpawn = this.clock
    this.emptyFor = 0
  }

  private spawnCard(card:SpawnCard, entry:SpawnEntry) {
    const g = this.g
    const layout = LAYOUTS[(this.spawn + g.wave + g.sector + g.cycle) % LAYOUTS.length]
    const dir = (this.spawn + g.wave) % 2 ? 1 : -1
    if (entry === 'pincer') {
      // Split one card into two mirrored wings that slide in from both edges.
      const mid = Math.ceil(card.row.length / 2)
      this.placeRow(card.row.slice(0, mid), layout, dir, 'left')
      const right = card.row.slice(mid)
      if (right) this.placeRow(right, layout, -dir, 'right')
    } else this.placeRow(card.row, layout, dir, entry)
    this.spawn++
  }

  private placeRow(row:string, layout:Layout, dir:number, entry:MoveEntry) {
    const g = this.g
    const side = entry === 'left' || entry === 'topleft' ? -1 : entry === 'right' || entry === 'topright' ? 1 : 0
    const band = entry === 'left' || entry === 'right'
    const center = band ? g.width*(entry === 'left' ? .24 : .76) : g.width/2
    // Side lanes stay near their edge, and single-line cards fold into ranks
    // so a side formation can enter as a compact column instead of crossing
    // the whole screen.
    const shape:Layout = band && (layout === 'line' || layout === 'wedge')
      ? (layout === 'line' ? 'pair' : 'column') : layout
    if (shape === 'line' || shape === 'wedge') {
      const gap = Math.min(199, (g.width-200) / Math.max(1,row.length-1))
      const slope = shape === 'wedge' ? 34 : 14
      for (let i=0; i<row.length; i++) {
        const offset = i-(row.length-1)/2
        this.add(FORMATIONS[row[i]], center + gap * offset,
          (145 + slope * Math.abs(offset))*this.heightScale, dir, entry, side)
      }
    } else {
      const depth = shape === 'column' ? 3 : 2
      const cols = Math.ceil(row.length / depth)
      const span = band ? g.width*.34 : g.width-160
      const gap = Math.min(230, span / Math.max(1,cols-1))
      // Fill row-major: the first cols hulls make up the back rank, the next
      // cols the next rank, and so on. Each rank therefore has its own mix of
      // hulls instead of each column repeating one hull from top to bottom.
      for (let r=0; r<depth; r++) for (let c=0; c<cols; c++) {
        const i = r*cols + c
        if (i >= row.length) continue
        const x = center + (c-(cols-1)/2)*gap
        this.add(FORMATIONS[row[i]], x, (145 + r*112)*this.heightScale, dir, entry, side)
      }
    }
  }

  private add(kind:Kind, x:number, y:number, dir:number, entry:MoveEntry='top', side=0) {
    if (this.enemies.length >= 45) return
    const g = this.g
    const spec = kind === 'boss' ? SECTORS[g.sector] : ENEMY_STATS[kind]
    const factor = kind === 'boss' ? 1 : (1 + g.sector * .18) * (g.elite ? 1.12 : 1)
    const hp = Math.round(spec.hp * factor * (1 + .36 * g.cycle))
    const fromSide = entry === 'left' || entry === 'right' || entry === 'topleft' || entry === 'topright'
    const fromTop = entry === 'top' || entry === 'topleft' || entry === 'topright'
    const startX = fromSide ? (side < 0 ? -spec.w*.6 : g.width+spec.w*.6) : x
    const startY = fromTop ? (entry === 'top' ? -spec.h/2 : -spec.h*.6) : y
    this.enemies.push({
      id:++this.nextId, kind, sector:g.sector, w:spec.w, h:spec.h, x:startX, y:startY, hp, maxHp:hp, flash:0,
      age:0, home:x, row:y, dir, next:kind === 'boss' ? 1.85 : 2.7 + this.random()*2.3, pattern:0,
      entry, side,
    })
  }

  get done() { return this.clock >= WAVE_SECONDS - 1e-8 }
  drain(dt:number){
    for(const e of this.enemies){
      e.passing=true
      e.y+=Math.max(360,420*this.heightScale)*dt
      e.flash=Math.max(0,e.flash-dt)
      if(e.y-e.h/2>this.g.height+25)e.hp=0
    }
  }

  tick(dt:number) {
    this.clock += dt
    this.cooldown -= dt
    this.laserDelay -= dt
    if (this.g.wave !== 7 && this.clock<WAVE_SECONDS-2.4) {
      this.emptyFor = this.enemies.length ? 0 : this.emptyFor+dt
      const next = this.plan[this.planIndex]
      if (next && this.enemies.length < 40) {
        const due = this.clock >= next.at
        // A fast clear pulls the next card ahead, but at most once every 3.2s.
        const rush = this.emptyFor > .65 && this.clock >= this.lastSpawn + 3.2
        if (due || rush) this.spawnNext()
      }
    }
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash-dt)
      e.age += dt
      if (e.kind === 'boss') this.boss(e)
      else this.move(e,dt)
    }
    for (let i=this.warnings.length-1; i>=0; i--) {
      const w = this.warnings[i]
      w.timer -= dt
      if (w.owner.hp <= 0 || w.timer < (w.dive ? 0 : -.27)) {
        this.warnings.splice(i,1)
        continue
      }
      w.active = w.timer <= 0
      if (!w.active) {
        w.x = w.owner.x
        w.y = w.owner.y+w.owner.h*.26
        if (!w.dive) w.x2=w.x+(w.target-w.x)*(this.g.height-w.y)/Math.max(80,w.targetY-w.y)
      }
    }
  }

  // First 0.3 s is a quick emergence burst; the rest of the approach is a
  // slow decelerating cruise so formations assemble visibly instead of
  // snapping to their slots in under a second.
  private entryProgress(t:number, side:boolean) {
    const burst=.3, cruise=side?2.2:1.8, fraction=.35, total=burst+cruise
    if (t <= 0) return 0
    if (t >= total) return 1
    if (t <= burst) {
      const v1=2*(1-fraction)/cruise
      const v0=2*fraction/burst-v1
      const u=t/burst
      return burst*(v0*u+(v1-v0)*u*u/2)
    }
    const s=(t-burst)/cruise
    return fraction+(1-fraction)*(2*s-s*s)
  }

  private move(e:Actor,dt:number) {
    const t = e.age
    if (t>21.5 && e.diveStart===undefined) e.passing = true
    if (e.passing) {
      e.y+=Math.max(300,330*this.heightScale)*dt
      if (e.y-e.h/2 > this.g.height+25) e.hp=0
      return
    }
    if (e.diveStart !== undefined) {
      if (t >= e.diveStart) {
        const f = (t-e.diveStart)/.88
        const diveEnd=this.g.player.y+90*this.heightScale
        e.y = e.diveY! + (diveEnd-e.diveY!)*f
        e.x = e.home + (e.diveX!-e.home)*f
        if (e.y > diveEnd+70) e.hp = 0
      }
      return
    }
    // Joined ranks weave as a group. Phase fighters use a faster weave.
    const t1 = t*(e.kind === 'stealth' ? 2.4 : 1)
    const sweep = 2/Math.PI * Math.asin(Math.sin(t1*.56))
    const amplitude = e.kind === 'stealth' ? 157 : 125
    const slotX = clamp(e.home + e.dir * amplitude * sweep, e.w*.55, this.g.width-e.w*.55)
    const slotY = e.row + t*19*this.heightScale
    if (e.entry === 'top') {
      const f = this.entryProgress(t,false)
      e.x = slotX
      e.y = -e.h/2 + (slotY+e.h/2)*f
    } else if (e.entry === 'topleft' || e.entry === 'topright') {
      const f = this.entryProgress(t,true)
      const startX = e.side < 0 ? -e.w*.6 : this.g.width+e.w*.6
      const startY = -e.h*.6
      e.x = startX + (slotX-startX)*f
      e.y = startY + (slotY-startY)*f
    } else {
      const f = this.entryProgress(t,true)
      const startX = e.side > 0 ? this.g.width+e.w*.6 : -e.w*.6
      e.x = startX + (slotX-startX)*f
      e.y = slotY
    }
    if (t < e.next || e.y > 535*this.heightScale || this.cooldown > 0) return
    const g = this.g
    const difficulty = 1 + g.sector*.14 + (g.elite ? .18 : 0) + Math.min(.45, g.cycle*.1)
    // Shared firing budget keeps late waves dodgeable even with every enemy alive.
    this.cooldown = (1.2-.13*g.sector)/difficulty*(g.waveModifier==='rapid' ? .8 : 1)
    e.next = t + 4.1 + this.random()*2.5
    if (e.kind === 'diver' && this.laserDelay <= 0) {
      e.diveStart = t + .88
      e.home = e.x
      e.diveY = e.y
      e.diveX = clamp(g.player.x,e.w*.55,g.width-e.w*.55)
      this.warn(e, e.diveX, 58, true)
    } else if (e.kind === 'sniper' && this.laserDelay <= 0) {
      this.warn(e, g.player.x, 38)
    } else if (e.kind === 'gunner' || e.kind === 'elite') {
      this.fan(e, e.kind === 'elite' ? 5 : 3, .32, 264)
    } else if (e.kind === 'guard') {
      this.fan(e, 2, .38, 235)
    } else this.fan(e, 1, 0, e.kind === 'stealth' ? 365 : 310)
  }

  private warn(e:Actor, target:number, width:number, dive=false) {
    // Lasers pass through the locked horizontal coordinate at player height.
    const y = e.y+e.h*.26
    const targetY=Math.max(y+80,this.g.player.y)
    const x2 = dive ? target : e.x + (target-e.x)*(this.g.height-y)/(targetY-y)
    this.warnings.push({owner:e, x:e.x, y, x2, y2:this.g.height, width, active:false, dive, target, targetY,timer:dive ? .88 : 1.16})
    this.laserDelay = 2.4
  }

  private boss(e:Actor) {
    const g = this.g, t = e.age
    const ratio = e.hp / e.maxHp
    const phase = ratio <= .3 ? 3 : ratio <= .6 ? 2 : 1
    if (e.bossPhase === undefined) e.bossPhase = 1
    if (phase > e.bossPhase) {
      e.bossPhase = phase
      e.pattern = 0
      e.next = t + 1.1
      g.events.push({kind:'phase', x:e.x, y:e.y, damage:phase})
      if (phase === 3) {
        const offset = Math.min(510, g.width*.38)
        for (const dir of [-1,1]) this.add('scout', g.width/2+dir*offset, 295*this.heightScale, dir)
      }
      return
    }
    const rage = phase >= 2
    const boost = phase === 3 ? 1.08 : phase === 2 ? 1.04 : 1
    const axis = g.sector===0 ? .61 : g.sector===1 ? .88 : .76
    const amplitude=Math.max(0,Math.min(g.sector===1 ? 486 : 425,(g.width-e.w)/2-24))
    e.x = g.width/2 + Math.sin(axis*t) * amplitude
    e.y = e.row + Math.sin(t*1.7)*24 - (e.row+e.h/2)*Math.max(0,1-t/1.5)**2
    if (t < e.next) return
    const beat = e.pattern++ % 4
    const pace = phase === 3 ? .7 : phase === 2 ? .86 : 1
    e.next = t + Math.max(.95, (2.18 - .1*g.sector - (rage ? .27 : 0) - .08*g.cycle) * pace)
    if (beat === 2) {
      this.warn(e, g.player.x, 72)
      if (rage || g.sector === 2) {
        const dir = g.player.x < g.width/2 ? 1 : -1
        this.warn(e, clamp(g.player.x + dir*Math.min(350,g.width*.39),30,g.width-30), 72)
      }
      return
    }
    if (g.sector === 0) {
      if (beat === 1) {
        const offset=Math.min(510,g.width*.38)
        for (const dir of [-1,1]) this.add('scout',g.width/2+dir*offset,295*this.heightScale,dir)
      } else this.fan(e, rage ? 7 : 5, .31, 255)
    } else if (g.sector === 1) {
      if (beat === 0 || beat === 3) {
        // Two separated wings leave a moving gap in the curtain.
        const count=Math.max(6,Math.min(12,Math.floor(g.width/130)))
        const gap = Math.floor(this.random()*(count-1))
        for (let i=0; i<count; i++) {
          if (i===gap || i===gap+1) continue
          this.bolt((i+.5)*g.width/count, 50*this.heightScale, 0, (rage ? 312 : 263)*boost, 'plasma')
        }
      } else this.fan(e, rage ? 7 : 5, .31, 335)
    } else {
      if (beat === 1) {
        for (const dir of [-1,1]) this.fan(e,3,.33,300,dir*143)
      } else {
        for (let i=-5;i<=5;i++) {
          const angle = (i + (beat === 0 ? .3 : -.3)) * .24
          this.bolt(e.x,e.y+45,angle,(rage ? 350 : 290)*boost,'orb')
        }
      }
    }
  }

  private fan(e:Actor, count:number, spread:number, speed:number, offset=0) {
    const x=e.x+offset, y=e.y+e.h*.23
    const angle = clamp(Math.atan2(this.g.player.x-x, this.g.player.y-y),-1.04,1.04)
    const boost = e.kind === 'boss' ? (e.bossPhase === 3 ? 1.08 : e.bossPhase === 2 ? 1.04 : 1) : 1
    this.g.events.push({kind:'enemyFire',x,y})
    for (let i=0; i<count; i++) {
      const a = angle + (i-(count-1)/2)*spread
      if (Math.abs(a)<1.42) this.bolt(x,y,a,speed*boost,e.kind === 'guard' ? 'plasma' : 'bolt')
    }
  }

  private bolt(x:number,y:number,angle:number,speed:number,kind:'bolt'|'orb'|'plasma') {
    const v = Math.min(425,speed*(1+.05*this.g.sector+.04*this.g.cycle))
    this.g.shots.push({x,y,vx:Math.sin(angle)*v,vy:Math.cos(angle)*v,
      hostile:true,r:kind==='plasma' ? 12 : kind==='orb' ? 10 : 8,kind})
  }
}
