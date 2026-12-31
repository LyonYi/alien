import { MAX_SKILL } from './core/progression'
export const KEY = "orbital-defense:v1"
export type Profile = {
  best:number; kills:number; runs:number; bosses:number; bestCombo:number; unlocked:number; ship:number
  music:number; fx:number; mute:boolean; shake:boolean; flash:boolean; quality:number
  credits:number; arsenal:number; optics:number; salvo:number; plating:number; reserve:number
  magnet:number; wing:number; analysis:number
}
export const defaults:Profile = {best:0,kills:0,runs:0,bosses:0,bestCombo:0,unlocked:1,ship:0,
  music:35,fx:65,mute:false,shake:true,flash:true,quality:3,credits:0,
  arsenal:0,optics:0,salvo:0,plating:0,reserve:0,magnet:0,wing:0,analysis:0}
const SKILL_KEYS = ['arsenal','optics','salvo','plating','reserve','magnet','wing','analysis'] as const

export function decode(text:string|null):Profile {
  const profile={...defaults}
  try {
    const data=JSON.parse(text||'{}')
    for (const [k,base] of Object.entries(defaults)) {
      const v=data[k]
      if(typeof base==='boolean' ? typeof v==='boolean' : Number.isSafeInteger(v)&&v>=0)
        Object.assign(profile,{[k]:v})
    }
    profile.unlocked=Math.max(1, Math.min(4, profile.unlocked))
    if(profile.ship>=profile.unlocked) profile.ship=0
    profile.quality=Math.min(3,profile.quality)
    profile.music=Math.min(100,profile.music)
    profile.fx=Math.min(100,profile.fx)
    for(const skill of SKILL_KEYS)profile[skill]=Math.min(MAX_SKILL,profile[skill])
  } catch { /* Recover from incomplete or malformed local saves. */ }
  return profile
}

export function loadProfile() {
  try { return decode(localStorage.getItem(KEY)) } catch { return {...defaults} }
}
export function saveProfile(p:Profile) {
  try { localStorage.setItem(KEY,JSON.stringify(p)); return true } catch { return false }
}

export function serialize(profile:Profile) {
  return JSON.stringify({game:'orbital-defense',version:4,profile},null,2)
}
export function importProfile(text:string):Profile {
  if(text.length>24000)throw Error('文件超过 24 KB')
  const obj=JSON.parse(text.replace(/^\uFEFF/,''))
  if(obj?.game!=='orbital-defense'||![1,2,3,4].includes(obj.version)||!obj.profile) throw Error('格式或版本不兼容')
  const p=decode(JSON.stringify(obj.profile))
  for(const key of Object.keys(defaults) as (keyof Profile)[]) {
    const legacyV1=obj.version===1&&['credits','arsenal','plating','magnet'].includes(key)
    const legacyAnalysis=obj.version<=2&&key==='analysis'
    const legacyV4=obj.version<=3&&['optics','salvo','reserve','wing'].includes(key)
    if((legacyV1||legacyAnalysis||legacyV4)&&obj.profile[key]===undefined)continue
    if(p[key]!==obj.profile[key]) throw Error('存档数据不完整')
  }
  return p
}

export function download(p:Profile) {
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([serialize(p)],{type:'application/json'}))
  a.download='星环防线-'+new Date().toISOString().slice(0,10)+'.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
