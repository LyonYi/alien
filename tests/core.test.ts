import test from 'node:test'
import assert from 'node:assert/strict'
import { CARDS, ENEMY_STATS, MODIFIERS, SECTORS, SHIPS, SUPPLIES, THEMES } from '../src/core/data'
import { Game } from '../src/core/game'

const tick=(g:Game,seconds:number,controls={axis:0,fire:false,beam:false})=>{
  for(let i=0;i<Math.ceil(seconds*60);i++)g.step(1/60,controls)
}
const safe=(g:Game)=>{g.player.invuln=10000}
const drain=(g:Game)=>g.events.splice(0)
const finishTravel=(g:Game)=>{
  for(let i=0;g.phase==='travel'&&i<600;i++)g.step(1/60,{axis:0,beam:false})
  assert.notEqual(g.phase,'travel')
}
const finishDraft=(g:Game, index=0)=>{
  while(g.phase==='upgrade')g.choose(Math.min(index,g.choices.length-1))
}
const clearWave=(g:Game, wave:number)=>{
  for(let i=0;i<20000;i++){
    if(g.phase==='upgrade'||g.phase==='reward'){g.choose(0);continue}
    if(g.phase==='travel'){g.step(1/60,{axis:0,beam:false});continue}
    if(g.phase==='route'||g.phase==='dead'||g.phase==='victory')return
    if(g.wave!==wave)return
    if(g.phase==='battle')g.step(1/60,{axis:0,beam:false})
    else return
  }
  throw Error('wave did not finish')
}
const clearEnemies=(g:Game)=>{
  for(const e of g.enemies)e.hp=0
  g.enemies=[]
}
const killBoss=(g:Game)=>{
  for(let bars=0;bars<10&&g.enemies.some(e=>e.kind==='boss');bars++){
    const boss=g.enemies.find(e=>e.kind==='boss')!
    boss.hp=1
    boss.shield=0
    boss.shieldActive=false
    boss.shieldBreak=0
    g['hit'](boss,1e9)
  }
  tick(g,.1,{axis:0,fire:false,beam:false})
  if((g.phase as string)==='reward')g.choose(0)
  finishTravel(g)
}
const reachBoss=(g:Game,routeElite=false)=>{
  for(let wave=1;wave<=3;wave++){
    assert.equal(g.wave,wave)
    clearWave(g,wave)
    if(wave<3)assert.equal(g.wave,wave+1)
  }
  assert.equal(g.phase,'route')
  g.route(routeElite)
  for(let wave=4;wave<=6;wave++){
    assert.equal(g.wave,wave)
    clearWave(g,wave)
    if(wave<6)assert.equal(g.wave,wave+1)
  }
  assert.equal(g.wave,7)
}

test('content and choices have complete, functional tiers',()=>{
  assert.equal(CARDS.length,32)
  assert.equal(new Set(CARDS.map(c=>c.id)).size,32)
  for(let ship=0;ship<SHIPS.length;ship++)
    assert.equal(CARDS.filter(c=>c.ship===ship).length,2)
  assert.ok(CARDS.filter(c=>c.ship!==undefined).every(c=>c.weights===undefined))
  assert.ok(THEMES.length>=8)
  assert.ok(THEMES.every(t=>t.cards.length>0&&t.cards.every(c=>c.entries.length>0&&/^[sgdanhebwjc]+$/.test(c.row))))
  assert.ok(MODIFIERS.length>=4)
  assert.equal(new Set(MODIFIERS.map(m=>m.id)).size,MODIFIERS.length)
  assert.ok(MODIFIERS.every(m=>m.name.length>0&&m.desc.length>0&&m.weight>0))
  assert.equal(SECTORS.length,3)
  assert.equal(SHIPS.length,4)
  assert.equal(SUPPLIES.length,3)
  assert.ok(Object.values(ENEMY_STATS).every(e=>e.hp>0&&e.score>0))
})

