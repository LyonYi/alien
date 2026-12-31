import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'
import { BOSS_REWARDS, MODIFIERS } from '../src/core/data'

const blank = (ship:number, seed:number) => {
  const g = new Game(ship, seed)
  g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
  return g
}

test('bosses use separate phase health bars and call in escorts when the final bar starts', () => {
  const g = new Game(0, 4242)
  g.player.invuln = 1000
  g.wave = 7
  g.enemies = []; g.warnings = []; g.events = []
  const enc = g['encounters'] as any
  enc.start()
  const boss = g.enemies.find(e => e.kind === 'boss') as any
  assert.ok(boss)
  assert.equal(boss.bars,3)
  assert.equal(boss.bar,1)
  assert.equal(boss.shieldMode,'none')
  for (let i = 0; i < 90; i++) g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 1)
  g.events = []
  boss.hp = 1
  g['hit'](boss, 1e9)
  assert.equal(boss.bar, 2)
  assert.equal(boss.hp, boss.maxHp)
  g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 2)
  assert.ok(g.events.some(e => e.kind === 'phase' && e.damage === 2))
  assert.ok(!g.events.some(e => e.kind === 'bossKill'))
  g.events = []
  boss.hp = 1
  g['hit'](boss, 1e9)
  assert.equal(boss.bar, 3)
  assert.equal(boss.hp, boss.maxHp)
  g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 3)
  assert.ok(g.events.some(e => e.kind === 'phase' && e.damage === 3))
  assert.ok(g.enemies.some(e => e.kind === 'scout'))
  assert.ok(!g.events.some(e => e.kind === 'bossKill'))
})

test('wave modifiers are seeded, drawn from data and change the encounter', () => {
  const rich = blank(0, 77)
  rich.waveModifier = 'rich'
  rich['hit']({id:1, kind:'scout', x:100, y:100, w:80, h:62, hp:1, maxHp:37, flash:0} as any, 1000)
  assert.equal(rich.pickups[0].value, 4)
  const normal = blank(0, 77)
  normal['hit']({id:1, kind:'scout', x:100, y:100, w:80, h:62, hp:1, maxHp:37, flash:0} as any, 1000)
  assert.equal(normal.pickups[0].value, 2)

  const cooldown = (modifier:string) => {
    const g = blank(0, 77)
    g.player.invuln = 1000
    g.waveModifier = modifier
    g.enemies.push({id:99, kind:'gunner', x:800, y:200, w:94, h:72, hp:9999, maxHp:9999,
      flash:0, age:10, home:800, row:200, dir:0, next:0, pattern:0, entry:'top', side:0} as any)
    g.step(1/60, {axis:0, beam:false})
    return (g['encounters'] as any)['cooldown'] as number
  }
  const normalCd = cooldown(''), rapidCd = cooldown('rapid')
  assert.ok(rapidCd < normalCd)
  assert.ok(Math.abs(rapidCd/normalCd - .8) < 1e-6)

  const ids = new Set(MODIFIERS.map(m => m.id))
  ids.add('')
  const seen = new Set<string>()
  for (let seed = 1; seed <= 30; seed++) for (let wave = 2; wave <= 6; wave++) {
    const g = new Game(0, seed)
    g.wave = wave
    g.enemies = []; g.warnings = []; g.events = []
    const enc = g['encounters'] as any
    enc.start()
    assert.ok(ids.has(g.waveModifier))
    if (g.waveModifier) seen.add(g.waveModifier)
    if (g.waveModifier === 'escort')
      assert.ok((enc['plan'] as any[]).some(item => item.card.id === 'modifier-escort'))
  }
  assert.ok(seen.size >= 1)
})

