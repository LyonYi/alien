import { SHIPS } from './data'

export type Skill = 'arsenal' | 'plating' | 'magnet' | 'analysis'
export interface GlobalSkills { arsenal:number; plating:number; magnet:number; analysis?:number }
export const SKILLS:{id:Skill;name:string;desc:string}[]=[
  {id:'arsenal',name:'主炮研发',desc:'主炮伤害每级 +12%，射速 +4%。II、IV 级解锁辅助炮口与专属进化。'},
  {id:'plating',name:'装甲工程',desc:'所有战机的初始装甲及装甲上限每级 +1。'},
  {id:'magnet',name:'回收力场',desc:'资源自动吸取半径每级 +45，吸取速度每级 +15%。'},
  {id:'analysis',name:'战术分析',desc:'击杀敌机获得的升级进度每级 +8%。'},
]
export const MAX_SKILL=5
export function upgradeCost(level:number,skill:Skill='arsenal'){
  return Math.round((skill==='arsenal'?180:skill==='plating'?140:skill==='magnet'?100:160)*1.75**level)
}
export function weaponStats(shipId:number,level:number){
  const ship=SHIPS[shipId]??SHIPS[0]
  const tier=Math.max(0,Math.min(MAX_SKILL,Math.floor(level)))
  return {...ship,power:ship.power*(1+.12*tier),interval:ship.interval/(1+.04*tier),
    auxiliaries:Math.floor(tier/2)*2,tier}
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
