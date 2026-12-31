import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'

test('director builds themed waves with varied edges and no back-to-back cards', () => {
  const g = new Game(0, 2468)
  g.player.invuln = 1000
  const themes = new Set<string>()
  for (let wave = 1; wave <= 6; wave++) {
    g.wave = wave
    g.enemies = []; g.warnings = []; g.events = []
    const enc = g['encounters'] as any
    enc.start()
    const plan = enc['plan'] as {card:{id:string; entries:string[]}; entry:string; at:number}[]
    assert.ok(plan.length >= 2)
    assert.equal(plan[0].at, 0)
    assert.notEqual(g.waveTheme, '首领战')
    assert.ok(g.waveThemeDesc.length > 0)
    themes.add(g.waveTheme)
    assert.ok(new Set(plan.map(p => p.entry)).size >= 2)
    for (let i = 1; i < plan.length; i++) assert.notEqual(plan[i].card.id, plan[i-1].card.id)
  }
  assert.ok(themes.size >= 2)

  // Side arrivals slide into their formation and stay inside the playfield.
  const g2 = new Game(0, 2468)
  g2.player.invuln = 1000
  let side: any = null
  for (let i = 0; i < 60*20 && !side; i++) {
    g2.step(1/60, {axis:0, beam:false})
    side = g2.enemies.find((e:any) => e.entry && e.entry !== 'top' && e.age > 0)
  }
  assert.ok(side)
  assert.ok(side.x-side.w/2 >= 0 && side.x+side.w/2 <= g2.width)
})

test('ranked formations fill rows from the hull sequence instead of repeating one hull per column', () => {
  const g = new Game(0, 111)
  g.player.invuln = 1000
  g.enemies = []; g.warnings = []; g.events = []
  const enc = g['encounters'] as any
  enc.placeRow('ddss', 'pair', 1, 'top')
  const actors = g.enemies as any[]
  assert.equal(actors.length, 4)
  const back = actors.filter(e => e.row === 145).map(e => e.kind).sort()
  const front = actors.filter(e => e.row === 145 + 112).map(e => e.kind).sort()
  assert.deepEqual(back, ['diver', 'diver'])
  assert.deepEqual(front, ['scout', 'scout'])
  const columns = new Map<number, string[]>()
  for (const e of actors) columns.set(e.home, [...(columns.get(e.home) ?? []), e.kind])
  assert.ok([...columns.values()].some(kinds => kinds.includes('diver') && kinds.includes('scout')))
})

test('formations burst out, cruise in visibly and keep side entries inside the field', () => {
  const g = new Game(0, 222)
  g.player.invuln = 1000
  g.enemies = []; g.warnings = []; g.events = []
  const enc = g['encounters'] as any
  enc.placeRow('ddss', 'pair', 1, 'top')
  g.player.x = 1400
  const front = g.enemies.find((e:any) => e.kind === 'scout') as any
  assert.ok(front)
  for (let i = 0; i < 18; i++) g.step(1/60, {axis:0, beam:false})
  assert.ok(front.y < front.row - 20, `after .3s y=${front.y} row=${front.row}`)
  for (let i = 0; i < 24; i++) g.step(1/60, {axis:0, beam:false})
  assert.ok(front.y < front.row - 5, `after .7s y=${front.y} row=${front.row}`)
  for (let i = 0; i < 120; i++) g.step(1/60, {axis:0, beam:false})
  assert.ok(Math.abs(front.y - (front.row + front.age*19)) < 1)

  const side = new Game(0, 223)
  side.player.invuln = 1000
  side.enemies = []; side.warnings = []; side.events = []
  const se = side['encounters'] as any
  se.placeRow('ddss', 'pair', 1, 'left')
  side.player.x = 1500
  const far = (side.enemies as any[]).reduce((a,b) => a.home > b.home ? a : b)
  assert.ok((side.enemies as any[]).every(e => e.home < side.width*.5))
  for (let i = 0; i < 18; i++) side.step(1/60, {axis:0, beam:false})
  assert.ok(far.x < far.home - 100, `side entry arrived too fast: x=${far.x} home=${far.home}`)
  for (let i = 0; i < 150; i++) side.step(1/60, {axis:0, beam:false})
  assert.ok(far.x - far.w/2 >= 0 && far.x + far.w/2 <= side.width)
})
