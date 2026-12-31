import './ui/game.css'
import { Game } from './core/game'
import { Renderer } from './rendering/renderer'
import { Sound } from './audio'
import { Storage } from './storage'
import * as ui from './ui/screens'
import { SHIPS, SECTORS, MODIFIERS } from './core/data'
import { SKILLS } from './core/progression'

const store=new Storage()
const renderer=new Renderer(store.profile)
const sound=new Sound(store.profile)
let game:Game|null=null
let last=performance.now(), accumulator=0, menuId=store.profile.ship
let screen:'menu'|'hangar'|'records'|'settings'|'pause'|'confirm'|'game'|'upgrade'|'route'|'reward'|'restore'|'summary'='menu'
let pendingImport:{text:string;profile:import('./profile').Profile}|null=null
let pressed=new Set<string>()
let beam=false
let preview=false,previewNext=false
let settingsReturn:'menu'|'hangar'|'pause'='menu'
let touchMove:number|null=null,touchBeam:number|null=null
let dragStart={x:0,y:0,shipX:0,shipY:0},dragPoint={x:0,y:0}
let banked=0,bankAt=0,reportedKills=0,reportedBosses=0,runCounted=false
let shownWave=-1,shownSector=-1,shownCycle=-1

document.body.classList.add('lobby')
ui.menu(store.profile,menuId)

function toast(msg:string) {
 const el=document.querySelector('#notice')!
 el.textContent=msg;el.classList.add('visible')
 window.setTimeout(()=>el.classList.remove('visible'),2600)
}
function show(name:typeof screen) {
 bankResources(true)
 if(name!=='game'&&name!=='upgrade'&&name!=='route'&&name!=='reward'){
  beam=false;touchMove=null;touchBeam=null
 }
  screen=name
  document.body.classList.toggle('allow-scroll',name==='hangar')
 if(name==='hangar'){preview=false;previewNext=false}
 else if(name==='menu'){preview=false;previewNext=false}
 document.body.classList.toggle('previewing',preview&&name==='hangar')
 if(name==='menu'){document.body.classList.add('lobby');ui.menu(store.profile,menuId)}
 else if(name==='hangar'){document.body.classList.add('lobby');ui.hangar(store.profile,menuId)}
 else if(name==='records'){ui.records(store.profile)}
 else if(name==='settings'){ui.settings(store.profile)}
 else if(name==='pause'&&game){ui.pause(game)}
 else if(name==='confirm'){ui.confirmQuit()}
 else if(name==='upgrade'&&game){document.body.classList.remove('lobby');ui.upgrades(game)}
 else if(name==='route'&&game){document.body.classList.remove('lobby');ui.route(game)}
 else if(name==='reward'&&game){document.body.classList.remove('lobby');ui.rewards(game)}
 else if(name==='game'&&game){
  if(game.phase==='upgrade'){document.body.classList.remove('lobby');ui.upgrades(game);screen='upgrade'}
  else if(game.phase==='route'){document.body.classList.remove('lobby');ui.route(game);screen='route'}
  else if(game.phase==='reward'){document.body.classList.remove('lobby');ui.rewards(game);screen='reward'}
  else {document.body.classList.remove('lobby');ui.hud(game.portrait);renderer.reset()}
 }
 else if(name==='summary'&&game){ui.summary(game,store.profile.unlocked,store.profile.best)}
 ui.syncPreview(preview,previewNext,store.profile)
}
function start() {
 if(menuId>=store.profile.unlocked){toast('击败「'+SECTORS[menuId-1].boss+'」解锁');return}
 sound.unlock();sound.ui('start')
 const seed=(Date.now()^Math.floor(Math.random()*0xffffffff))>>>0
 const portrait=innerHeight>innerWidth
 if(game)settle()
 game=new Game(menuId,seed,portrait?900:1600,portrait?900*innerHeight/innerWidth:900,store.profile)
 banked=bankAt=reportedKills=reportedBosses=0;runCounted=false;accumulator=0
 shownWave=shownSector=shownCycle=-1
 show('game')
}
function endRun() {
 if(!game)return
 settle()
 show('summary')
}
function bankResources(force=false){
 if(!game)return
 const amount=game.earned-banked
 if(amount>0){store.profile.credits+=amount;banked=game.earned}
 if(force||game.time-bankAt>=2){store.save();bankAt=game.time}
}
function settle(){
 if(!game)return
 bankResources(true)
 const p=store.profile
 if(!runCounted)p.runs++
 p.kills+=game.kills-reportedKills;p.bosses+=game.bosses-reportedBosses
 p.best=Math.max(p.best,game.score);p.bestCombo=Math.max(p.bestCombo,game.bestCombo)
 p.unlocked=Math.max(p.unlocked,Math.min(4,game.bosses+1))
 p.ship=game.shipId
 reportedKills=game.kills;reportedBosses=game.bosses;runCounted=true
 store.save()
}
function toMenu(){ settle();game=null; menuId=Math.min(menuId,store.profile.unlocked-1);show('menu') }
function updateProfileUi(){ui.updateSelection(store.profile,menuId);ui.syncPreview(preview,previewNext,store.profile)}

