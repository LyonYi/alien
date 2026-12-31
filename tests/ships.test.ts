import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'
import { CARDS, SHIPS } from '../src/core/data'
import { weaponPattern, weaponStats } from '../src/core/progression'

const blank = (ship:number, seed:number) => {
  const g = new Game(ship, seed)
  g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
  return g
}

test('Vanguard turns combo into engine stacks and Surge preserves them on a hit', () => {
  const g = blank(0, 101)
  const engine = () => (g as any)['comboEngine']() as { power:number; rate:number }
  assert.deepEqual(engine(), { power:0, rate:0 })
  g.combo = 50
  assert.ok(engine().power > 0 && engine().rate > 0)
  g.levels['momentum'] = 3
  g.combo = 80
  assert.ok(Math.abs(engine().power - 8*(.06+.02*3)) < 1e-9)
  const other = blank(1, 101)
  other.combo = 50
  assert.deepEqual((other as any)['comboEngine'](), { power:0, rate:0 })
  g.combo = 50
  g.levels['surge'] = 1
  g.player.invuln = 0
  g['hurt']()
  assert.equal(g.combo, 10)
})

test('Gemini rewards close range and refunds reload on kills', () => {
  const shot = (gap:number) => {
    const g = blank(1, 55)
    g.player.x = 800; g.player.y = 800
    g.enemies.push({id:1, kind:'scout', x:800, y:800-gap, w:80, h:62, hp:100000, maxHp:100000, flash:0} as any)
    g.shots.push({x:800, y:800-gap, vx:0, vy:0, r:6, kind:'bullet', hostile:false,
      power:100, charge:0, pierce:0, drone:false} as any)
    ;(g as any)['collideRound'](g.shots[0])
    return 100000 - g.enemies[0].hp
  }
  const near = shot(250), far = shot(700)
  assert.ok(near > far, `${near} > ${far}`)
  assert.equal(far, 100)
  const g = blank(1, 56)
  g['weaponTimer'] = .2
  ;(g as any)['hit']({id:9, kind:'scout', x:100, y:100, w:80, h:62, hp:1, maxHp:37, flash:0}, 1000)
  assert.ok(g['weaponTimer'] < .2)
  const control = blank(0, 56)
  control['weaponTimer'] = .2
  ;(control as any)['hit']({id:9, kind:'scout', x:100, y:100, w:80, h:62, hp:1, maxHp:37, flash:0}, 1000)
  assert.equal(control['weaponTimer'], .2)
})

test('Thunder stacks armour break and its ultimate adds a full-lane rail round', () => {
  const g = blank(2, 58)
  const e = {id:1, kind:'guard', x:700, y:400, w:112, h:85, hp:100000, maxHp:100000, flash:0} as any
  g.enemies.push(e)
  ;(g as any)['hit'](e, 100)
  assert.equal(e.mark, 1)
  assert.equal(e.markTime, 4)
  ;(g as any)['hit'](e, 100)
  assert.equal(e.mark, 2)
  assert.equal(100000 - e.hp, 208)
  g.levels['armorbreak'] = 2
  e.mark = 0; e.markTime = 0
  ;(g as any)['hit'](e, 100)
  assert.equal(e.mark, 1)
  assert.equal(e.markTime, 6)
  e.mark = 3
  ;(g as any)['hit'](e, 100)
  assert.equal(e.mark, 3)
  const rail = blank(2, 59)
  rail.player.energy = 100
  rail.step(1/60, {axis:0, beam:true})
  assert.ok(rail.shots.some(s => (s as any).pierce === 999))
})

test('Halo chains beam kills and Lens widens its beam', () => {
  const g = blank(3, 60)
  g.player.beam = 2
  const kill = {id:1, kind:'scout', x:700, y:400, w:80, h:62, hp:5, maxHp:10000, flash:0} as any
  const near = {id:2, kind:'scout', x:760, y:400, w:80, h:62, hp:1000, maxHp:10000, flash:0} as any
  const far = {id:3, kind:'scout', x:1100, y:400, w:80, h:62, hp:1000, maxHp:10000, flash:0} as any
  g.enemies.push(kill, near, far)
  ;(g as any)['hit'](kill, 100, false, true, true)
  assert.ok(near.hp < 1000)
  assert.equal(far.hp, 1000)
  const base = (g as any)['beamRadius'] as number
  g.levels['lens'] = 3
  assert.ok(((g as any)['beamRadius'] as number) > base)
})

