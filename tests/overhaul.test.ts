import test from 'node:test'
import assert from 'node:assert/strict'
import { BOSS_REWARDS, CARDS } from '../src/core/data'
import { Game } from '../src/core/game'
import { WAVE_SECONDS } from '../src/core/encounters'
import { MAX_SKILL, SKILLS, upgradeCost, weaponStats, type GlobalSkills } from '../src/core/progression'

const skills=(extra:Partial<GlobalSkills>={}):GlobalSkills=>({arsenal:0,plating:0,magnet:0,...extra})
const blank=(ship:number,seed:number,extra:Partial<GlobalSkills>={})=>{
  const g=new Game(ship,seed,1600,900,skills(extra))
  g.enemies=[];g.shots=[];g.warnings=[];g.pickups=[];g.events=[]
  g['encounters']['plan']=[];g['encounters']['planIndex']=0
  return g
}
const actor=(kind:string,overrides:Record<string,unknown>={})=>({
  id:99,kind,x:800,y:300,w:94,h:72,hp:1000000,maxHp:1000000,flash:0,
  age:0,home:800,row:220,dir:1,next:999,pattern:0,entry:'top',side:0,...overrides,
})
const fire=(g:Game,seconds:number)=>{
  for(let i=0;i<Math.ceil(seconds*60);i++)g.step(1/60,{axis:0,beam:false})
}

test('waves are short, fast-cleared waves advance immediately, and enemy scaling rises within a sector',()=>{
  assert.ok(WAVE_SECONDS<=18)
  const g=blank(0,701)
  g.player.invuln=1000
  g['encounters']['planIndex']=g['encounters']['plan'].length
  g.step(1/60,{axis:0,beam:false})
  assert.equal(g.wave,2)

  const scale=(wave:number)=>{
    const h=new Game(0,702)
    h.player.invuln=1000
    h.enemies=[];h.shots=[]
    h.wave=wave
    const enc=h['encounters'] as any
    enc['add']('scout',800,200,1,'top')
    enc['bolt'](800,200,0,300,'bolt')
    return {hp:h.enemies[0].maxHp,speed:Math.abs(h.shots[0].vy)}
  }
  const early=scale(1),late=scale(6)
  assert.ok(late.hp>early.hp*1.25)
  assert.ok(late.speed>early.speed*1.1)
})

test('enemies start firing quickly and keep attacking while assembled below the old 535px cutoff',()=>{
  const fresh=new Game(0,711)
  for(const enemy of fresh.enemies)assert.ok((enemy as any).next-(enemy as any).age<1.65)

  const g=blank(0,712)
  g.player.invuln=1000
  g.player.x=800;g.player.y=800
  g.enemies.push(actor('gunner',{x:820,y:610,home:820,row:570,age:8,next:0}) as any)
  g.step(1/60,{axis:0,beam:false})
  assert.ok(g.shots.some(s=>s.hostile),'assembled gunner at y=610 must still fire')

  const moving=blank(0,713)
  moving.player.invuln=1000
  moving.player.x=1250;moving.player.y=810
  moving.enemies.push(actor('gunner',{id:17,hp:999999,maxHp:999999,age:0,home:520,row:190,next:999}) as any)
  fire(moving,4.2)
  const enemy=moving.enemies.find(e=>e.id===17)!
  assert.ok(enemy && enemy.y<650,'test hull must still be active')
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
  for(let i=0;i<120;i++){
    moving.step(1/60,{axis:0,beam:false})
    minX=Math.min(minX,enemy.x);maxX=Math.max(maxX,enemy.x)
    minY=Math.min(minY,enemy.y);maxY=Math.max(maxY,enemy.y)
  }
  assert.ok(maxX-minX>25,'assembled hull must strafe across lanes')
  assert.ok(maxY-minY>8,'assembled hull must change altitude')
})

test('bosses attack rapidly with rotating patterns and multiple projectile types',()=>{
  const g=blank(0,721)
  g.player.invuln=1000
  g.wave=7
  ;(g['encounters'] as any).start()
  const boss=g.enemies.find(e=>e.kind==='boss') as any
  assert.ok(boss)
  const kinds=new Set<string>()
  let sawWarning=false,enemyFire=0
  for(let i=0;i<9*60;i++){
    g.step(1/60,{axis:0,beam:false})
    if(g.warnings.length)sawWarning=true
    enemyFire+=g.events.filter(e=>e.kind==='enemyFire').length
    g.events=[]
    for(const s of g.shots)if(s.hostile)kinds.add(s.kind)
  }
  assert.ok(boss.pattern>=8,`expected at least 8 beats in 9s, got ${boss.pattern}`)
  assert.ok(enemyFire>=5)
  assert.ok(sawWarning)
  assert.ok(kinds.size>=2,'boss should mix bolts, plasma and orbs')
})