test('waves include depth formations that give piercing rounds a firing lane',()=>{
  const g=new Game(2,77)
  const actors=g.enemies as (typeof g.enemies[number] & {home:number;row:number})[]
  assert.ok(g.enemies.length>=2)
  const lanes=new Map<number,Set<number>>()
  for(const e of actors){
    const rows=lanes.get(e.home)??new Set<number>()
    rows.add(e.row);lanes.set(e.home,rows)
  }
  assert.ok([...lanes.values()].some(rows=>rows.size>=2))
  const pierce=(count:number)=>{
    const h=new Game(2,202)
    h.enemies=[];h.shots=[];h.warnings=[]
    for(let r=0;r<3;r++)h.enemies.push({id:r+1,kind:'scout',x:700,y:260+r*112,w:80,h:62,hp:10000,maxHp:10000,flash:0})
    h.shots.push({x:700,y:700,vx:0,vy:-1200,r:8,kind:'pierce',hostile:false,power:100,charge:0,pierce:count,drone:false} as any)
    for(let i=0;i<80;i++)h['updateShots'](1/60)
    return h.enemies.filter(e=>e.hp<e.maxHp).length
  }
  assert.equal(pierce(2),3)
  assert.equal(pierce(0),1)
})

test('same seed and inputs stay bit-for-bit deterministic',()=>{
  const a=new Game(2,123456),b=new Game(2,123456)
  for(let i=0;i<600;i++){
    const controls={axis:(i%180<90?1:-1),fire:i%3!==0,beam:i%230===0}
    a.step(1/60,controls);b.step(1/60,controls)
    assert.deepEqual(a.enemies,b.enemies)
    assert.deepEqual(a.shots,b.shots)
    assert.deepEqual(a.events,b.events)
    drain(a);drain(b)
  }
  assert.equal(a.time,b.time)
})

test('enemy hitboxes and the dynamic enemy safety cap hold in endless play',()=>{
  const g=new Game(0,4)
  safe(g)
  for(let sector=0;sector<3;sector++){
    reachBoss(g,false)
    killBoss(g)
    drain(g)
  }
  if(g.phase==='victory')g.endless()
  finishTravel(g)
  assert.equal(g.phase,'battle')
  assert.equal(g.sector,0)
  assert.equal(g.cycle,1)
  assert.equal(g.wave,1)
  let peak=0
  for(let i=0;i<5400;i++){
    g.step(1/60,{axis:0,fire:false,beam:false})
    peak=Math.max(peak,g.enemies.length)
    assert.ok(g.enemies.length<=(g['encounters'] as any)['enemyCap']())
  }
  assert.ok(peak>0)
  assert.ok((g['encounters'] as any)['enemyCap']()>45)
})

test('normal and elite routes reach each boss and reward claiming advances the run',()=>{
  for(const elite of [false,true]){
    const g=new Game(0,9)
    safe(g)
    for(let sector=0;sector<3;sector++){
      reachBoss(g,elite)
      const oldBosses=g.bosses
      killBoss(g)
      if(sector===2)assert.equal(g.phase,'victory')
      else assert.equal(g.bosses,oldBosses+1)
      drain(g)
    }
    assert.equal(g.bosses,3)
    assert.equal(g.phase,'victory')
    g.endless()
    finishTravel(g)
    assert.equal(g.phase,'battle')
    assert.equal(g.sector,0)
    assert.equal(g.cycle,1)
  }
})

