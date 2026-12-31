import { CARDS, MODIFIERS, SECTORS, SHIPS } from '../core/data'
import type { GameState } from '../types'
import type { Profile } from '../profile'
import { icon, crest, logo } from './icons'
import { SKILLS, MAX_SKILL, upgradeCost, weaponStats } from '../core/progression'

export const root = document.querySelector('main')!
const en=['VANGUARD','GEMINI','THUNDER','HALO']
const categories=['弹幕','终极','僚机','生存']
const colors=['#5ce7ff','#d79bff','#ffbf73','#6af5ad']
const art=['burst','bolt','drone','shield']
export const num=(v:number)=>Math.round(v).toLocaleString('en-US')
export const pad=(v:number)=>String(v).padStart(2,'0')
export const quality=['低','中','高','自动']
export const button=(act:string,content:string,cl='',label='')=>`<button data-act="${act}" class="${cl}" ${label?'aria-label="'+label+'" title="'+label+'"':''}>${content}</button>`
const title=(small:string,main:string)=>`<div class="heading"><small>${small}</small><h2>${main}</h2></div>`
const back=()=>button('back',icon('back')+'返回 <kbd>ESC</kbd>','back')
const arrows=(side:string)=>button(side,icon(side),'square',side==='prev'?'上一架':'下一架')
const brand=`<div class="brand">${crest}<div>轨道防卫军<small>ORBITAL DEFENSE FORCE</small></div></div>`
const utility=(p:Profile)=>`<div class="utilities">${button('mute',icon(p.mute?'mute':'sound'),'square',p.mute?'开启声音':'静音')}${button('full',icon(document.fullscreenElement?'exitfull':'fullscreen'),'square','切换全屏 · F')}</div>`
const menuItem=(act:string,label:string,symbol:string)=>button(act,icon(symbol)+'<b>'+label+'</b>'+icon('next','tip'),'menuItem')
const primary=(act:string,label:string)=>button(act,'<i class="speed"></i><b>'+label+'</b><span>ENTER '+icon('return')+'</span>','primary')
const shipLabel=(p:Profile,preview:number)=>`<div class="ship-label">${arrows('prev')}<div><small>F–0${preview+1} <i></i> ${en[preview]}</small><strong>${preview>=p.unlocked?icon('lock'):''}${SHIPS[preview].name}</strong></div>${arrows('next')}</div>`
const keys=`<div class="keys"><span><kbd>WASD</kbd><kbd>↑↓←→</kbd> 自由移动</span><span>自动开火</span><span><kbd>SHIFT</kbd> 终极技能</span><span><kbd>ESC</kbd> 暂停</span></div>`
const wallet=(p:Profile)=>`<div class="wallet">◈ 合金晶体 <b id="wallet">${num(p.credits)}</b></div>`
const rangeControls=()=>`<div class="range-controls"><button data-act="preview" id="previewButton">试射主炮</button><button data-act="previewNext" id="previewNextButton" hidden>预览下一级</button><small id="rangeLabel"></small></div>`
export function menu(p:Profile,id:number) {
  root.innerHTML=`<div class="home enter">
  ${brand}${utility(p)}${wallet(p)}
  <section class="menu">
    <div class="wordmark">${logo}<h1><i></i>ALIEN INVASION<i></i></h1></div>
    <nav>${primary('play','开始出击')}${menuItem('hangar','战机库','ship')}${menuItem('records','战斗记录','record')}${menuItem('settings','系统设置','settings')}</nav>
  </section>
  ${shipLabel(p,id)}
  <footer><div class="high">${icon('trophy')}最高分 <b>${num(p.best)}</b></div>${keys}</footer></div>`
}
function shipDetails(p:Profile,id:number){
  const s=weaponStats(id,p.arsenal),next=weaponStats(id,Math.min(MAX_SKILL,p.arsenal+1)),locked=id>=p.unlocked
  const line=(name:string,value:string,factor:number)=>`<div class="stat-cell"><div class="statline">${name}<b>${value}</b></div><div class="meter"><i style="width:${Math.min(100,factor*100)}%"></i></div></div>`
  return `${title('HANGAR  /  0'+(id+1)+' — 04',s.name)}
    <small title="${s.desc}">F–0${id+1} &nbsp; ${en[id]} &nbsp; · &nbsp; ${s.role}</small>
    <div class="ship-traits">
      <div><b>核心 · ${s.passiveName}</b><span>${s.passiveDesc}</span></div>
      <div><b>终极 · ${s.ultName}</b><span>${s.ultDesc}</span></div>
      <div><b>研发进化</b><span>${s.evolution}</span></div>
    </div>
    <div class="hangar-stats">
    ${line('每发伤害',s.power.toFixed(1)+' → '+next.power.toFixed(1),s.power/70)}
    ${line('每秒齐射',(1/s.interval).toFixed(1)+' → '+(1/next.interval).toFixed(1),.075/s.interval)}
    ${line('主炮 / 辅助炮口',s.barrels+' / '+s.auxiliaries+' → '+next.auxiliaries,(s.barrels+s.auxiliaries)/6)}
    ${line('初始装甲 / 吸取范围',(4+p.plating)+' / '+(150+45*p.magnet),.5+p.plating*.1)}
    </div>
    <div class="research" id="research"><h3>全局研发 <small>8 项 · 可滚动 · 对所有战机生效</small></h3>
    <div class="research-grid">${SKILLS.map(skill=>{
      const level=p[skill.id],max=level>=MAX_SKILL,cost=upgradeCost(level,skill.id)
      return `<div class="research-row"><div class="research-head"><b>${skill.name} <em>Lv.${level}</em></b>
      <button data-act="research-${skill.id}" ${max||locked?'disabled':''} aria-label="升级${skill.name}">${max?'已满级':cost+' ◈'}</button></div>
      <p>${skill.desc}</p></div>`
    }).join('')}</div></div>
    ${locked?'<div class="locked">'+icon('lock')+'击败「'+SECTORS[id-1].boss+'」解锁</div>':primary('play','驾驶出击')}`
}
export function hangar(p:Profile,id:number) {
  root.innerHTML=`<div class="home enter">${back()}${utility(p)}
    ${wallet(p)}<section class="dock" id="shipDetails">${shipDetails(p,id)}</section>
    ${shipLabel(p,id)}${rangeControls()}<footer> ${keys}</footer></div>`
}
export function updateSelection(p:Profile,id:number){
  const label=root.querySelector('.ship-label>div')
  if(label)label.innerHTML=`<small>F–0${id+1} <i></i> ${en[id]}</small><strong>${id>=p.unlocked?icon('lock'):''}${SHIPS[id].name}</strong>`
  const details=document.getElementById('shipDetails')
  if(details)patchMarkup(details,shipDetails(p,id))
  const balance=document.getElementById('wallet');if(balance)balance.textContent=num(p.credits)
}
// Preserve focus and existing controls when only ship data or prices change.
function patchMarkup(parent:Element,html:string){
  const template=document.createElement('template')
  template.innerHTML=html
  function patch(target:Node,source:Node){
    const incoming=Array.from(source.childNodes)
    for(let i=0;i<incoming.length;i++){
      const old=target.childNodes[i],next=incoming[i]
      if(!old){target.appendChild(next.cloneNode(true));continue}
      if(old.nodeType!==next.nodeType||old.nodeName!==next.nodeName){
        target.replaceChild(next.cloneNode(true),old);continue
      }
      if(old instanceof Element&&next instanceof Element){
        for(const attr of Array.from(old.attributes))if(!next.hasAttribute(attr.name))old.removeAttribute(attr.name)
        for(const attr of Array.from(next.attributes))if(old.getAttribute(attr.name)!==attr.value)old.setAttribute(attr.name,attr.value)
        patch(old,next)
      }else if(old.nodeValue!==next.nodeValue)old.nodeValue=next.nodeValue
    }
    while(target.childNodes.length>incoming.length)target.removeChild(target.lastChild!)
  }
  patch(parent,template.content)
}
export function syncPreview(enabled:boolean,next:boolean,p:Profile){
  const button=document.getElementById('previewButton'),nextButton=document.getElementById('previewNextButton')
  if(button)button.textContent=enabled?'停止试射':'试射主炮'
  if(nextButton){nextButton.hidden=!enabled;nextButton.textContent=next?'返回当前等级':'预览下一级';(nextButton as HTMLButtonElement).disabled=p.arsenal>=MAX_SKILL}
  const label=document.getElementById('rangeLabel')
  if(label)label.textContent=enabled?(next?'下级预览':'当前主炮')+' · Lv.'+Math.min(MAX_SKILL,p.arsenal+(next?1:0)):''
}
function panel(contents:string,cl='') {
  root.innerHTML=`<div class="veil"><section class="panel enter ${cl}">${contents}</section></div>`
}
const gridStats=(entries:[string,number][])=>`<div class="statgrid">${entries.map(([label,n])=>`<div>${label}<strong>${num(n)}</strong></div>`).join('')}</div>`
export function records(p:Profile){
  const badges=[['初次出击',p.runs>0],['王牌飞行员',p.bestCombo>=25],['蜂巢终结者',p.unlocked>1],['碎星先锋',p.unlocked>2],['星环守护者',p.unlocked>3]]
  panel(`${title('SERVICE RECORD','战斗记录')}
  ${gridStats([['最高分',p.best],['累计击毁',p.kills],['可用晶体',p.credits],['出击次数',p.runs],['击败首领',p.bosses],['解锁战机',p.unlocked]])}
  <div class="badges">${badges.map(([name,ok],i)=>`<div class="${ok?'earned':''}">${icon(ok?'trophy':'lock')}${name}<small>${['完成首次出击','达成 25 连击','击败蜂巢母舰','击败裂星者','击败虚空主宰'][i]}</small></div>`).join('')}</div>
  <div class="transfer">${button('export','导出存档')}${button('import','导入存档')}</div>
  <input id="file" type="file" accept=".json,application/json" hidden>${back()}`,'records')
}
export function confirmImport(p:Profile){
  panel(`${title('RESTORE PROFILE','导入存档？')}
    <p>将覆盖这台设备上的战绩、战机解锁和设置。<br>可以先取消并导出当前存档留作备份。</p>
    ${gridStats([['存档最高分',p.best],['可用晶体',p.credits],['主炮研发',p.arsenal]])}
    <div class="transfer">${button('back','取消')}${button('restore','确认覆盖')}</div>`,'records')
}
export function settings(p:Profile) {
  const slider=(key:'music'|'fx',label:string)=>`<label>${label}<input type="range" aria-label="${label}" data-range="${key}" value="${p[key]}" min="0" max="100"><b>${p[key]}</b></label>`
  const toggle=(key:'mute'|'shake'|'flash',label:string)=>button(key,label+'<b>'+(p[key]?'开启':'关闭')+'</b>','toggle')
  panel(`${title('PREFERENCES','系统设置')}
    <div class="options">${slider('music','音乐音量')}${slider('fx','音效音量')}${toggle('mute','静音')}
    ${button('quality','渲染画质<b>‹ &nbsp;'+quality[p.quality]+' &nbsp;›</b>','toggle')}
    ${toggle('shake','镜头震动')}${toggle('flash','明亮闪光')}${button('full','全屏显示<b>'+(document.fullscreenElement?'开启':'关闭')+'</b>','toggle')}</div>${back()}`)
}
export function pause(g:GameState){
  panel(`${title('PAUSED','战斗暂停')}<p>第 ${g.sector+1} 战区 · ${SECTORS[g.sector].name} &nbsp; / &nbsp; ${g.wave===7?'首领战':'第 '+g.wave+' 波'}</p>
  ${buildList(g)}<nav>${primary('resume','继续战斗')}${menuItem('settings','系统设置','settings')}${menuItem('quit','放弃本局','back')}</nav>${keys}`,'pause')
}
export function confirmQuit(){
  panel(`${title('ABORT MISSION','放弃本局？')}<p>保留战绩和已解锁的战机，失去本局强化。</p><nav>${primary('resume','继续战斗')}${menuItem('home','返回主菜单','back')}</nav>`)
}
export function hud(portrait=false){
  root.innerHTML=`<div class="hud"><div class="h-left"><div class="h-caption">装甲 <b id="shield"></b></div><div id="hp"></div><div id="power"><i></i></div><div class="xp"><span>升级进度</span><b id="xpLabel"></b></div><div id="xpbar"><i></i></div><div class="energy"><kbd>SHIFT</kbd> <span id="ultName">终极技能</span> <b id="charge"></b></div></div>
  <div class="h-center"><strong id="sector"></strong><div id="wave"></div><div id="boss" hidden><div id="bossBars"></div><div id="bossForce" hidden><span id="bossForceLabel"></span><div id="bossForceTrack"><i></i></div></div></div></div>
  <div class="h-right"><div class="h-caption">得分 <b id="best"></b></div><strong id="score"></strong><div id="combo"></div><div class="resource-count">◈ <span id="earned"></span> 本局拾取</div></div>
  ${button('pause',icon('pause'),'square','暂停 · Esc')}<div id="banner"></div><div id="tutorial">${portrait?'<div class="touch-hint">单指自由拖动 · 自动开火 · 靠近晶体即可拾取</div>':keys}</div>
  ${portrait?'<button id="touchBeam" aria-label="按住释放终极技能"><i></i><b id="touchUltName">终极技能</b><kbd>蓄能中</kbd></button>':''}</div>`
}
const byId=(id:string)=>document.getElementById(id)!
const update=(id:string,s:string)=>{const e=byId(id); if(e.textContent!==s)e.textContent=s}
export function syncHud(g:GameState,p:Profile){
  const {player:pl}=g, boss=g.enemies.find(e=>e.kind==='boss')
  const hp=byId('hp')
  if(hp.dataset.hp!==pl.hp+'/'+pl.maxHp){
    hp.dataset.hp=pl.hp+'/'+pl.maxHp
    hp.innerHTML=Array.from({length:pl.maxHp},(_,i)=>`<i class="${i<pl.hp?'on':''}"></i>`).join('')
  }
  update('shield',pl.shield?'护盾 × '+pl.shield:'')
  const ult=SHIPS[g.shipId]?.ultName ?? '终极技能'
  update('ultName',ult)
  const touchUlt=document.getElementById('touchUltName')
  if(touchUlt)touchUlt.textContent=ult
  update('charge',pl.beam>0?'释放中':pl.energy>=100?'就绪':Math.floor(pl.energy)+'%')
  ;(byId('power').firstChild as HTMLElement).style.width=(pl.beam>0?100:pl.energy)+'%'
  byId('power').classList.toggle('ready',pl.energy>=100)
  update('xpLabel','Lv.'+g.upgrades+' · '+Math.floor(g.xp)+' / '+g.xpNeed)
  ;(byId('xpbar').firstChild as HTMLElement).style.width=Math.min(100,100*g.xp/g.xpNeed)+'%'
  const touchBeam=document.getElementById('touchBeam')
  if(touchBeam){
    touchBeam.setAttribute('aria-label',(pl.beam>0?'正在释放':'按住释放')+ult)
    touchBeam.classList.toggle('ready',pl.energy>=100||pl.beam>0)
    touchBeam.setAttribute('aria-disabled',String(pl.energy<100&&pl.beam<=0))
    ;(touchBeam as HTMLButtonElement).disabled=pl.energy<100&&pl.beam<=0
    touchBeam.querySelector('kbd')!.textContent=pl.beam>0?'释放中':pl.energy>=100?'按住释放':'充能 '+Math.floor(pl.energy)+'%'
  }
  update('sector',(g.cycle?'无尽 '+g.cycle+'  /  ':'')+'0'+(g.sector+1)+'  '+SECTORS[g.sector].name)
  update('earned',num(g.earned))
  document.querySelector('.hud')?.classList.toggle('in-transit',g.phase==='travel')
  const modifier=MODIFIERS.find(m=>m.id===g.waveModifier)
  const hint=(g.waveThemeDesc||'')+(modifier?' · '+modifier.desc:'')
  const bossHint=g.wave===7&&boss
    ? '阶段：'+SECTORS[g.sector].phaseNames.join(' → ')+' · 武器：'+SECTORS[g.sector].weaponNames.join(' / ')
    : ''
  const waveEl=byId('wave')
  const fullHint=bossHint||hint
  if(waveEl.title!==fullHint)waveEl.title=fullHint
  const bar=boss?Math.min(boss.bars??1,boss.bar??1):1
  const bossPhaseName=SECTORS[g.sector].phaseNames[bar-1]??''
  update('wave',g.wave===7?'首领 / '+SECTORS[g.sector].boss+' · '+bar+'/'+(boss?.bars??SECTORS[g.sector].bars)+' '+bossPhaseName:(g.elite?'精英航线    ':'')+'WAVE  '+pad(g.wave)+' / 06 · '+g.waveTheme+(modifier?' · '+modifier.name:''))
  if(g.phase==='travel')update('wave',g.sceneBlend<1?'跃迁航行  '+Math.floor(g.sceneBlend*100)+'%':'回收资源 · 重整编队')
  const bossEl=byId('boss')
  bossEl.hidden=!boss
  bossEl.classList.toggle('berserk',!!boss&&(boss.bars??1)>1&&bar===(boss.bars??1))
  if(boss){
    const bars=boss.bars??1,current=bar
    const barsEl=byId('bossBars'),sig=boss.id+':'+bars+':'+current
    if(barsEl.dataset.sig!==sig){
      barsEl.dataset.sig=sig
      barsEl.innerHTML=Array.from({length:bars},(_,i)=>{
        const index=i+1,state=index<current?'spent':index===current?'current':'reserve'
        return '<span class="boss-bar '+state+'"><i></i></span>'
      }).join('')
    }
    const fill=barsEl.querySelector<HTMLElement>('.boss-bar.current i')
    if(fill)fill.style.width=Math.max(0,Math.min(100,100*boss.hp/boss.maxHp))+'%'
    const force=byId('bossForce'),hasShield=!!boss.maxShield&&boss.shieldMode!=='none'
    force.hidden=!hasShield
    if(hasShield){
      const broken=(boss.shieldBreak??0)>0,active=!!boss.shieldActive
      update('bossForceLabel',broken?'力场击破 · 易伤':active?(boss.shieldMode==='phase'?'相位力场':'熔核力场'):(boss.shieldMode==='phase'?'相位折叠':'力场重构'))
      force.dataset.state=broken?'broken':active?'active':'down'
      const forceFill=force.querySelector<HTMLElement>('i')
      if(forceFill)forceFill.style.width=Math.max(0,Math.min(100,100*(boss.shield??0)/(boss.maxShield||1)))+'%'
    }
  }
  update('score',num(g.score));update('best','最高  '+num(p.best))
  update('combo',g.combo>1?g.combo+' 连击   ×'+Math.min(3,1+Math.floor(g.combo/10)*.2).toFixed(1):'')
  byId('tutorial').hidden=g.time>5
}
export function banner(text:string){
  const b=document.querySelector<HTMLElement>('#banner')
  if(!b)return
  b.textContent=text
  b.animate([{opacity:0,transform:'scale(.95)'},{opacity:1,offset:.15},{opacity:1,offset:.65},{opacity:0}],{duration:1650})
}
export function upgrades(g:GameState){
  panel(`${title('AUGMENT SYSTEM','选择战机强化')}
  <p>选择一项强化，持续至本局结束</p><div class="cards">${g.choices.map((c,i)=>{
    const n=g.levels[c.id]||0, cat=c.category, isCard=CARDS.some(a=>a.id===c.id)
    return button('choose'+i,`<small>${categories[cat]}${c.ship!==undefined?' · 专属':''}<kbd>${i+1}</kbd></small>
    <div class="medal" style="--rot:${CARDS.findIndex(a=>a.id===c.id)*11}deg">${icon(({power:'burst',crit:'aim',armor:'shield',speed:'launch',rocket:'launch',charge:'bolt',intercept:'shield',momentum:'bolt',surge:'shield',pointblank:'aim',twinload:'burst',armorbreak:'aim',railcore:'bolt',chain:'bolt',lens:'aim'} as Record<string,string>)[c.id]||art[cat])}</div>
    <h3>${c.name}</h3><small>${isCard?'LV. '+(n+1)+' / 3':'即时补给'}</small><p>${c.desc}</p>`,'card').replace('<button','<button style="--accent:'+colors[cat]+'"')
  }).join('')}</div>${buildList(g)}`,'big')
}
export function rewards(g:GameState){
  panel(`${title('BOSS REWARD','首领奖励')}
  <p>击破首领，选择一项奖励领取</p><div class="cards">${g.choices.map((c,i)=>{
    const symbol=({ 'boss-repair':'shield','boss-crystals':'trophy','boss-echo':'burst','boss-prism':'aim','boss-orbital':'bolt','boss-wing':'drone' } as Record<string,string>)[c.id]||'trophy'
    return button('choose'+i,`<small>${c.mechanic?'机制科技':'首领补给'}<kbd>${i+1}</kbd></small>
    <div class="medal" style="--rot:${i*17}deg">${icon(symbol)}</div>
    <h3>${c.name}</h3><small>点击领取</small><p>${c.desc}</p>`,'card').replace('<button','<button style="--accent:#ffd36b"')
  }).join('')}</div>`,'big')
}
function buildList(g:GameState){
  const cards=CARDS.filter(c=>g.levels[c.id])
  return cards.length?`<div class="build">${cards.map(c=>'<span style="color:'+colors[c.category]+'">'+c.name+' '+g.levels[c.id]+'</span>').join('')}</div>`:''
}
export function route(g:GameState){
  panel(`${title('ROUTE SELECTION','选择作战航线')}<p>${SECTORS[g.sector].name} &nbsp; / &nbsp; 当前装甲 ${g.player.hp} / ${g.player.maxHp}</p>
  <div class="cards routes">${[0,1].map(i=>button('route'+i,`<small>ROUTE 0${i+1}<kbd>${i+1}</kbd></small>
    <svg class="route-map" viewBox="0 0 300 90"><path stroke="currentColor" stroke-width="1.6" fill="none" stroke-dasharray="5 4" d="M22 57 L92 ${i?17:40} 175 ${i?69:34} 273 25"/>${[[22,57],[92,i?17:40],[175,i?69:34],[273,25]].map(([x,y])=>`<circle cx="${x}" cy="${y}" r="7" stroke="currentColor" stroke-width="2" fill="#122334"/>`).join('')}</svg>
    <h3>${i?'精英航线':'常规航线'}</h3><p>${i?'每波增加精英敌机，敌军装甲提升 15%':'按常规路线迎击敌人，沿途获得维修补给'}</p>
    <strong>${i?'本战区升级进度获取 +25%':'立即修复 2 点装甲'}</strong>`,'card')).join('')}</div>`,'big')
}
export function summary(g:GameState,unlocked:number,previousBest:number){
  const win=g.phase==='victory'
  panel(`${title(win?'MISSION COMPLETE':'MISSION REPORT',win?'星环守住了':'出击结束')}
  <p>${g.score>previousBest?'刷新最高纪录！  ':''}${unlocked<4&&g.bosses>=unlocked?'解锁战机 · '+SHIPS.slice(unlocked,Math.min(4,g.bosses+1)).map(s=>s.name).join('、'):SHIPS[g.shipId].name+' &nbsp; / &nbsp; '+SECTORS[g.sector].name}</p>
  ${gridStats([['本局得分',g.score],['击毁敌机',g.kills],['拾取晶体',g.earned],['最高连击',g.bestCombo],['击败首领',g.bosses],['最高分',Math.max(previousBest,g.score)]])}
  ${buildList(g)}
  <nav>${win?primary('endless','挑战无尽'):primary('play','再次出击')}${menuItem('home','主菜单','back')}</nav>`,'records')
}
