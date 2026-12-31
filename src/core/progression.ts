import { SHIPS } from './data'
import type { ShotKind } from '../types'

export type Skill = 'arsenal' | 'optics' | 'salvo' | 'plating' | 'reserve' | 'magnet' | 'wing' | 'analysis'
export interface GlobalSkills {
  arsenal:number; plating:number; magnet:number
  analysis?:number; optics?:number; salvo?:number; reserve?:number; wing?:number
}
export const SKILLS:{id:Skill;name:string;desc:string}[]=[
  {id:'arsenal',name:'武器架构',desc:'主炮伤害每级 +5%、射速 +2%；II、IV 级解锁翼载激光炮口与战机专属进化。'},
  {id:'optics',name:'光棱科技',desc:'激光、光球、等离子、磁轨与碎片伤害每级 +12%；每 II 级能量弹额外穿透 1 个目标。'},
  {id:'salvo',name:'齐射超控',desc:'每隔 5/4/3/2/2 次齐射，追加一道贯穿战场的聚焦激光。'},
  {id:'plating',name:'装甲工程',desc:'所有战机的初始装甲及装甲上限每级 +1。'},
  {id:'reserve',name:'护盾矩阵',desc:'I / III / V 级使初始护盾 +1；I 级起每进入新战区自动补足研发护盾。'},
  {id:'magnet',name:'回收力场',desc:'资源自动吸取半径每级 +45，吸取速度每级 +15%。'},
  {id:'wing',name:'僚机协议',desc:'每级僚机伤害 +8%；I/III/V 级各提供 1 架初始脉冲僚机。'},
  {id:'analysis',name:'战术分析',desc:'击杀敌机获得的升级进度每级 +8%。'},
]
export const MAX_SKILL=5
const SKILL_COST:Record<Skill,number>={
  arsenal:180, optics:170, salvo:200, plating:140, reserve:160, magnet:100, wing:220, analysis:160,
}
export function upgradeCost(level:number,skill:Skill='arsenal'){
  return Math.round(SKILL_COST[skill]*1.75**level)
}
export function weaponStats(shipId:number,level:number){
  const ship=SHIPS[shipId]??SHIPS[0]
  const tier=Math.max(0,Math.min(MAX_SKILL,Math.floor(level)))
  return {...ship,power:ship.power*(1+.05*tier),interval:ship.interval/(1+.02*tier),
    auxiliaries:Math.floor(tier/2)*2,tier}
}
const ENERGY_SHOTS:ReadonlySet<ShotKind>=new Set(['laser','orb','plasma','rail','shard'])
export function isEnergyShot(kind:ShotKind){
  return ENERGY_SHOTS.has(kind)
}
export function weaponPattern(shipId:number,level:number,volley=0){
  const stats=weaponStats(shipId,level)
  const rounds:{x:number;y:number;vx:number;power:number;charge:number;auxiliary:boolean}[]=[]
  // Hardpoints are model-local hundredths of a wingspan; the battle model is
  // scaled 102 world units, so local values map to game pixels at ×102.
  const hardpoint=(point:{x:number;y:number})=>({x:point.x*102,y:point.y*102})
  if(stats.barrels<=1){
    const muzzle=stats.muzzles[volley%stats.muzzles.length]
    rounds.push({...hardpoint(muzzle),vx:0,power:stats.power,charge:stats.charge,auxiliary:false})
  }else for(let i=0;i<stats.barrels;i++){
    const muzzle=stats.muzzles[i%stats.muzzles.length]
    rounds.push({...hardpoint(muzzle),vx:0,power:stats.power,charge:stats.charge,auxiliary:false})
  }
  for(let i=0;i<stats.auxiliaries/2;i++)for(const sign of [-1,1]){
    const muzzle=stats.aux[i*2+(sign>0?1:0)]
    rounds.push({...hardpoint(muzzle),vx:sign*(40+i*36),power:stats.power*.32,
      charge:stats.charge*.25,auxiliary:true})
  }
  return rounds
}