test('beam and all upgrade effects activate and cap at level three',()=>{
  const g=new Game(3,19)
  const enemy=g.enemies[0]
  enemy.y=500
  for(const id of CARDS.map(c=>c.id)){
    g.phase='upgrade'
    g.choices=[CARDS.find(c=>c.id===id)!]
    g.choose(0)
    assert.equal(g.levels[id],1)
    assert.ok(g.drones.length>=Number(id==='swarm'||id==='cannon'||id==='rapid'||id==='rocket'||id==='relay'||id==='intercept'))
  }
  assert.equal(g.drones.length,6)
  assert.deepEqual(new Set(g.drones.map(d=>d.kind)),new Set(['pulse','rail','seeker','aegis']))
  for(const id of CARDS.map(c=>c.id)){
    g.phase='upgrade';g.choices=[CARDS.find(c=>c.id===id)!];g.choose(0)
    g.phase='upgrade';g.choices=[CARDS.find(c=>c.id===id)!];g.choose(0)
    assert.equal(g.levels[id],3)
  }
  const p=g.player
  p.energy=100
  g.phase='battle'
  g.step(1/60,{axis:0,fire:true,beam:true})
  assert.ok(p.beam>2)
  assert.equal(p.energy,0)
})

test('no dead ship is healed into a softlocked battle',()=>{
  const g=new Game(0,5),p=g.player
  p.hp=1;p.invuln=0
  g.shots.push({x:p.x,y:p.y-8,vx:0,vy:480,r:8,kind:'bolt',hostile:true})
  g.step(1/60,{axis:0,fire:false,beam:false})
  assert.equal(g.phase,'dead')
  tick(g,30)
  assert.equal(g.phase,'dead')
  assert.equal(p.hp,0)
})

test('full armor makes a normal route resupply a shield or score',()=>{
  const g=new Game(0,71),p=g.player
  g.phase='route'
  p.hp=p.maxHp
  g.route(false)
  assert.equal(p.shield,1)
  assert.equal(g.wave,4)
  g.phase='route'
  p.shield=5
  const before=g.score
  g.route(false)
  assert.equal(g.score,before+2000)
})

test('portrait simulation keeps formations, boss telegraphs and beam inside 900-wide playfield',()=>{
  const g=new Game(0,137,900,1600)
  assert.equal(g.width,900)
  assert.equal(g.height,1600)
  assert.equal(g.portrait,true)
  assert.equal(g.player.x,450)
  assert.equal(g.player.y,1510)
  tick(g,8)
  for(const e of g.enemies) {
    assert.ok(e.x-e.w/2>=0)
    assert.ok(e.x+e.w/2<=g.width)
  }
  safe(g)
  reachBoss(g)
  assert.equal(g.wave,7)
  const boss=g.enemies.find(e=>e.kind==='boss')!
  assert.ok(boss)
  for(let i=0;i<240;i++)g.step(1/60,{axis:0,fire:false,beam:false})
  assert.ok(boss.x-boss.w/2>=0 && boss.x+boss.w/2<=g.width)
  for(const e of g.enemies)assert.ok(e.x-e.w/2>=0 && e.x+e.w/2<=g.width)
  for(const warning of g.warnings)assert.equal(warning.y2,g.height)
  const beamGame=new Game(0,138,900,1600)
  beamGame.player.energy=100
  beamGame.step(1/60,{axis:0,fire:false,beam:true})
  assert.ok(beamGame.player.beam>0)
  assert.ok(beamGame.events.some(e=>e.kind==='beam'))
  const inside=beamGame.player.x+beamGame.width*.2
  const outside=beamGame.player.x+beamGame.width*.4
  beamGame.shots.push(
    {x:inside,y:1000,vx:0,vy:0,r:8,kind:'bolt',hostile:true},
    {x:outside,y:1000,vx:0,vy:0,r:8,kind:'bolt',hostile:true},
  )
  beamGame.step(1/60,{axis:0,fire:false,beam:false})
  assert.equal(beamGame.shots.some(s=>s.x===inside),false)
  assert.equal(beamGame.shots.some(s=>s.x===outside),true)
})

test('pointer target input steers toward the dimension-scaled player clamp',()=>{
  const g=new Game(0,139,900,1600)
  for(let i=0;i<60;i++)g.step(1/60,{axis:0,fire:false,beam:false,targetX:880})
  assert.ok(g.player.x>800)
  for(let i=0;i<180;i++)g.step(1/60,{axis:0,fire:false,beam:false,targetX:20})
  assert.ok(g.player.x>=58&&g.player.x<=70)
})
