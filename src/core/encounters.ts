import type { Enemy, GameState, Kind, SpawnCard, SpawnEntry, Warning, WaveModifier, WaveTheme } from '../types'
import { ENEMY_STATS, FORMATIONS, MODIFIERS, SECTORS, THEMES } from './data'

export const clamp = (n:number, lo:number, hi:number) => Math.max(lo, Math.min(hi, n))
export const WAVE_SECONDS = 18

const CARD_COST: Record<string, number> = { s:1, g:1.6, d:1.6, a:2.6, n:2.2, h:1.6, e:8, b:2.1, w:1.9, j:9.5, c:9 }

type MoveProfile = { sway:number; freq:number; bob:number; bobFreq:number; push:number; track:number; approach:number }
// Each hull keeps moving after it has assembled: the shared weave is combined
// with a hull-specific strafe, approach and tracking bias. No enemy simply
// parks on its formation slot.
const MOVE_PROFILES: Record<Kind, MoveProfile> = {
  scout:   {sway:185, freq:1.48, bob:30, bobFreq:2.35, push:58, track:.06, approach:1.15},
  gunner:  {sway:150, freq:.94,  bob:24, bobFreq:1.70, push:36, track:.08, approach:.88},
  diver:   {sway:125, freq:1.28, bob:34, bobFreq:2.10, push:64, track:.15, approach:1.25},
  guard:   {sway:72,  freq:.56,  bob:17, bobFreq:1.30, push:24, track:.03, approach:.62},
  sniper:  {sway:175, freq:.73,  bob:20, bobFreq:1.50, push:22, track:.13, approach:.76},
  stealth: {sway:248, freq:2.17, bob:42, bobFreq:3.05, push:112, track:.17, approach:1.55},
  elite:   {sway:186, freq:1.14, bob:34, bobFreq:1.90, push:66, track:.11, approach:1.02},
  bomber:  {sway:112, freq:.68,  bob:22, bobFreq:1.40, push:30, track:.05, approach:.75},
  weaver:  {sway:164, freq:1.32, bob:28, bobFreq:2.10, push:52, track:.08, approach:1.05},
  juggernaut:{sway:62, freq:.42, bob:16, bobFreq:.90,  push:20, track:.04, approach:.50},
  commander:{sway:150, freq:.72, bob:24, bobFreq:1.25, push:28, track:.08, approach:.70},
  boss:    {sway:0, freq:1, bob:0, bobFreq:1, push:0, track:0, approach:1},
}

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
  phaseSeen?:number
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
      g.waveThemeDesc = SECTORS[g.sector].bars + ' 条阶段血条 · 击破全部血条'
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

  // One shared pressure tier drives formation count, wave budget and the
  // number of enemies that can be alive together. It rises with every sector,
  // every second wave and every endless cycle.
  private pressureTier() {
    const g=this.g
    return g.sector*2 + Math.floor(Math.max(0,g.wave-1)/2) + g.cycle*3 + (g.elite?1:0)
  }

  private enemyCap() {
    const g=this.g
    return Math.min(92, 44 + g.sector*8 + Math.floor(Math.max(0,g.wave-1)/2)*2
      + g.cycle*9 + (g.elite?4:0))
  }

  // A wave is a themed mini-programme: a build-up card, two peak cards and a
  // closing card, drawn from the theme's seeded card pool. Cards never repeat
  // back to back, at least two arrival edges are guaranteed, and the pressure
  // budget keeps expensive formations from overflowing a single wave.
  private makePlan():PlanItem[] {
    const g = this.g
    const tier=this.pressureTier()
    const open = THEMES.filter(t => this.themeOpen(t))
    const freshThemes = open.filter(t => t.id !== this.lastTheme)
    const endlessWeight = g.cycle > 0 ? 1 + .15*g.cycle : 1
    const hardThemeWeight = 1 + g.sector*.08 + Math.max(0,g.wave-1)*.02 + g.cycle*.1
    const theme = this.pickWeighted(freshThemes.length ? freshThemes : open,
      t => t.weight * (g.elite && t.id === 'elite' ? 2 : 1)
        * (t.id==='elite' || t.id==='barrage' ? endlessWeight : 1)
        * (t.id==='elite' || t.id==='siege' || t.id==='fortress' || t.id==='barrage' ? hardThemeWeight : 1))
    this.theme = theme
    this.lastTheme = theme.id
    g.waveTheme = theme.name
    g.waveThemeDesc = theme.desc
    // Wave modifiers layer on top of the theme and become more common in
    // endless cycles.
    const chance = g.cycle > 0 ? Math.min(.9, .55 + .05*g.cycle)
      : g.sector === 0 ? (g.wave >= 2 ? .34 : 0) : Math.min(.75,.42 + g.sector*.06 + g.wave*.025)
    let modifier:WaveModifier | null = null
    if (this.random() < chance) {
      const openModifiers = MODIFIERS.filter(m => this.modifierOpen(m))
      if (openModifiers.length) modifier = this.pickWeighted(openModifiers,
        m => m.weight * (g.cycle > 0 && (m.id === 'escort' || m.id === 'rapid') ? 1.3 : 1))
    }
    g.waveModifier = modifier?.id ?? ''
    const plan: PlanItem[] = []
    let budget = 38 + g.sector*8 + Math.max(0,g.wave-1)*2.5 + g.cycle*14 + tier*2
      + (modifier?.id === 'reinforce' ? 18 : 0)
    let last = this.lastCard
    const extraCards = Math.min(5, Math.ceil(tier/2))
    const limit = Math.min(10, (theme.maxCards ?? 4) + extraCards
      + (modifier?.id === 'reinforce' ? 1 : 0))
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
    if (g.elite) {
      const escort:SpawnCard = { id:'elite-route', row:'esg', entries:['top','left','right'], weight:1 }
      plan.push({ at:0, card:escort, entry:'top' })
    }
    if (modifier?.id === 'escort') {
      const escort:SpawnCard = { id:'modifier-escort', row:'esg', entries:['top','left','right'], weight:1 }
      plan.push({ at:0, card:escort, entry:'top' })
    }
    // More formations are packed into the same wave window: smaller waves keep
    // their deliberate build-up, while late sectors deliver a dense stream.
    const count=plan.length
    const roll=this.random()
    const spacing=count<=1 ? 0 : Math.min(4.2,13.6/(count-1))
    for(let i=0;i<count;i++){
      plan[i].at = i===0 ? 0 : i*spacing + roll*(i/(count-1))*.9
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
    if (this.enemies.length >= this.enemyCap()) return
    const g = this.g
    const sector = kind === 'boss' ? SECTORS[g.sector] : null
    const spec = sector ?? ENEMY_STATS[kind as Exclude<Kind,'boss'>]
    // Health, damage pressure and projectile speed all climb inside a sector
    // as the wave counter rises, instead of jumping only at sector borders.
    const factor = kind === 'boss' ? 1
      : (1 + g.sector * .55 + Math.max(0, g.wave - 1) * .14) * (g.elite ? 1.2 : 1)
    const hp = Math.round(spec.hp * factor * (1 + (kind === 'boss' ? .8 : .7) * g.cycle))
    const fromSide = entry === 'left' || entry === 'right' || entry === 'topleft' || entry === 'topright'
    const fromTop = entry === 'top' || entry === 'topleft' || entry === 'topright'
    const startX = fromSide ? (side < 0 ? -spec.w*.6 : g.width+spec.w*.6) : x
    const startY = fromTop ? (entry === 'top' ? -spec.h/2 : -spec.h*.6) : y
    const shield = sector ? Math.round(sector.shield*(1+.65*g.cycle)) : 0
    const shieldActive = !!sector && sector.shieldMode!=='none' && shield>0
    const armor = kind === 'boss' ? 0 : ((spec as {armor?:number}).armor ?? 0)
    this.enemies.push({
      id:++this.nextId, kind, sector:g.sector, w:spec.w, h:spec.h, x:startX, y:startY, hp, maxHp:hp, flash:0,
      age:0, home:x, row:y, dir, next:kind === 'boss' ? .9 : .95 + this.random()*.65, pattern:0,
      entry, side, armor,
      ...(sector ? {
        bars:sector.bars, bar:1, bossPhase:1, phaseSeen:1,
        shieldMode:sector.shieldMode, shield, maxShield:shield, shieldActive,
        shieldBreak:0, shieldTimer:sector.shieldMode==='phase' ? 5.6 : 0,
      } : {}),
    })
  }

  // Clearing the final planned formation ends the wave immediately; the
  // safety timer remains for stragglers. The boss wave never ends this way.
  get done() {
    return this.clock >= WAVE_SECONDS - 1e-8
      || (this.g.wave !== 7 && this.planIndex >= this.plan.length && this.g.enemies.length === 0)
  }

  private difficulty() {
    const g = this.g
    return 1 + g.sector * .38 + Math.max(0, Math.min(6, g.wave - 1)) * .09
      + g.cycle * .45 + (g.elite ? .25 : 0)
  }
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
      if (next && this.enemies.length < this.enemyCap()-2) {
        const due = this.clock >= next.at
        // A fast clear pulls the next card ahead, but at most once every 1.25s.
        const rush = this.emptyFor > .25 && this.clock >= this.lastSpawn + 1.25
        if (due || rush) this.spawnNext()
      }
    }
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash-dt)
      e.age += dt
      if (e.kind === 'boss') { this.updateBossShield(e,dt); this.boss(e) }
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
        const f = Math.min(1,(t-e.diveStart)/.74)
        const diveEnd=this.g.player.y+100*this.heightScale
        e.y = e.diveY! + (diveEnd-e.diveY!)*f
        e.x = e.home + (e.diveX!-e.home)*f
        if (f>=1 || e.y > diveEnd+70) e.hp = 0
      }
      return
    }
    const g = this.g, hs = this.heightScale
    const t1 = t*(e.kind === 'stealth' ? 2.4 : 1)
    const sweep = 2/Math.PI * Math.asin(Math.sin(t1*.56))
    const amplitude = e.kind === 'stealth' ? 157 : 125
    const slotX = clamp(e.home + e.dir * amplitude * sweep, e.w*.55, g.width-e.w*.55)
    const slotY = e.row + t*19*hs
    if (e.entry === 'top') {
      const f = this.entryProgress(t,false)
      e.x = slotX
      e.y = -e.h*.5 + (slotY+e.h*.5)*f
    } else if (e.entry === 'topleft' || e.entry === 'topright') {
      const f = this.entryProgress(t,true)
      const startX = e.side < 0 ? -e.w*.6 : g.width+e.w*.6
      const startY = -e.h*.6
      e.x = startX + (slotX-startX)*f
      e.y = startY + (slotY-startY)*f
    } else {
      const f = this.entryProgress(t,true)
      const startX = e.side > 0 ? g.width+e.w*.6 : -e.w*.6
      e.x = startX + (slotX-startX)*f
      e.y = slotY
    }
    const joined = e.entry === 'top' ? 2.1 : 2.5
    if (t > joined) {
      const u = t-joined
      const profile = MOVE_PROFILES[e.kind]
      const ramp = clamp(u/.65,0,1)
      const phase = e.id*1.618
      const joinX = clamp(e.home + e.dir*amplitude*2/Math.PI*Math.asin(Math.sin(joined*.56)),e.w*.55,g.width-e.w*.55)
      const joinY = e.row + joined*19*hs
      // Joined hulls keep changing altitude and lane: they push toward an
      // engagement band, strafe on two frequencies and bias toward the player.
      const targetY = clamp(joinY + profile.push*hs, 140*hs, Math.max(160*hs,g.player.y-180*hs))
      const approach = 1-Math.exp(-u*profile.approach)
      const sway = profile.sway*Math.sin(u*profile.freq+phase)*ramp
        + (e.kind==='scout'||e.kind==='stealth' ? profile.sway*.32*Math.sin(u*2.7+phase*1.4)*ramp : 0)
      const bob = profile.bob*Math.sin(u*profile.bobFreq+phase)*ramp
      const track = (g.player.x-e.home)*profile.track*clamp(u/2.6,0,1)
      e.x = clamp(joinX + sway + track, e.w*.55, g.width-e.w*.55)
      e.y = Math.max(e.h*.5, joinY + (targetY-joinY)*approach + bob)
    }
    // Firing is no longer limited to a narrow upper band: once inside the
    // field every hull keeps shooting while it maneuvers, until it reaches
    // the player's last line of defense.
    if (t < e.next || e.y < 96*hs || e.y > g.player.y-110*hs
      || e.x < e.w*.25 || e.x > g.width-e.w*.25 || this.cooldown > 0) return
    const difficulty = this.difficulty()
    // A shared cooldown spaces volleys so a full screen does not become an
    // unavoidable wall, while individual cadences keep pressure continuous.
    this.cooldown = Math.max(.14,(.48-.035*g.sector)/difficulty)*(g.waveModifier==='rapid' ? .8 : 1)
    const cadence = e.kind==='guard' ? 2.05 : e.kind==='elite' ? 1.72 : e.kind==='stealth' ? 1.58
      : e.kind==='juggernaut' ? 2.15 : e.kind==='commander' ? 1.95 : e.kind==='bomber' ? 1.95
      : e.kind==='weaver' ? 1.72 : 1.82
    e.next = t + Math.max(.58,cadence/(.62+.38*difficulty) + this.random()*.38)
    const pattern = e.pattern++
    if (e.kind === 'diver' && this.laserDelay <= 0) {
      e.diveStart = t + .86
      e.home = e.x
      e.diveY = e.y
      e.diveX = clamp(g.player.x,e.w*.55,g.width-e.w*.55)
      this.warn(e, e.diveX, 58, true)
    } else if (e.kind === 'sniper' && this.laserDelay <= 0) {
      this.warn(e, g.player.x, pattern%3===2 ? 58 : 40)
      if(pattern%3===2) this.fan(e,3,.2,300)
    } else if (e.kind === 'gunner') {
      this.fan(e, pattern%3===2 ? 5 : 3, pattern%3===2 ? .26 : .32, 272)
    } else if (e.kind === 'elite') {
      if (pattern%4===1) this.sweep(e,7,285,'plasma',t)
      else if (pattern%4===2) {
        this.fan(e,3,.24,296,-64,'plasma')
        this.fan(e,3,.24,296,64,'plasma')
      } else if (pattern%4===3) this.enemyMissiles(e,2,218)
      else this.fan(e,5,.29,296,0,'plasma')
    } else if (e.kind === 'juggernaut') {
      if (pattern%3===0) this.sweep(e,8,270,'plasma',t*.72)
      else if (pattern%3===1) {
        this.fan(e,7,.25,288,0,'plasma')
        if(pattern%2===0) this.enemyMines(e,2)
      } else {
        this.enemyMines(e,2)
        this.fan(e,4,.3,260,0,'bolt')
      }
    } else if (e.kind === 'commander') {
      if (pattern%3===0) this.fan(e,4,.28,288,0,'plasma')
      else if (pattern%3===1) this.enemyMissiles(e,3,220)
      else {
        const summoned=this.summonScouts(e,2)
        if(summoned) this.fan(e,3,.3,275,0,'bolt')
        else this.enemyMissiles(e,4,226)
      }
    } else if (e.kind === 'bomber') {
      if (pattern%2===0) {
        this.enemyMines(e,g.sector>0?2:1)
        this.fan(e,2,.3,250,0,'plasma')
      } else this.fan(e,3,.24,265,0,'bolt')
    } else if (e.kind === 'weaver') {
      this.sweep(e,pattern%2?4:5,282,'orb',t*1.8)
    } else if (e.kind === 'guard') {
      this.fan(e, pattern%2 ? 3 : 2, .34, 250, 0, 'plasma')
    } else if (e.kind === 'stealth') {
      this.fan(e,2,.15,405,0,'orb')
    } else if (e.kind === 'scout') {
      this.fan(e,pattern%3===2 ? 3 : 1, .17, 345)
    } else {
      this.fan(e,1,0,310)
    }
  }

  private warn(e:Actor, target:number, width:number, dive=false) {
    // Lasers pass through the locked horizontal coordinate at player height.
    const y = e.y+e.h*.26
    const targetY=Math.max(y+80,this.g.player.y)
    const x2 = dive ? target : e.x + (target-e.x)*(this.g.height-y)/(targetY-y)
    this.warnings.push({owner:e, x:e.x, y, x2, y2:this.g.height, width, active:false, dive, target, targetY,timer:dive ? .86 : 1.16})
    this.laserDelay = 2.4
  }

  private updateBossShield(e:Actor, dt:number) {
    if (!e.shieldMode || e.shieldMode==='none' || !e.maxShield) return
    const g=this.g
    if ((e.shieldBreak??0)>0) {
      e.shieldBreak=Math.max(0,(e.shieldBreak??0)-dt)
      if (e.shieldBreak<1e-6) {
        e.shieldBreak=0
        e.shieldActive=true
        e.shield=e.maxShield
        e.shieldTimer=e.shieldMode==='phase' ? 5.6 : 0
        g.events.push({kind:'shieldRestore',x:e.x,y:e.y,damage:e.maxShield})
      }
      return
    }
    // Phase shields are not simply extra HP: they open and collapse on a
    // timer. A depleted field becomes a real stagger window instead.
    if (e.shieldMode==='phase') {
      e.shieldTimer=(e.shieldTimer??5.6)-dt
      if (e.shieldTimer<=0) {
        if (e.shieldActive) {
          e.shieldActive=false
          e.shield=0
          e.shieldTimer=4.2
          g.events.push({kind:'shieldBreak',x:e.x,y:e.y,damage:0})
        } else {
          e.shieldActive=true
          e.shield=e.maxShield
          e.shieldTimer=5.6
          g.events.push({kind:'shieldRestore',x:e.x,y:e.y,damage:e.maxShield})
        }
      }
    }
  }

  private boss(e:Actor) {
    const g = this.g, t = e.age
    const bars=Math.max(1,e.bars??1)
    const phase=clamp(e.bar??1,1,bars)
    e.bossPhase=phase
    if (e.phaseSeen===undefined) e.phaseSeen=phase
    // Breaking a health bar ends the current attack cycle. The next bar always
    // announces itself, resets to a new move pool and speeds up the final bar.
    if (e.phaseSeen<phase) {
      e.phaseSeen=phase
      e.pattern=0
      e.next=t+.72
      if (phase===bars) {
        const summon:Kind=g.sector===0 ? 'scout' : g.sector===1 ? 'gunner' : 'stealth'
        const offset=Math.min(510,g.width*.38)
        for (const dir of [-1,1]) this.add(summon,g.width/2+dir*offset,292*this.heightScale,dir)
      }
      return
    }
    const rage=phase>=2
    const final=phase===bars
    const axis = g.sector===0 ? .61 : g.sector===1 ? .88 : .76
    const amplitude=Math.max(0,Math.min(g.sector===1 ? 486 : 425,(g.width-e.w)/2-24))
    // Two-frequency drift keeps the boss sliding across the arena instead of
    // repeating one flat sine.
    e.x = clamp(g.width/2 + Math.sin(axis*t)*amplitude + Math.sin(axis*1.73*t+1.2)*amplitude*.15,
      e.w*.5+18,g.width-e.w*.5-18)
    e.y = e.row + Math.sin(t*2.05)*31 + Math.sin(t*1.07+.6)*14 - (e.row+e.h/2)*Math.max(0,1-t/1.5)**2
    // A broken force field staggers the boss: no volleys and +25% damage taken.
    if ((e.shieldBreak??0)>0) {
      e.next=Math.max(e.next,t+(e.shieldBreak??0)+.12)
      return
    }
    if (t < e.next) return
    // Every health bar gets its own attack script instead of repeating the
    // same rotation with bigger numbers.
    //   phase 1: aimed fans, sweeps, locks, sector signature, side fans, orbs
    //   phase 2: missiles, mines, plasma bursts, moving curtain, locks, fans
    //   final  : berserk-only patterns plus the fastest, thickest volleys
    const pool=final ? [10,11,12,13,9,8,7] : rage ? [8,9,6,7,2,4] : [0,1,2,3,4,5]
    const beat=pool[e.pattern++ % pool.length]
    const pace=phase===1 ? 1 : final ? .58 : .8
    const boost=final ? 1.16 : rage ? 1.08 : 1
    e.next = t + Math.max(.44, (1.1 - .035*g.sector - .02*g.cycle) * pace)
    if (beat === 0) {
      this.fan(e, 5, .3, 300*boost, 0, 'bolt')
    } else if (beat === 1) {
      this.sweep(e, 5, 305*boost, g.sector===2 ? 'orb' : 'bolt', t)
    } else if (beat === 2) {
      const locks = phase===1 ? 1 : final && bars>=3 ? 3 : 2
      const dir = g.player.x < g.width/2 ? 1 : -1
      this.warn(e, g.player.x, 72)
      if (locks >= 2) this.warn(e, clamp(g.player.x + dir*Math.min(340,g.width*.37),30,g.width-30), 72)
      if (locks >= 3) this.warn(e, clamp(g.player.x - dir*Math.min(270,g.width*.29),30,g.width-30), 72)
    } else if (beat === 3) {
      if (g.sector === 0) {
        if (this.enemies.length < 30) {
          const offset = Math.min(500,g.width*.36)
          for (const dir of [-1,1]) this.add('scout',g.width/2+dir*offset,290*this.heightScale,dir)
          if(final) this.add('stealth',g.width/2,250*this.heightScale,1)
        }
        this.fan(e, 3, .36, 280*boost, 0, 'plasma')
      } else if (g.sector === 1) {
        this.curtain(e, phase, false, boost)
      } else {
        for (const side of [-1,1]) this.fan(e,3,.3,315*boost,side*145,'orb')
        this.fan(e,3,.15,350*boost,0,'plasma')
      }
    } else if (beat === 4) {
      for (const side of [-1,1]) this.fan(e,3,.24,310*boost,side*128,'plasma')
    } else if (beat === 5) {
      for (const side of [-1,1]) for (let j=0;j<3;j++) {
        this.bolt(e.x+side*42,e.y+38,side*(.18+j*.2),(235+j*38)*boost,'orb')
      }
      this.g.events.push({kind:'enemyFire',x:e.x,y:e.y+e.h*.24})
    } else if (beat === 6) {
      const x=e.x,y=e.y+e.h*.23
      const angle=clamp(Math.atan2(g.player.x-x,g.player.y-y),-1.04,1.04)
      for (let i=-1;i<=1;i++) this.bolt(x,y,angle+i*(.05+.01*(phase-1)),(400+phase*10)*boost,'plasma')
      this.g.events.push({kind:'enemyFire',x,y})
    } else if (beat === 7) {
      this.curtain(e, phase, true, boost)
    } else if (beat === 8) {
      this.missileVolley(e,phase,final,rage)
    } else if (beat === 9) {
      this.mineField(e,final)
    } else if (beat === 10) {
      // Berserk: aimed plasma fan and a homing salvo arrive together.
      this.fan(e,11,.27,330*boost,0,'plasma')
      this.missileVolley(e,phase,true,true)
    } else if (beat === 11) {
      // Berserk: two counter-phased sweeps overlap into a rotating cage.
      for(let i=0;i<2;i++) this.sweep(e,6,320*boost,g.sector===2?'orb':'plasma',t*1.7+i*3.3)
    } else if (beat === 12) {
      // Berserk: minefield plus a moving-gap plasma curtain.
      this.curtain(e,phase,true,boost)
      this.mineField(e,true)
    } else {
      // Berserk: triple laser locks cover the side fans.
      const dir=g.player.x<g.width/2 ? 1 : -1
      this.warn(e,g.player.x,72)
      this.warn(e,clamp(g.player.x+dir*Math.min(340,g.width*.37),30,g.width-30),72)
      this.warn(e,clamp(g.player.x-dir*Math.min(270,g.width*.29),30,g.width-30),72)
      for(const side of [-1,1]) this.fan(e,4,.23,335*boost,side*130,'plasma')
    }
  }

  private missileVolley(e:Actor, phase:number, final:boolean, rage:boolean) {
    const g=this.g
    const count=final ? 5 : rage ? 4 : 2
    const y=e.y+e.h*.28
    const base=clamp(Math.atan2(g.player.x-e.x,g.player.y-y),-1.0,1.0)
    for (let i=0;i<count;i++) {
      const offset=i-(count-1)/2
      const angle=base+offset*.11
      const speed=(205+phase*12)*(final?1.14:1)
        *(1+.08*g.sector+.035*Math.min(6,g.wave-1)+.07*g.cycle)
      g.shots.push({x:clamp(e.x+offset*34,40,g.width-40),y,
        vx:Math.sin(angle)*speed,vy:Math.cos(angle)*speed,r:9,kind:'missile',hostile:true})
    }
    g.events.push({kind:'enemyFire',x:e.x,y})
  }

  private mineField(e:Actor, final:boolean) {
    const g=this.g
    const count=final ? 4 : 2
    for (let i=0;i<count;i++) {
      const offset=i-(count-1)/2
      g.shots.push({
        x:clamp(e.x+offset*(count>2?78:96),46,g.width-46),
        y:e.y+e.h*.32+(i%2)*18,
        vx:(this.random()-.5)*34,vy:24+this.random()*16,
        r:14,kind:'mine',hostile:true,fuse:2.4+this.random()*.75,
      })
    }
    g.events.push({kind:'enemyFire',x:e.x,y:e.y+e.h*.3})
  }

  private enemyMissiles(e:Actor,count:number,speed:number) {
    const g=this.g, y=e.y+e.h*.24
    const base=clamp(Math.atan2(g.player.x-e.x,g.player.y-y),-1.0,1.0)
    const v=speed*(1+.08*g.sector+.035*Math.min(6,g.wave-1)+.07*g.cycle)
    for(let i=0;i<count;i++) {
      const offset=i-(count-1)/2
      const angle=base+offset*.15
      g.shots.push({x:clamp(e.x+offset*28,32,g.width-32),y,
        vx:Math.sin(angle)*v,vy:Math.cos(angle)*v,r:8,kind:'missile',hostile:true})
    }
    g.events.push({kind:'enemyFire',x:e.x,y})
  }

  private enemyMines(e:Actor,count:number) {
    const g=this.g
    for(let i=0;i<count;i++) {
      const offset=i-(count-1)/2
      g.shots.push({x:clamp(e.x+offset*74,36,g.width-36),y:e.y+e.h*.28,
        vx:(this.random()-.5)*38,vy:28+this.random()*15,r:13,kind:'mine',hostile:true,
        fuse:2.35+this.random()*.65})
    }
    g.events.push({kind:'enemyFire',x:e.x,y:e.y+e.h*.28})
  }

  private summonScouts(e:Actor,count:number) {
    if(this.enemies.length>=36)return false
    for(let i=0;i<count;i++) {
      const dir=i-(count-1)/2
      this.add('scout',clamp(e.x+dir*88,60,this.g.width-60),
        clamp(e.row-48,150*this.heightScale,280*this.heightScale),dir<0?-1:1)
    }
    return true
  }

  private curtain(e:Actor, phase:number, moving:boolean, boost=1) {
    const g=this.g
    const count=Math.max(7,Math.min(13,Math.floor(g.width/125)))
    // Two adjacent columns are withheld. The moving version makes the safe
    // lane travel across the arena and forces deliberate repositioning.
    const gap = moving
      ? clamp(Math.floor((Math.sin(e.age*1.3)*.5+.5)*(count-3)),0,count-2)
      : Math.floor(this.random()*(count-1))
    for (let i=0; i<count; i++) {
      if (i===gap || i===gap+1) continue
      this.bolt((i+.5)*g.width/count,48*this.heightScale,0,(phase>=2?305:270)*(1+.03*(phase-1))*boost,'plasma')
    }
    g.events.push({kind:'enemyFire',x:g.width/2,y:44*this.heightScale})
  }

  private sweep(e:Actor, count:number, speed:number, kind:'bolt'|'orb'|'plasma', time:number) {
    const x=e.x, y=e.y+e.h*.23
    const centre=Math.sin(time*.95+e.id*.37)*.52
    this.g.events.push({kind:'enemyFire',x,y})
    for (let i=0;i<count;i++) {
      const spread=count<=1 ? 0 : (i/(count-1)-.5)*2.12
      const angle=centre+spread
      if (Math.abs(angle)<1.28) this.bolt(x,y,angle,speed,kind)
    }
  }

  private fan(e:Actor, count:number, spread:number, speed:number, offset=0, kind:'bolt'|'orb'|'plasma'='bolt') {
    const x=e.x+offset, y=e.y+e.h*.23
    const angle = clamp(Math.atan2(this.g.player.x-x, this.g.player.y-y),-1.04,1.04)
    this.g.events.push({kind:'enemyFire',x,y})
    for (let i=0; i<count; i++) {
      const a = angle + (i-(count-1)/2)*spread
      if (Math.abs(a)<1.42) this.bolt(x,y,a,speed,kind)
    }
  }

  private bolt(x:number,y:number,angle:number,speed:number,kind:'bolt'|'orb'|'plasma') {
    const g=this.g
    const v = Math.min(560,speed*(1+.1*g.sector+.045*Math.min(6,g.wave-1)+.09*g.cycle))
    this.g.shots.push({x,y,vx:Math.sin(angle)*v,vy:Math.cos(angle)*v,
      hostile:true,r:kind==='plasma' ? 12 : kind==='orb' ? 10 : 8,kind})
  }
}
