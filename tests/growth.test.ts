import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/core/game'

const curve=(sector:number,wave:number,cycle:number)=>{
  const g=new Game(0,4242)
  g.player.invuln=1e9
  g.sector=sector;g.wave=wave;g.cycle=cycle
  g.enemies=[];g.shots=[];g.warnings=[];g.events=[]
  const enc=g['encounters'] as any
  enc['add']('scout',800,200,1,'top')
  enc['bolt'](800,200,0,300,'bolt')
  return {hp:g.enemies[0].maxHp,speed:Math.abs(g.shots[0].vy),
    cap:enc['enemyCap'](),tier:enc['pressureTier'](),danger:enc['difficulty']()}
}

test('enemy health, projectile speed, attack pressure and population caps accelerate with depth',()=>{
  const early=curve(0,1,0)
  const mid=curve(1,4,0)
  const late=curve(2,6,0)
  const endless=curve(2,6,1)
  assert.ok(mid.hp>early.hp*1.7)
  assert.ok(late.hp>early.hp*2.5)
  assert.ok(endless.hp>late.hp*1.65)
  assert.ok(mid.speed>early.speed*1.15)
  assert.ok(late.speed>early.speed*1.35)
  assert.ok(endless.speed>late.speed*1.05)
  assert.ok(mid.danger>early.danger*1.4)
  assert.ok(late.danger>early.danger*1.9)
  assert.ok(endless.danger>late.danger*1.15)
  assert.deepEqual([early.cap,mid.cap,late.cap,endless.cap],[44,54,64,73])
  assert.deepEqual([early.tier,mid.tier,late.tier,endless.tier],[0,3,6,9])
  assert.equal(curve(2,6,50).cap,92)
})

test('a late-game gunner fires sooner with a shorter shared and personal cooldown',()=>{
  const shot=(sector:number,wave:number,cycle:number)=>{
    const g=new Game(0,9100)
    g.player.invuln=1e9
    g.player.x=800;g.player.y=800
    g.sector=sector;g.wave=wave;g.cycle=cycle
    g.enemies=[];g.shots=[];g.warnings=[];g.events=[]
    const enc=g['encounters'] as any
    enc['plan']=[];enc['planIndex']=0;enc['cooldown']=0
    const enemy={id:31,kind:'gunner',sector, x:820,y:600,w:94,h:72,hp:1e6,maxHp:1e6,flash:0,
      age:8,home:820,row:560,dir:1,next:0,pattern:0,entry:'top',side:0}
    g.enemies.push(enemy as any)
    g.step(1/60,{axis:0,beam:false})
    return {shared:enc['cooldown'] as number,personal:enemy.next-enemy.age}
  }
  const early=shot(0,1,0),late=shot(2,6,0)
  assert.ok(late.shared<early.shared*.5)
  assert.ok(late.personal<early.personal*.85)
})

test('wave plans and live enemy peaks grow across sectors and endless cycles',()=>{
  const sample=(sector:number,wave:number,cycle:number)=>{
    let plans=0,units=0,peak=0
    const seeds=10
    for(let seed=1;seed<=seeds;seed++){
      const g=new Game(0,seed)
      g.player.invuln=1e9
      g.sector=sector;g.wave=wave;g.cycle=cycle
      g.enemies=[];g.shots=[];g.warnings=[];g.events=[]
      ;(g as any)['weapons']=()=>{}
      const enc=g['encounters'] as any
      enc.start()
      plans+=enc['plan'].length
      units+=enc['plan'].reduce((n:number,item:any)=>n+item.card.row.length,0)
      let localPeak=0
      for(let i=0;i<17.5*60;i++){
        g.step(1/60,{axis:0,beam:false})
        localPeak=Math.max(localPeak,g.enemies.length)
      }
      peak+=localPeak
    }
    return {plans:plans/seeds,units:units/seeds,peak:peak/seeds}
  }
  const early=sample(0,1,0),late=sample(2,6,0),endless=sample(2,6,1)
  assert.ok(late.plans>early.plans*1.45)
  assert.ok(late.units>early.units*1.5)
  assert.ok(late.peak>early.peak*1.6)
  assert.ok(endless.peak>late.peak*1.15)
})