function action(act:string) {
 sound.unlock()
 if(act==='play'){if(screen==='summary'&&game){start();return}start();return}
 if(act==='hangar'){show('hangar');return}
 if(act==='records'){show('records');return}
 if(act==='settings'){
  if(screen==='menu'||screen==='hangar'||screen==='pause')settingsReturn=screen
  show('settings');return
 }
 if(act==='prev'||act==='next'){
  menuId=(menuId+(act==='next'?1:3))%SHIPS.length
  updateProfileUi();sound.ui('confirm');return
 }
  if(act==='preview'){preview=!preview;previewNext=false;document.body.classList.toggle('previewing',preview&&screen==='hangar');ui.syncPreview(preview,previewNext,store.profile);return}
 if(act==='previewNext'){previewNext=!previewNext;ui.syncPreview(preview,previewNext,store.profile);return}
 if(act.startsWith('research-')){
  const skill=SKILLS.find(s=>s.id===act.slice(9))
  if(!skill)return
  const error=store.upgrade(skill.id)
  if(error)toast(error)
   else{sound.ui('upgrade');previewNext=false;toast(skill.name+'已升级，对所有战机生效');updateProfileUi()}
  return
 }
 if(act==='back'||act==='home'){
  if(screen==='confirm'){if(act==='home')toMenu();else show('pause');return}
  if(screen==='settings'){show(settingsReturn);return}
  if(screen==='restore'){pendingImport=null;show('records');return}
  toMenu();return
 }
 if(act==='resume'){show('game');return}
 if(act==='pause'){if(screen==='game'){show('pause');return};return}
 if(act==='quit'){show('confirm');return}
 if(act==='full'){ if(!document.fullscreenElement)document.documentElement.requestFullscreen?.();else document.exitFullscreen?.();return}
 if(act==='mute'){store.profile.mute=!store.profile.mute;store.save();sound.sync();show(screen==='settings'?'settings':screen);return}
 if(act==='quality'){store.profile.quality=(store.profile.quality+1)%4;store.save();show('settings');return}
 if(['shake','flash'].includes(act)){(store.profile as any)[act]=!(store.profile as any)[act];store.save();show('settings');return}
 if(act.startsWith('choose')&&game){const i=Number(act.slice(6));sound.ui('upgrade');game.choose(i);show(game.phase==='upgrade'?'upgrade':game.phase==='route'?'route':game.phase==='reward'?'reward':'game');return}
 if(act.startsWith('route')&&game){game.route(act==='route1');show('game');return}
 if(act==='endless'&&game){game.endless();show('game');return}
 if(act==='export'){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([store.export()],{type:'application/json'}));a.download='星环防线-存档.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);toast('存档已导出');sound.ui('confirm');return}
 if(act==='import'){(document.querySelector('#file') as HTMLInputElement)?.click();return}
 if(act==='restore'&&pendingImport){try{store.import(pendingImport.text);pendingImport=null;updateProfileUi();sound.sync();toast('存档已导入');show('records')}catch(err){toast(err instanceof Error?err.message:'存档恢复失败')}} 
}
document.addEventListener('click',e=>{
 const el=(e.target as HTMLElement).closest<HTMLElement>('[data-act]')
 if(el){e.preventDefault();action(el.dataset.act!)}
})
document.addEventListener('pointerdown',e=>{
 if(!game||screen!=='game'||e.button!==0)return
 const target=e.target as HTMLElement
 if(target.closest('[data-act=pause]'))return
 sound.unlock()
 if(target.closest('#touchBeam')){
  touchBeam=e.pointerId;beam=true
  try{(target.closest('#touchBeam') as HTMLButtonElement|null)?.setPointerCapture(e.pointerId)}catch{}
 }else{
  if(touchMove!==null)return
  touchMove=e.pointerId
  dragStart={x:e.clientX,y:e.clientY,shipX:game.player.x,shipY:game.player.y}
  dragPoint={x:e.clientX,y:e.clientY}
  try{target.setPointerCapture?.(e.pointerId)}catch{}
 }
 e.preventDefault()
})
document.addEventListener('pointermove',e=>{
 if(e.pointerId===touchMove)dragPoint={x:e.clientX,y:e.clientY}
})
const releaseTouch=(e:PointerEvent)=>{
 if(e.pointerId===touchMove)touchMove=null
 if(e.pointerId===touchBeam){touchBeam=null;beam=false}
}
document.addEventListener('pointerup',releaseTouch)
document.addEventListener('pointercancel',releaseTouch)
document.addEventListener('input',e=>{
 const el=e.target as HTMLInputElement
 const key=el.dataset.range as 'music'|'fx'|undefined
 if(key){store.profile[key]=Math.max(0,Math.min(100,Number(el.value)));sound.sync();store.save();const b=el.parentElement?.querySelector('b');if(b)b.textContent=String(store.profile[key])}
})
document.addEventListener('change',async e=>{
 const el=e.target as HTMLInputElement
 if(el.id!=='file'||!el.files?.[0])return
 try {
  const text=await el.files[0].text()
  const {importProfile}=await import('./profile')
  const incoming=importProfile(text)
  pendingImport={text,profile:incoming}
  ui.confirmImport(incoming)
  screen='restore'
 } catch(err){toast('导入失败 · '+(err instanceof Error?err.message:'文件无效'))}
 el.value=''
})
document.addEventListener('pointerover',e=>{if((e.target as HTMLElement).closest('button'))sound.ui('hover')})
document.addEventListener('keydown',e=>{
 sound.unlock()
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Shift','Escape'].includes(e.key))e.preventDefault()
 pressed.add(e.key.toLowerCase())
 if(e.key==='Escape'){
  if(screen==='game')show('pause')
  else if(screen==='pause')show('game')
  else if(screen==='confirm')show('pause')
  else if(screen==='settings')show(settingsReturn)
  else if(screen==='restore'){pendingImport=null;show('records')}
  else if(screen!=='menu')toMenu()
 }
 if(e.key==='Enter'&&screen==='menu')start()
 if(e.key==='f'||e.key==='F')action('full')
 if(/^[123]$/.test(e.key)&&game&&((game.phase==='upgrade'&&screen==='upgrade')||(game.phase==='reward'&&screen==='reward')))action('choose'+(Number(e.key)-1))
 if(e.key==='Shift')beam=true
})
document.addEventListener('keyup',e=>{pressed.delete(e.key.toLowerCase());if(e.key==='Shift')beam=false})
function loseFocus(){
 pressed.clear();beam=false;touchMove=touchBeam=null
 if(screen==='game')show('pause')
 bankResources(true)
}
window.addEventListener('blur',loseFocus)
document.addEventListener('visibilitychange',()=>{if(document.hidden)loseFocus()})
window.addEventListener('pagehide',()=>bankResources(true))
window.addEventListener('resize',()=>{
 if(game?.portrait)document.body.classList.toggle('rotate-lock',innerWidth>innerHeight*.94)
 if(game?.portrait&&innerWidth>innerHeight*.94&&screen==='game')show('pause')
})
function keyboardAxis(){return (pressed.has('arrowright')||pressed.has('d')?1:0)-(pressed.has('arrowleft')||pressed.has('a')?1:0)}
function loop(now:number) {
 const real=Math.min(.1,(now-last)/1000||0);last=now
 if(screen==='game'&&game){
  const axis=keyboardAxis()
  const axisY=(pressed.has('arrowdown')||pressed.has('s')?1:0)-(pressed.has('arrowup')||pressed.has('w')?1:0)
  accumulator=Math.min(.25,accumulator+real)
  const target=touchMove!==null?(()=>{
   const box=document.querySelector<HTMLCanvasElement>('#world')!.getBoundingClientRect()
   return {x:dragStart.shipX+(dragPoint.x-dragStart.x)/box.width*game!.width,
     y:dragStart.shipY+(dragPoint.y-dragStart.y)/box.height*game!.height}
  })():undefined
  while(accumulator>=1/60){
   game.step(1/60,{axis:target?0:axis,axisY:target?0:axisY,targetX:target?.x,targetY:target?.y,beam})
   accumulator-=1/60
  }
  for(const e of game.events.splice(0)){renderer.event(e);sound.event(e)}
  bankResources()
  sound.tick(true,game.sector,game.wave===7)
  if(game.phase==='upgrade'&&(screen as string)!=='upgrade'){sound.ui('upgrade');show('upgrade')}
  else if(game.phase==='route'&&(screen as string)!=='route')show('route')
  else if(game.phase==='reward'&&(screen as string)!=='reward'){sound.ui('upgrade');show('reward')}
  else if(game.phase==='dead'||game.phase==='victory'){sound.ui(game.phase==='dead'?'dead':'victory');endRun()}
  else if(screen==='game') ui.syncHud(game,store.profile)
  if(screen==='game'&&game&&game.phase==='battle'&&(game.wave!==shownWave||game.sector!==shownSector||game.cycle!==shownCycle)){
   const current=game
   shownWave=current.wave;shownSector=current.sector;shownCycle=current.cycle
   const modifier=MODIFIERS.find(m=>m.id===current.waveModifier)?.name
   ui.banner(current.wave===7?'首领战 · '+SECTORS[current.sector].boss:'第 '+current.wave+' 波 · '+current.waveTheme+(modifier?' · '+modifier:''))
  }
 } else sound.tick(false,0,false)
 renderer.draw(real,game,menuId,screen==='hangar',real,preview&&screen==='hangar',previewNext)
 requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

declare const __TEST__:boolean
if(__TEST__)Object.assign(window,{__gameTest:{
 get game(){return game},get screen(){return screen},get profile(){return store.profile},
 start,action,
 step(seconds:number,controls:import('./types').Controls={axis:0,beam:false}){
  if(!game)return
  for(let i=0;i<seconds*60;i++)game.step(1/60,controls)
  bankResources(true)
 },
}})