test('ships fire laser, rail and orb weapons, and optics adds damage and pierce',()=>{
  const primary=(ship:number)=>{
    const g=blank(ship,731+ship)
    g.step(1/60,{axis:0,beam:false})
    return g.shots.filter(s=>!s.hostile)
  }
  assert.ok(primary(0).some(s=>s.kind==='laser'))
  assert.ok(primary(1).some(s=>s.kind==='bullet'))
  assert.ok(primary(2).some(s=>s.kind==='rail'))
  assert.ok(primary(3).some(s=>s.kind==='orb'))

  const base=blank(0,740),optic=blank(0,740,{optics:2})
  base.step(1/60,{axis:0,beam:false});optic.step(1/60,{axis:0,beam:false})
  const baseLaser=base.shots.find(s=>s.kind==='laser') as any
  const opticLaser=optic.shots.find(s=>s.kind==='laser') as any
  assert.equal(opticLaser.pierce,baseLaser.pierce+1)

  const damage=(g:Game)=>{
    const target=actor('guard',{x:700,y:400}) as any
    g.enemies=[target]
    ;(g as any)['collideRound']({x:700,y:400,vx:0,vy:0,r:6,kind:'laser',hostile:false,
      power:100,charge:0,pierce:1,drone:false})
    return 1000000-target.hp
  }
  assert.ok(damage(blank(0,741,{optics:2}))>damage(blank(0,741)))
})

test('salvo research and auxiliary hardpoints add free laser fire instead of passive bullet damage',()=>{
  const base=blank(0,750),salvo=blank(0,750,{salvo:1})
  for(const g of [base,salvo])for(let i=0;i<5;i++)(g as any)['weapons'](.1,{axis:0,beam:false})
  assert.equal(base.shots.length,5)
  assert.equal(salvo.shots.length,6)
  assert.equal(salvo.shots.filter(s=>s.kind==='laser').length,6)
  const aux=blank(1,751,{arsenal:2})
  aux.step(1/60,{axis:0,beam:false})
  const auxiliary=aux.shots.filter((s:any)=>s.kind==='laser')
  assert.ok(auxiliary.length>=2,'arsenal II should turn Gemini wing hardpoints into lasers')
  assert.ok(aux.shots.some(s=>s.kind==='bullet'),'Gemini main guns stay kinetic')
})

test('four wingman types have different weapons and card picks deploy matching hulls',()=>{
  const deploy=(kind:'pulse'|'rail'|'seeker'|'aegis',enemy=true)=>{
    const g=blank(0,760)
    if(enemy)g.enemies.push(actor('guard',{x:800,y:470}) as any)
    ;(g as any)['deployWing'](kind)
    return g
  }
  const pulse=deploy('pulse')
  pulse['updateDrones'](.016)
  assert.ok(pulse.shots.some(s=>s.kind==='laser' && (s as any).drone))
  const rail=deploy('rail')
  rail['updateDrones'](.016)
  const railShot=rail.shots.find(s=>s.kind==='rail') as any
  assert.ok(railShot && railShot.pierce>=2)
  const seeker=deploy('seeker')
  seeker.levels['rocket']=3
  seeker['updateDrones'](.016)
  assert.equal(seeker.shots.filter(s=>s.kind==='rocket' && (s as any).tracking).length,2)
  const aegis=deploy('aegis',false)
  aegis.shots=[{x:aegis.player.x+60,y:aegis.player.y-40,vx:0,vy:0,r:8,kind:'bolt',hostile:true}]
  aegis['updateDrones'](.016)
  assert.equal(aegis.shots.length,0)
  assert.ok(aegis.events.some(e=>e.kind==='arc'))

  const mapping:{[id:string]:string}={swarm:'pulse',rapid:'pulse',relay:'pulse',cannon:'rail',rocket:'seeker',intercept:'aegis'}
  for(const [conditional,kind] of Object.entries(mapping)){
    const g=blank(0,761)
    g.phase='upgrade'
    g.choices=[CARDS.find(c=>c.id===conditional)!]
    g.choose(0)
    assert.equal(g.drones.at(-1)?.kind,kind)
  }
  const cap=blank(0,762)
  for(let i=0;i<10;i++)(cap as any)['deployWing']('pulse')
  assert.equal(cap.drones.length,6)
})

test('research has eight distinct projects with bounded linear scaling and mechanical payoffs',()=>{
  assert.equal(SKILLS.length,8)
  assert.equal(new Set(SKILLS.map(s=>s.id)).size,8)
  assert.deepEqual(new Set(SKILLS.map(s=>s.id)),new Set(['arsenal','optics','salvo','plating','reserve','magnet','wing','analysis']))
  assert.ok(upgradeCost(0,'wing')>upgradeCost(0,'arsenal'))
  assert.ok(SKILLS.every(s=>s.desc.length>10))
  const top=weaponStats(0,MAX_SKILL)
  assert.ok(Math.abs(top.power-15*1.25)<1e-9,'five weapon levels should give +25% damage, not +60%')
  assert.ok(Math.abs(top.interval-.1/1.1)<1e-9)
  const prepared=new Game(0,763,1600,900,skills({reserve:5,wing:5}))
  assert.equal(prepared.player.shield,3)
  assert.equal(prepared.drones.length,3)
  assert.ok(prepared.drones.every(d=>d.kind==='pulse'))
  const mechanics=BOSS_REWARDS.filter(c=>c.mechanic)
  assert.ok(mechanics.length>=4)
  assert.ok(mechanics.every(c=>c.desc.includes('可叠加')||c.id==='boss-prism'))
})
