import test from 'node:test'
import assert from 'node:assert/strict'
import { ENEMY_STATS, FORMATIONS, THEMES } from '../src/core/data'
import { Game } from '../src/core/game'

const blank=(seed:number)=>{
  const g=new Game(0,seed)
  g.player.invuln=1000
  g.player.x=800;g.player.y=800
  g.enemies=[];g.shots=[];g.warnings=[];g.pickups=[];g.events=[]
  g['encounters']['plan']=[];g['encounters']['planIndex']=0
  return g
}

const gunner=(kind:string,pattern:number,overrides:Record<string,unknown>={})=>({
  id:41,kind,sector:0,x:820,y:600,w:104,h:78,hp:1e6,maxHp:1e6,flash:0,
  age:8,home:820,row:560,dir:1,next:0,pattern,entry:'top',side:0,...overrides,
})

test('new normal and elite hulls have complete data, formations, themes and armor',()=>{
  const fresh=['bomber','weaver','juggernaut','commander'] as const
  for(const kind of fresh){
    assert.ok(ENEMY_STATS[kind].hp>0)
    assert.ok(Object.values(FORMATIONS).includes(kind))
  }
  assert.ok(ENEMY_STATS.juggernaut.hp>ENEMY_STATS.elite.hp)
  assert.ok(ENEMY_STATS.juggernaut.armor>ENEMY_STATS.elite.armor)
  assert.ok(ENEMY_STATS.commander.xp>ENEMY_STATS.elite.xp)
  const used=new Set(THEMES.flatMap(t=>t.cards.flatMap(c=>[...c.row])))
  for(const kind of fresh){
    const letter=Object.entries(FORMATIONS).find(([,value])=>value===kind)![0]
    assert.ok(used.has(letter),`${kind} must appear in at least one theme card`)
  }
  const g=blank(901)
  const heavy={...gunner('juggernaut',0),hp:1000,maxHp:1000,armor:.28}
  g.enemies=[heavy as any]
  g['hit'](heavy as any,100)
  assert.equal(heavy.hp,928,'juggernaut armor should reduce incoming damage')
})

test('bombers deploy grav mines while weavers fire rotating orb arcs',()=>{
  const bomber=blank(902)
  bomber.enemies=[gunner('bomber',0) as any]
  bomber.step(1/60,{axis:0,beam:false})
  assert.ok(bomber.shots.some(s=>s.hostile&&s.kind==='mine'))

  const weaver=blank(903)
  weaver.enemies=[gunner('weaver',0) as any]
  weaver.step(1/60,{axis:0,beam:false})
  assert.ok(weaver.shots.some(s=>s.hostile&&s.kind==='orb'))
  assert.ok(weaver.shots.filter(s=>s.hostile&&s.kind==='orb').length>=4)
})

test('commanders fire homing salvos and summon scout wings',()=>{
  const missile=blank(904)
  missile.enemies=[gunner('commander',1) as any]
  missile.step(1/60,{axis:0,beam:false})
  assert.ok(missile.shots.some(s=>s.hostile&&s.kind==='missile'))

  const summoner=blank(905)
  summoner.enemies=[gunner('commander',2) as any]
  summoner.step(1/60,{axis:0,beam:false})
  assert.equal(summoner.enemies.filter(e=>e.kind==='scout').length,2)
})

test('juggernauts combine wide plasma sweeps with mine pressure',()=>{
  const g=blank(906)
  g.enemies=[gunner('juggernaut',0) as any]
  g.step(1/60,{axis:0,beam:false})
  assert.ok(g.shots.filter(s=>s.hostile&&s.kind==='plasma').length>=6)
})