test('each hangar slot only drafts its own exclusive cards', () => {
  for (let ship = 0; ship < SHIPS.length; ship++) {
    assert.ok(CARDS.filter(c => c.ship === ship).length >= 2)
    const g = blank(ship, 88)
    for (let i = 0; i < 30; i++) {
      g['levels'] = {}
      ;(g as any)['offer']()
      assert.equal(g.phase, 'upgrade')
      for (const card of g.choices) if (card.ship !== undefined) assert.equal(card.ship, ship)
    }
  }
})

test('main cannon research unlocks ship-specific evolutions at tiers two and four', () => {
  const skills = (arsenal:number) => ({arsenal, plating:0, magnet:0})
  const base = new Game(0, 11, 1600, 900, skills(0))
  base.combo = 60
  const tier2 = new Game(0, 11, 1600, 900, skills(2))
  tier2.combo = 60
  assert.ok((tier2 as any)['comboEngine']().power > (base as any)['comboEngine']().power)
  const tier4 = new Game(0, 11, 1600, 900, skills(4))
  tier4.combo = 80
  tier4.levels['momentum'] = 3
  assert.ok(Math.abs((tier4 as any)['comboEngine']().power - 8*(.06+.06+.015)) < 1e-9)

  const nearDamage = (arsenal:number) => {
    const g = new Game(1, 55, 1600, 900, skills(arsenal))
    g.enemies = []; g.shots = []; g.warnings = []; g.pickups = []
    g.player.x = 800; g.player.y = 800
    g.enemies.push({id:1, kind:'scout', x:800, y:550, w:80, h:62, hp:100000, maxHp:100000, flash:0} as any)
    ;(g as any)['collideRound']({x:800, y:550, vx:0, vy:0, r:6, kind:'bullet', hostile:false,
      power:100, charge:0, pierce:0, drone:false})
    return 100000 - g.enemies[0].hp
  }
  assert.ok(nearDamage(2) > nearDamage(0))

  const thunder = new Game(2, 58, 1600, 900, skills(2))
  thunder.enemies = []; thunder.shots = []; thunder.warnings = []; thunder.pickups = []
  const marked = {id:1, kind:'guard', x:700, y:400, w:112, h:85, hp:100000, maxHp:100000, flash:0} as any
  thunder.enemies.push(marked)
  for (let i = 0; i < 6; i++) (thunder as any)['hit'](marked, 10)
  assert.equal(marked.mark, 4)
  const thunder4 = new Game(2, 58, 1600, 900, skills(4))
  thunder4.enemies = []; thunder4.shots = []; thunder4.warnings = []; thunder4.pickups = []
  const marked4 = {id:1, kind:'guard', x:700, y:400, w:112, h:85, hp:100000, maxHp:100000, flash:0} as any
  thunder4.enemies.push(marked4)
  ;(thunder4 as any)['hit'](marked4, 100)
  ;(thunder4 as any)['hit'](marked4, 100)
  assert.equal(100000 - marked4.hp, 210)

  const halo = new Game(3, 60, 1600, 900, skills(0))
  const halo4 = new Game(3, 60, 1600, 900, skills(4))
  assert.ok((halo4 as any)['beamRadius'] > (halo as any)['beamRadius'])
})

test('weapon patterns originate at modeled hull muzzles and alternate single-barrel pods', () => {
  for (let id = 0; id < SHIPS.length; id++) {
    const stats = weaponStats(id, 0)
    const main = weaponPattern(id, 0, 0).filter(s => !s.auxiliary)
    assert.equal(main.length, stats.barrels)
    for (const [i, shot] of main.entries()) {
      const muzzle = stats.muzzles[i % stats.muzzles.length]
      assert.ok(Math.abs(shot.x - muzzle.x * 102) < 1e-6)
      assert.ok(Math.abs(shot.y - muzzle.y * 102) < 1e-6)
    }
  }
  // Vanguard and Thunder have one logical barrel but two visible pods.
  for (const id of [0, 2]) {
    const left = weaponPattern(id, 0, 0)[0]
    const right = weaponPattern(id, 0, 1)[0]
    assert.ok(left.x < 0 && right.x > 0 && Math.abs(left.x + right.x) < 1e-6)
  }
  // Gemini fires both pods at once.
  const gemini = weaponPattern(1, 0)
  assert.equal(gemini.length, 2)
  assert.ok(gemini[0].x < 0 && gemini[1].x > 0)
  // Research auxiliaries also sit on visible wing hardpoints, inside the hull span.
  const aux = weaponPattern(1, 2).filter(s => s.auxiliary)
  assert.equal(aux.length, 2)
  assert.ok(aux.every(s => Math.abs(s.x) > 0 && Math.abs(s.x) < 52))
})
