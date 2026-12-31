import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'
import { SECTORS } from '../src/core/data'

const bossGame=(sector:number,seed:number)=>{
  const g=new Game(0,seed)
  g.player.invuln=1e6
  g.sector=sector
  g.wave=7
  g.enemies=[];g.shots=[];g.warnings=[];g.pickups=[];g.events=[]
  ;(g['encounters'] as any).start()
  return g
}

test('all three bosses declare multi-bar phases and only some carry force fields',()=>{
  assert.deepEqual(SECTORS.map(s=>s.bars),[3,2,3])
  assert.deepEqual(SECTORS.map(s=>s.shieldMode),['none','barrier','phase'])
  for(let sector=0;sector<3;sector++){
    const g=bossGame(sector,810+sector)
    const boss=g.enemies.find(e=>e.kind==='boss') as any
    assert.equal(boss.bars,SECTORS[sector].bars)
    assert.equal(boss.bar,1)
    assert.equal(boss.shieldMode,SECTORS[sector].shieldMode)
    if(SECTORS[sector].shieldMode==='none')assert.equal(boss.maxShield,0)
    else assert.ok(boss.shield>0&&boss.maxShield===boss.shield&&boss.shieldActive)
  }
})

test('barrier force fields absorb damage, break into a vulnerable stagger, then recharge',()=>{
  const g=bossGame(1,820)
  const boss=g.enemies.find(e=>e.kind==='boss') as any
  const hp=boss.hp,shield=boss.shield
  g['hit'](boss,shield)
  assert.equal(boss.hp,hp)
  assert.equal(boss.shield,0)
  assert.equal(boss.shieldActive,false)
  assert.ok(boss.shieldBreak>0)
  assert.ok(g.events.some(e=>e.kind==='shieldBreak'&&e.damage===1))

  g.events=[]
  g['hit'](boss,100)
  assert.equal(hp-boss.hp,125,'broken force field should amplify damage by 25%')
  const enc=g['encounters'] as any
  enc['updateBossShield'](boss,4)
  assert.equal(boss.shieldActive,true)
  assert.equal(boss.shield,boss.maxShield)
  assert.equal(boss.shieldBreak,0)
  assert.ok(g.events.some(e=>e.kind==='shieldRestore'))
})

test('phase force fields cycle on a timer and every new health bar resets the field',()=>{
  const g=bossGame(2,830)
  const boss=g.enemies.find(e=>e.kind==='boss') as any
  const enc=g['encounters'] as any
  assert.equal(boss.shieldMode,'phase')
  enc['updateBossShield'](boss,5.7)
  assert.equal(boss.shieldActive,false)
  assert.equal(boss.shield,0)
  assert.equal(boss.shieldTimer,4.2)
  assert.ok(g.events.some(e=>e.kind==='shieldBreak'&&e.damage===0))
  enc['updateBossShield'](boss,4.3)
  assert.equal(boss.shieldActive,true)
  assert.equal(boss.shield,boss.maxShield)

  g['hit'](boss,boss.shield)
  assert.equal(boss.shieldBreak,3.2)
  boss.hp=1
  g.events=[]
  g['hit'](boss,1e9)
  assert.equal(boss.bar,2)
  assert.equal(boss.hp,boss.maxHp)
  assert.equal(boss.shieldActive,true)
  assert.equal(boss.shield,boss.maxShield)
  assert.equal(boss.shieldBreak,0)
  assert.ok(g.events.some(e=>e.kind==='phase'&&e.damage===2))
})

test('homing missiles steer toward the player and grav mines burst into a ring',()=>{
  const g=bossGame(0,840)
  const p=g.player
  g.shots=[{x:p.x-260,y:p.y-420,vx:0,vy:-240,r:9,kind:'missile',hostile:true}]
  g['updateShots'](1/60)
  const missile=g.shots.find(s=>s.kind==='missile') as any
  assert.ok(missile.vx>0,'missile should bank toward the player')

  g.shots=[{x:800,y:360,vx:0,vy:0,r:14,kind:'mine',hostile:true,fuse:.01}]
  g['updateShots'](.02)
  assert.equal(g.shots.some(s=>s.kind==='mine'),false)
  assert.ok(g.shots.filter(s=>s.hostile&&s.kind==='orb').length>=8)
})