test('boss kills offer unique mechanic rewards and every mechanic applies', () => {
  const g = new Game(0, 314)
  g.player.invuln = 1000
  g.wave = 7
  g.enemies = []; g.warnings = []; g.events = []
  const enc = g['encounters'] as any
  enc.start()
  const boss = g.enemies.find(e => e.kind === 'boss')!
  for (let bar=0;bar<6&&g.enemies.some(e=>e.kind==='boss');bar++) {
    const target = g.enemies.find(e=>e.kind==='boss')!
    target.hp=1
    target.shield=0
    target.shieldActive=false
    target.shieldBreak=0
    g['hit'](target, 100000)
  }
  g.step(1/60, {axis:0, beam:false})
  assert.equal(g.phase, 'reward')
  assert.equal(g.choices.length, 3)
  assert.equal(new Set(g.choices.map(c => c.id)).size, 3)
  // One resource choice keeps the safety net; two rule-changing technologies
  // are always present.
  assert.equal(g.choices.filter(c => c.mechanic).length, 2)
  assert.ok(g.choices.some(c => !c.mechanic))

  const claim = (rewardId:string) => {
    const h = new Game(0, 314)
    h.player.invuln = 1000
    h.phase = 'reward'
    h['afterReward'] = 'sector'
    h.choices = [BOSS_REWARDS.find(c => c.id === rewardId)!]
    assert.ok(h.choices[0])
    h.choose(0)
    return h
  }
  const crystals = claim('boss-crystals')
  assert.equal(crystals.phase, 'travel')
  assert.equal(crystals.sector, 1)
  assert.equal(crystals.earned, 60)

  const echo = claim('boss-echo')
  assert.equal((echo as any)['echoRank'], 1)
  echo.enemies = []
  echo.shots = []
  const near = {id:1, kind:'scout', x:echo.player.x, y:echo.player.y-120, w:80, h:62, hp:1000, maxHp:1000, flash:0} as any
  const far = {id:2, kind:'scout', x:echo.player.x+700, y:echo.player.y-120, w:80, h:62, hp:1000, maxHp:1000, flash:0} as any
  echo.enemies.push(near, far)
  echo.shots.push(
    {x:echo.player.x+80, y:echo.player.y-60, vx:0, vy:0, r:8, kind:'bolt', hostile:true},
    {x:echo.player.x+700, y:echo.player.y-60, vx:0, vy:0, r:8, kind:'bolt', hostile:true},
  )
  ;(echo as any)['releaseEcho']()
  assert.ok(near.hp < 1000 && far.hp === 1000)
  assert.equal(echo.shots.length, 1)

  const prism = claim('boss-prism')
  assert.equal((prism as any)['prismRank'], 1)
  prism.enemies = [{id:8, kind:'guard', x:900, y:400, w:112, h:85, hp:10000, maxHp:10000, flash:0} as any]
  ;(prism as any)['prismBurst']({id:1, kind:'scout', x:600, y:400, w:80, h:62, hp:1000, maxHp:1000, flash:0}, 100)
  assert.equal(prism.shots.filter(s => s.kind === 'shard').length, 2)

  const orbital = claim('boss-orbital')
  assert.equal((orbital as any)['orbitalRank'], 1)
  orbital.enemies = [{id:9, kind:'scout', x:800, y:300, w:80, h:62, hp:10000, maxHp:10000, flash:0} as any]
  orbital.shots = [{x:810, y:310, vx:0, vy:0, r:8, kind:'bolt', hostile:true}]
  orbital['events'] = []
  ;(orbital as any)['orbitalTimer'] = 0
  ;(orbital as any)['updateOrbital'](.01)
  assert.ok(orbital.enemies[0].hp < 10000)
  assert.equal(orbital.shots.length, 0)
  assert.ok(orbital.events.some(e => e.kind === 'orbital'))

  const wing = claim('boss-wing')
  assert.equal((wing as any)['wingBonus'], 2)
  assert.ok(wing.drones.some(d => d.kind === 'rail'))
  assert.ok(wing.drones.some(d => d.kind === 'aegis'))
})

test('analysis research raises upgrade progress gain', () => {
  const xpFor = (analysis:number) => {
    const g = new Game(0, 315, 1600, 900, {arsenal:0, plating:0, magnet:0, analysis})
    g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
    g['hit']({id:901, kind:'scout', x:g.player.x, y:g.player.y, w:80, h:62,
      hp:1, maxHp:37, flash:0} as any, 100)
    return g.xp
  }
  assert.ok(Math.abs(xpFor(0) - 3) < 1e-9)
  assert.ok(Math.abs(xpFor(5) - 3*1.4) < 1e-9)
})

test('kills fill the in-run upgrade meter and open a reward before the wave ends', () => {
  const g = new Game(0, 808)
  g.player.invuln = 1000
  g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
  assert.equal(g.xpNeed, 100)
  let kills = 0
  for (let i = 0; i < 80 && g.phase === 'battle'; i++) {
    g['hit']({id:1000+i, kind:'scout', x:g.player.x, y:g.player.y, w:80, h:62,
      hp:1, maxHp:37, flash:0} as any, 100)
    kills++
    g.step(1/60, {axis:0, beam:false})
  }
  assert.ok(kills < 80)
  assert.equal(g.wave, 1)
  assert.equal(g.phase, 'upgrade')
  assert.equal(g.upgrades, 1)
  assert.ok(g.choices.length >= 1)
  const before = g.wave
  g.choose(0)
  assert.equal(g.phase, 'battle')
  assert.equal(g.wave, before)
})
