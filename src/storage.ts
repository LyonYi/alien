import { loadProfile, saveProfile, importProfile, serialize, type Profile } from './profile'
import { MAX_SKILL, upgradeCost, type Skill } from './core/progression'
const MAX=24000
export class Storage {
 profile:Profile
 constructor(){this.profile=loadProfile()}
 save(){return saveProfile(this.profile)}
 upgrade(skill:Skill){
  const p=this.profile,level=p[skill],cost=upgradeCost(level,skill)
  if(level>=MAX_SKILL)return '该项目已满级'
  if(p.credits<cost)return '资源不足，击毁敌机并拾取晶体可获得资源'
  p.credits-=cost;p[skill]++
  this.save()
  return null
 }
 export(){return serialize(this.profile)}
 import(text:string){if(text.length>MAX)throw Error('文件超过 24 KB')
  const next=importProfile(text)
  const previous={...this.profile}
  Object.assign(this.profile,next)
  if(!this.save()){
   Object.assign(this.profile,previous)
   throw Error('浏览器拒绝写入存档')
  }
  return this.profile
 }
 record(score:number,kills:number,combo:number,bosses:number,sector:number,shipId:number){
  const p=this.profile
  p.runs++
  p.best=Math.max(p.best,score)
  p.kills+=kills
  p.bosses+=bosses
  p.bestCombo=Math.max(p.bestCombo,combo)
  p.unlocked=Math.max(p.unlocked,Math.min(4,bosses+1))
  if(sector===2&&bosses>=3)p.unlocked=4
  p.ship=shipId<p.unlocked?shipId:0
  this.save()
 }
}

