export type Phase = 'battle' | 'travel' | 'upgrade' | 'route' | 'reward' | 'victory' | 'dead'
export type Kind = 'scout' | 'gunner' | 'diver' | 'guard' | 'sniper' | 'stealth' | 'elite' | 'boss'
export type UltKind = 'storm' | 'barrage' | 'rail' | 'beam'
export type SpawnEntry = 'top' | 'left' | 'right' | 'pincer' | 'topleft' | 'topright'
export interface SpawnCard { id:string; row:string; entries:SpawnEntry[]; weight:number; minWave?:number; minSector?:number }
export interface WaveTheme { id:string; name:string; desc:string; weight:number; minWave?:number; minSector?:number; maxCards?:number; cards:SpawnCard[] }
export interface WaveModifier { id:string; name:string; desc:string; weight:number; minSector?:number; minWave?:number }
export interface Enemy {
  id:number; kind:Kind; x:number; y:number; w:number; h:number; hp:number; maxHp:number
  flash:number; // seconds left
  sector?:number
  mark?:number; markTime?:number // Thunder's armour-break stacks and seconds left
}
export interface Shot {
  x:number; y:number; vx:number; vy:number; r:number
  kind:'bullet'|'pierce'|'rocket'|'orb'|'plasma'|'bolt'
  hostile:boolean
}
export interface Warning {
  x:number; y:number; x2:number; y2:number; width:number; active:boolean
}
export interface Effect {
  kind:'hit'|'kill'|'hurt'|'fire'|'beam'|'boss'|'wave'|'arc'|'heal'|'ready'|'enemyFire'|'shield'|'bossKill'|'resource'|'phase'
  x:number; y:number; x2?:number; y2?:number; damage?:number; crit?:boolean
}
export interface Choice {
  id:string; name:string; desc:string; category:0|1|2|3 // 弹幕、终极、僚机、生存
  ship?:number // only offered to this hangar slot
  weights?:number[] // draft weight per ship, default 1
}
export interface Controls { axis:number; axisY?:number; fire?:boolean; beam:boolean; targetX?:number; targetY?:number }
export interface Pickup { id:number;x:number;y:number;value:number;age:number;attracted:boolean }
export interface GameState {
  width:number; height:number; portrait:boolean
  phase:Phase; shipId:number; seed:number
  sector:number; // 0..2
  wave:number; // 1..6, 7 boss
  waveTheme:string; waveThemeDesc:string
  waveModifier:string // modifier id, empty when none
  xp:number; xpNeed:number; upgrades:number
  cycle:number; // 0 first run, increments every 3 sectors
  elite:boolean; time:number; kills:number; score:number; damage:number; combo:number; bestCombo:number
  bosses:number; // cumulative boss kills
  player:{x:number;y:number;vx:number;vy:number;hp:number;maxHp:number;shield:number;invuln:number;energy:number;beam:number}
  pickups:Pickup[]; earned:number
  sceneFrom:number; sceneBlend:number
  enemies:Enemy[]; shots:Shot[]; warnings:Warning[]; drones:{x:number;y:number}[]
  levels:Record<string,number>; choices:Choice[]; events:Effect[]
  step(dt:number, controls:Controls):void
  choose(index:number):void
  route(elite:boolean):void
  endless():void
}
