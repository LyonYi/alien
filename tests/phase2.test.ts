import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'
import { MODIFIERS } from '../src/core/data'

const blank = (ship:number, seed:number) => {
  const g = new Game(ship, seed)
  g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
  return g
}

test('bosses escalate through three health phases and call in escorts at phase three', () => {
  const g = new Game(0, 4242)
  g.player.invuln = 1000
  g.wave = 7
  g.enemies = []; g.warnings = []; g.events = []
  const enc = g['encounters'] as any
  enc.start()
  const boss = g.enemies.find(e => e.kind === 'boss') as any
  assert.ok(boss)
  for (let i = 0; i < 90; i++) g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 1)
  boss.hp = boss.maxHp*.55
  g.events = []
  g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 2)
  assert.ok(g.events.some(e => e.kind === 'phase' && e.damage === 2))
  boss.hp = boss.maxHp*.25
  g.events = []
  g.step(1/60, {axis:0, beam:false})
  assert.equal(boss.bossPhase, 3)
  assert.ok(g.events.some(e => e.kind === 'phase' && e.damage === 3))
  assert.ok(g.enemies.some(e => e.kind === 'scout'))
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

test('boss kills open a claimable reward and claiming advances the run', () => {
  const run = (rewardId:string) => {
    const g = new Game(0, 314)
    g.player.invuln = 1000
    g.wave = 7
    g.enemies = []; g.warnings = []; g.events = []
    const enc = g['encounters'] as any
    enc.start()
    const boss = g.enemies.find(e => e.kind === 'boss')!
    g['hit'](boss, 100000)
    g.step(1/60, {axis:0, beam:false})
    assert.equal(g.phase, 'reward')
    assert.equal(g.choices.length, 3)
    const index = g.choices.findIndex(c => c.id === rewardId)
    assert.ok(index >= 0)
    g.choose(index)
    return g
  }
  const crystals = run('boss-crystals')
  assert.equal(crystals.phase, 'travel')
  assert.equal(crystals.sector, 1)
  assert.equal(crystals.earned, 60)
  const calibrated = run('boss-calibrate')
  assert.equal(calibrated.phase, 'travel')
  assert.equal((calibrated as any)['calibrations'], 1)
  calibrated['hit']({id:900, kind:'scout', x:calibrated.player.x, y:calibrated.player.y,
    w:80, h:62, hp:1, maxHp:37, flash:0} as any, 100)
  assert.ok(Math.abs(calibrated.xp - 3*1.15) < 1e-9)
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