test('rage-phase bosses rotate missile salvos and grav-mine fields into their arsenal',()=>{
  const g=bossGame(0,850)
  const boss=g.enemies.find(e=>e.kind==='boss') as any
  ;(g as any)['weapons']=()=>{}
  boss.hp=1
  g['hit'](boss,1e9)
  assert.equal(boss.bar,2)
  const kinds=new Set<string>()
  for(let i=0;i<16*60;i++){
    g.step(1/60,{axis:0,beam:false})
    for(const s of g.shots)if(s.hostile)kinds.add(s.kind)
  }
  assert.ok(kinds.has('missile'),'boss should fire homing missile salvos')
  assert.ok(kinds.has('mine'),'boss should deploy grav mines')
  assert.ok(kinds.has('orb')&&kinds.has('plasma'))
  assert.ok(!g.events.some(e=>e.kind==='bossKill'))
})

test('the final health bar becomes berserk with bonus health, armor and a dedicated announcement',()=>{
  const g=bossGame(0,860)
  const boss=g.enemies.find(e=>e.kind==='boss') as any
  const base=boss.maxHp
  boss.hp=1
  g['hit'](boss,1e9)
  assert.equal(boss.bar,2)
  assert.equal(boss.maxHp,base)
  assert.equal(boss.armor,0)
  boss.hp=1
  g.events=[]
  g['hit'](boss,1e9)
  assert.equal(boss.bar,3)
  assert.equal(boss.maxHp,Math.round(base*1.35))
  assert.equal(boss.hp,boss.maxHp)
  assert.equal(boss.armor,.25)
  assert.ok(g.events.some(e=>e.kind==='phase'&&e.damage===3))
  assert.ok(g.events.some(e=>e.kind==='berserk'&&e.damage===3))
  const hp=boss.hp
  g['hit'](boss,100)
  assert.equal(hp-boss.hp,75,'25% berserk armor should reduce incoming damage')

  const twoBar=bossGame(1,861)
  const crimson=twoBar.enemies.find(e=>e.kind==='boss') as any
  const crimsonBase=crimson.maxHp
  crimson.shield=0;crimson.shieldActive=false;crimson.shieldBreak=0
  crimson.hp=1
  twoBar['hit'](crimson,1e9)
  assert.equal(crimson.bar,2)
  assert.equal(crimson.maxHp,Math.round(crimsonBase*1.35))
  assert.equal(crimson.armor,.25)
  assert.ok(twoBar.events.some(e=>e.kind==='berserk'))
})

test('each boss health bar uses a different attack script and attacks faster than the previous stage',()=>{
  const run=(phase:number)=>{
    const g=bossGame(0,870+phase)
    const boss=g.enemies.find(e=>e.kind==='boss') as any
    const enc=g['encounters'] as any
    ;(g as any)['weapons']=()=>{}
    boss.bar=phase
    boss.phaseSeen=phase
    boss.bossPhase=phase
    boss.pattern=0
    boss.next=0
    boss.age=5
    boss.hp=1e9
    boss.maxHp=1e9
    const calls:Record<string,number>={fan:0,sweep:0,warn:0,curtain:0,missileVolley:0,mineField:0}
    for(const name of Object.keys(calls)){
      const original=enc[name].bind(enc)
      enc[name]=(...args:unknown[])=>{calls[name]++;return original(...args)}
    }
    for(let i=0;i<9*60;i++)g.step(1/60,{axis:0,beam:false})
    return {attacks:boss.pattern,calls}
  }
  const first=run(1),second=run(2),third=run(3)
  assert.ok(second.attacks>first.attacks,`phase 2 ${second.attacks} > phase 1 ${first.attacks}`)
  assert.ok(third.attacks>second.attacks,`berserk ${third.attacks} > phase 2 ${second.attacks}`)
  assert.equal(first.calls.missileVolley,0)
  assert.equal(first.calls.mineField,0)
  assert.ok(second.calls.missileVolley>0&&second.calls.mineField>0)
  assert.equal(second.calls.sweep,0)
  assert.ok(third.calls.sweep>0&&third.calls.curtain>0&&third.calls.warn>0)
})
