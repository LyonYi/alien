import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'
import { weaponPattern,weaponStats,upgradeCost,MAX_SKILL } from '../src/core/progression'
import { defaults,decode,importProfile,serialize,KEY } from '../src/profile'
import { Storage } from '../src/storage'

const wait=(g:Game,seconds:number)=>{for(let i=0;i<seconds*60;i++)g.step(1/60,{axis:0,beam:false})}

test('weapons fire automatically and global tiers use the same volley as the hangar preview',()=>{
  for(let id=0;id<4;id++)for(let tier=0;tier<=MAX_SKILL;tier++){
    const g=new Game(id,52,1600,900,{arsenal:tier,plating:0,magnet:0})
    g.step(1/60,{axis:0,fire:false,beam:false})
    assert.equal(g.shots.filter(s=>!s.hostile).length,weaponPattern(id,tier).length)
    assert.ok(weaponStats(id,tier).power>=weaponStats(id,0).power)
    assert.ok(weaponStats(id,tier).interval<=weaponStats(id,0).interval)
  }
})

test('free movement respects all four boundaries and diagonal speed has no advantage',()=>{
  for(const [w,h] of [[1600,900],[900,1800]]){
    const g=new Game(0,51,w,h)
    g.player.invuln=1000
    for(let i=0;i<300;i++)g.step(1/60,{axis:-1,axisY:-1,beam:false})
    assert.equal(g.player.x,58);assert.equal(g.player.y,100)
    for(let i=0;i<600;i++)g.step(1/60,{axis:1,axisY:1,beam:false})
    assert.equal(g.player.x,w-58);assert.equal(g.player.y,h-64)
    const drag=new Game(0,12,w,h)
    for(let i=0;i<180;i++)drag.step(1/60,{axis:0,beam:false,targetX:w*.75,targetY:h*.4})
    assert.ok(Math.abs(drag.player.x-w*.75)<1&&Math.abs(drag.player.y-h*.4)<1)
  }
  const g=new Game(0,52)
  for(let i=0;i<10;i++)g.step(1/60,{axis:1,axisY:-1,beam:false})
  assert.ok(Math.hypot(g.player.vx,g.player.vy)<=670.001)
})

test('a surviving formation keeps its identity and moves forwards when the next wave enters',()=>{
  const g=new Game(0,75);g.player.invuln=1000
  wait(g,1)
  const survivor=g.enemies[0],oldY=survivor.y,oldId=survivor.id
  g['encounters']['clock']=25
  g.step(1/60,{axis:0,beam:false})
  assert.equal(g.wave,2)
  assert.ok(g.enemies.some(e=>e.id===oldId))
  wait(g,.2)
  assert.ok(survivor.y>oldY)
  assert.ok(g.enemies.some(e=>e.id!==oldId))
})

test('sector travel blends scenery gradually and finishes before the new enemies spawn',()=>{
  const g=new Game(0,62);g.player.invuln=1000
  g['nextSector']()
  assert.equal(g.phase,'travel');assert.equal(g.sceneFrom,0);assert.equal(g.sector,1)
  assert.equal(g.sceneBlend,0)
  const ids=new Set(g.enemies.map(e=>e.id))
  wait(g,3)
  assert.ok(g.sceneBlend>.4&&g.sceneBlend<.6)
  assert.ok(g.enemies.every(e=>ids.has(e.id)))
  wait(g,3.2)
  assert.equal(g.phase,'battle');assert.equal(g.sceneBlend,1)
  assert.ok(g.enemies.some(e=>!ids.has(e.id)))
})

test('enemy resources exist in the field before pickup and are credited exactly once',()=>{
  const g=new Game(0,16)
  const e=g.enemies[0]
  g['hit'](e,1000)
  assert.equal(g.earned,0);assert.equal(g.pickups.length,1)
  const pickup=g.pickups[0],value=pickup.value
  pickup.x=g.player.x;pickup.y=g.player.y
  wait(g,.1)
  assert.equal(g.earned,value);assert.equal(g.pickups.length,0)
  wait(g,.1);assert.equal(g.earned,value)
})

test('global upgrades spend earned funds once, cap at five and migrate old saves',()=>{
  const values=new Map<string,string>()
  Object.assign(globalThis,{localStorage:{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v)}})
  const store=new Storage()
  assert.ok(store.upgrade('arsenal'));assert.equal(store.profile.arsenal,0)
  store.profile.credits=100000
  let spent=0
  for(let i=0;i<5;i++){spent+=upgradeCost(i);assert.equal(store.upgrade('arsenal'),null)}
  assert.equal(store.profile.credits,100000-spent)
  assert.ok(store.upgrade('arsenal'));assert.equal(store.profile.arsenal,5)
  const saved=decode(values.get(KEY)!)
  assert.equal(saved.arsenal,5)
  assert.deepEqual(importProfile(serialize(store.profile)),store.profile)
  const old:Record<string,unknown>={...defaults,best:2000}
  for(const key of ['credits','arsenal','plating','magnet'])delete old[key]
  const migrated=importProfile(JSON.stringify({game:'orbital-defense',version:1,profile:old}))
  assert.equal(migrated.best,2000);assert.equal(migrated.arsenal,0)
})
