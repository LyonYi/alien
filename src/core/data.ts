import type { Choice, Kind, WaveModifier, WaveTheme } from '../types'

// Speeds are in logical pixels per second. A single firing cycle can emit
// several rounds, so charge is measured per hit, not per trigger pull.
export const SHIPS = [
  { name:'先锋号', role:'持续压制', desc:'脉冲激光持续扫射，操控灵活；用稳定命中积累连击。', speed:670, interval:0.10, power:15, barrels:1, pierce:1, charge:1.28, beam:1,
    muzzles:[{x:-.43,y:-.08},{x:.43,y:-.08}],
    aux:[{x:-.30,y:-.05},{x:.30,y:-.05},{x:-.48,y:-.03},{x:.48,y:-.03}],
    ultKind:'storm' as const, ultName:'脉冲风暴', ultTime:4, ultDesc:'4 秒内射速提升，主炮展开五向扇射。',
    passiveName:'连击引擎', passiveDesc:'连击每 10 层获得 1 层引擎：每层主炮伤害 +6%、射速 +2.5%，最多 5 层；受击清空。',
    evolution:'研发 II：连击引擎上限 +1 层；研发 IV：每层伤害额外 +1.5%。' },
  { name:'双星号', role:'近距爆发', desc:'双管动能弹速射，贴近目标时伤害更高；翼载炮口升级为激光。', speed:635, interval:0.083, power:7, barrels:2, pierce:0, charge:0.55, beam:1,
    muzzles:[{x:-.28,y:.40},{x:.28,y:.40}],
    aux:[{x:-.40,y:.10},{x:.40,y:.10},{x:-.48,y:.05},{x:.48,y:.05}],
    ultKind:'barrage' as const, ultName:'双星齐鸣', ultTime:3, ultDesc:'3 秒内主炮射速大幅提升，并追加两发侧射弹。',
    passiveName:'近距压制', passiveDesc:'越靠近敌人伤害越高（最高 +50%）；击杀返还 0.03 秒装填。',
    evolution:'研发 II：近距离伤害上限额外 +10%；研发 IV：击杀返还时间额外 +0.02 秒。' },
  { name:'雷霆号', role:'重炮破甲', desc:'电磁磁轨主炮贯穿敌阵，标记目标并洞穿纵列。', speed:580, interval:0.255, power:41, barrels:1, pierce:3, charge:2.75, beam:1,
    muzzles:[{x:-.23,y:.28},{x:.23,y:.28}],
    aux:[{x:-.36,y:.12},{x:.36,y:.12},{x:-.47,y:.06},{x:.47,y:.06}],
    ultKind:'rail' as const, ultName:'轨道磁轨炮', ultTime:2.6, ultDesc:'2.6 秒内每次齐射追加一枚贯穿全场的磁轨弹。',
    passiveName:'破甲标记', passiveDesc:'命中叠加破甲，最多 3 层，每层使目标受到 +8% 伤害，4 秒后消退。',
    evolution:'研发 II：破甲上限 +1 层；研发 IV：破甲每层易伤额外 +2%。' },
  { name:'星环号', role:'能量光束', desc:'高能光球快速充能，并可用超载光束扫清成片目标。', speed:650, interval:0.11, power:13, barrels:1, pierce:0, charge:1.98, beam:1.25,
    muzzles:[{x:0,y:.43}],
    aux:[{x:-.30,y:.30},{x:.30,y:.30},{x:-.40,y:.17},{x:.40,y:.17}],
    ultKind:'beam' as const, ultName:'超载光束', ultTime:2, ultDesc:'释放持续 2 秒的宽幅光束，清空弹道并灼烧范围内敌人。',
    passiveName:'超导回路', passiveDesc:'命中充能效率 +15%；光束击杀会引发链式爆炸。',
    evolution:'研发 II：超载光束伤害 +12%；研发 IV：超载光束半径 +10%。' },
]

// Optional per-wave modifiers layered on top of the chosen theme.
export const MODIFIERS: WaveModifier[] = [
  {id:'reinforce', name:'增援', desc:'本波额外追加一个编队。', weight:2, minWave:2},
  {id:'rich', name:'晶体富集', desc:'本波敌机掉落的合金晶体 ×2。', weight:2.4, minWave:2},
  {id:'escort', name:'精英护航', desc:'本波中途加入一支精英小队。', weight:1.4, minSector:1},
  {id:'rapid', name:'急促火力', desc:'敌方开火间隔缩短 20%。', weight:1.8, minSector:1},
]

// Each string is one formation. E's are additionally spawned on elite routes.
export const FORMATIONS: Record<string, Exclude<Kind, 'boss'>> = {
  s:'scout', g:'gunner', d:'diver', a:'guard', n:'sniper', h:'stealth', e:'elite',
  b:'bomber', w:'weaver', j:'juggernaut', c:'commander',
}

export const SECTORS = [
  { name:'近地轨道', boss:'蜂巢母舰', hp:1600, w:355, h:180, bars:3, shield:0, shieldMode:'none' as const,
    phaseNames:['孵化阶段','蜂群暴走','母巢熔毁 · 狂暴'], weaponNames:['酸蚀扇形弹','蜂群召援','蜂群追踪导弹','孢子浮游雷'] },
  { name:'赤焰星带', boss:'裂星者', hp:2900, w:320, h:190, bars:2, shield:650, shieldMode:'barrier' as const,
    phaseNames:['日冕展开','裂星过载 · 狂暴'], weaponNames:['熔核力场','熔岩帘幕','追踪导弹群','引力浮游雷'] },
  { name:'虚空深渊', boss:'虚空主宰', hp:2350, w:350, h:200, bars:3, shield:820, shieldMode:'phase' as const,
    phaseNames:['虚空凝视','相位折叠','奇点降临 · 狂暴'], weaponNames:['相位力场','虚空光球','追踪导弹群','引力浮游雷'] },
]

export const ENEMY_STATS = {
  scout:   {w:80,  h:62, hp:37,  score:50,  xp:3},
  gunner:  {w:94,  h:72, hp:63,  score:85,  xp:4},
  diver:   {w:74,  h:68, hp:43,  score:80,  xp:4},
  guard:   {w:112, h:85, hp:119, score:125, xp:6},
  sniper:  {w:85,  h:80, hp:51,  score:115, xp:5},
  stealth: {w:76,  h:63, hp:49,  score:100, xp:4},
  elite:   {w:155, h:110,hp:375, score:500, xp:18, armor:.12},
  bomber:  {w:104, h:78, hp:82,  score:130, xp:6,  armor:.08},
  weaver:  {w:90,  h:74, hp:70,  score:120, xp:5},
  juggernaut:{w:184,h:132,hp:610, score:760, xp:28, armor:.28},
  commander:{w:150, h:112,hp:430, score:660, xp:24, armor:.1},
}

// One director card is one formation. Entries are allowed arrival edges;
// the director picks one per spawn, and always guarantees two different
// entries within a wave. Costs are derived from the hull letters.
export const THEMES: WaveTheme[] = [
  { id:'rush', name:'突袭前哨', desc:'轻快编队正面压上，撕开正面缺口。', weight:3, cards:[
    {id:'rush-line', row:'sssss', entries:['top','left','right'], weight:3},
    {id:'rush-mix', row:'ggssgg', entries:['top','left','right'], weight:2.4},
    {id:'rush-dive', row:'dssdss', entries:['top','left','right'], weight:2.2},
    {id:'rush-wave', row:'ssgssgss', entries:['top','left','topleft','topright'], weight:1.6},
    {id:'rush-bomber', row:'bbss', entries:['top','left','right'], weight:2.1},
  ]},
  { id:'flank', name:'侧翼包抄', desc:'侧翼会滑动切入敌机，注意屏幕两边。', weight:2.6, cards:[
    {id:'flank-dd', row:'ddss', entries:['left','right','pincer'], weight:3},
    {id:'flank-mix', row:'sdgsdg', entries:['top','left','right','pincer','topleft','topright'], weight:2.4},
    {id:'flank-heavy', row:'ddggdd', entries:['left','right','pincer'], weight:1.8},
    {id:'flank-ghost', row:'hhgg', entries:['left','right','pincer'], weight:2.2, minSector:1},
    {id:'flank-bomber', row:'bbsd', entries:['left','right','pincer'], weight:2.1},
  ]},
  { id:'cross', name:'交叉突入', desc:'左右夹击与斜向切入同时出现，注意火力交叠。', weight:2.2, minWave:2, cards:[
    {id:'cross-pincer', row:'ddssdd', entries:['pincer'], weight:2.2},
    {id:'cross-diag', row:'sdgsdg', entries:['topleft','topright','top'], weight:2.4},
    {id:'cross-swarm', row:'ssggss', entries:['pincer','top'], weight:2.2},
    {id:'cross-ghost', row:'hhss', entries:['topleft','topright','left','right'], weight:2, minSector:1},
    {id:'cross-weave', row:'wwssww', entries:['pincer','topleft','topright'], weight:2.1, minWave:2},
  ]},
  { id:'sniper', name:'狙击封锁', desc:'狙击手与护卫协同，留意锁定射线。', weight:2.2, minWave:2, cards:[
    {id:'sniper-line', row:'nnaa', entries:['top','left','right'], weight:2.4},
    {id:'sniper-mix', row:'gnnsg', entries:['top','left','right'], weight:2.6},
    {id:'sniper-wall', row:'aaggnn', entries:['top','left','right'], weight:1.5},
    {id:'sniper-pair', row:'nsns', entries:['top','left','right'], weight:2.4},
    {id:'sniper-bomber', row:'bnns', entries:['top','left','right'], weight:2, minSector:1},
  ]},
  { id:'swarm', name:'蜂群压境', desc:'低血量敌机成群结队，适合穿透与范围火力。', weight:2.2, minWave:2, cards:[
    {id:'swarm-six', row:'ssssss', entries:['top','left','right'], weight:3},
    {id:'swarm-eight', row:'ssssssss', entries:['top','left'], weight:2},
    {id:'swarm-mix', row:'gsgsgsgs', entries:['top','left','right'], weight:2.2},
    {id:'swarm-flock', row:'ssssggss', entries:['top','left'], weight:2.2},
    {id:'swarm-bomber', row:'bbsgww', entries:['top','left','right'], weight:2},
  ]},
  { id:'stealth', name:'幽灵走廊', desc:'高速蛇形机群切入，优先清理薄甲目标。', weight:2, minSector:1, cards:[
    {id:'stealth-four', row:'hhhh', entries:['left','right','top','pincer','topleft','topright'], weight:2.8},
    {id:'stealth-pair', row:'hshs', entries:['left','right','pincer','topleft','topright'], weight:2.6},
    {id:'stealth-mix', row:'hghgss', entries:['top','left','right'], weight:2},
    {id:'stealth-weave', row:'hshgsh', entries:['left','right','pincer'], weight:2},
  ]},
  { id:'fortress', name:'重装壁垒', desc:'重装护卫组成纵深防线，集火或破甲更有效。', weight:2, minSector:1, cards:[
    {id:'fortress-wall', row:'aaaa', entries:['top','left','right'], weight:2.6},
    {id:'fortress-mix', row:'agssga', entries:['top','left','right'], weight:2.4},
    {id:'fortress-core', row:'aannaa', entries:['top','left','right'], weight:1.6},
    {id:'fortress-pack', row:'nsaasn', entries:['top','left','right'], weight:2},
    {id:'fortress-juggernaut', row:'jja', entries:['top','left','right'], weight:1.6},
  ]},
  { id:'barrage', name:'弹幕帷幕', desc:'能量弹与扇形弹幕密集交织，走位优先。', weight:1.8, minSector:1, minWave:2, cards:[
    {id:'barrage-fan', row:'gggggg', entries:['top','left','right'], weight:2.4},
    {id:'barrage-wall', row:'ggaaggg', entries:['top','left','right'], weight:1.6},
    {id:'barrage-grid', row:'ngngng', entries:['top','left','right'], weight:2},
    {id:'barrage-line', row:'ggssggss', entries:['top','left'], weight:2},
    {id:'barrage-weaver', row:'wwggww', entries:['top','left'], weight:2},
  ]},
  { id:'elite', name:'精英押阵', desc:'精英敌机率队推进，击破可获得额外晶体。', weight:1.6, minSector:1, maxCards:2, cards:[
    {id:'elite-escort', row:'esg', entries:['top','left','right'], weight:2.2},
    {id:'elite-guard', row:'easg', entries:['top','left','right'], weight:1.8},
    {id:'elite-hunt', row:'ehn', entries:['top','left','right'], weight:2},
    {id:'elite-command', row:'ecsw', entries:['top','left','right'], weight:1.7},
    {id:'elite-juggernaut', row:'eja', entries:['top','left','right'], weight:1.5},
  ]},
  { id:'siege', name:'围城火力', desc:'布雷机、织弹机与重装精英组成高压火力网。', weight:2, minSector:1, cards:[
    {id:'siege-bombers', row:'bbww', entries:['top','left','right'], weight:2.4},
    {id:'siege-juggernaut', row:'ajb', entries:['top','left','right'], weight:1.5},
    {id:'siege-command', row:'cwb', entries:['top','left','right'], weight:1.6},
  ]},
]

export const CARDS: Choice[] = [
  {id:'power',     category:0, name:'高爆弹芯', desc:'主炮和侧翼弹的伤害 +28%', weights:[1.2,1,1.1,1]},
  {id:'rate',      category:0, name:'电磁装填', desc:'主炮和侧翼弹的射速 +22%', weights:[1.2,1.1,.9,1]},
  {id:'wings',     category:0, name:'交叉火网', desc:'两翼各追加 1 发斜射弹，威力为主炮的 35%', weights:[1,1,.8,1]},
  {id:'pierce',    category:0, name:'钨钢穿甲', desc:'主炮额外穿透 1 个目标，命中均可充能', weights:[.7,.7,2,.8]},
  {id:'crit',      category:0, name:'弱点分析', desc:'主炮与无人机有额外 15% 概率造成双倍伤害', weights:[.9,.9,1.3,1]},
  {id:'blast',     category:0, name:'破片溅射', desc:'炮弹命中时对周围敌人溅射 30% 伤害', weights:[1,1.3,.9,1]},

  {id:'charge',    category:1, name:'脉冲电池', desc:'所有武器命中所得的能量 +30%', weights:[.8,1.1,.9,1.4]},
  {id:'duration',  category:1, name:'延时谐振', desc:'终极技能持续时间 +0.5 秒', weights:[1,1.1,.9,1.3]},
  {id:'burn',      category:1, name:'熔核透镜', desc:'终极技能伤害 +35%', weights:[1,1.2,1,1.4]},
  {id:'refund',    category:1, name:'能量回流', desc:'终极技能结束时返还 15 点能量', weights:[.8,1.2,.8,1.4]},
  {id:'overdrive', category:1, name:'超频余热', desc:'终极技能期间及结束后 4 秒，主炮射速 +35%', weights:[1.3,1.1,.9,1]},
  {id:'arc',       category:1, name:'电弧跃迁', desc:'终极技能期间每 0.25 秒额外电击最多 2 个敌人，各造成 25 点伤害', weights:[.7,.7,.9,1.4]},

  // The first card in this group deploys a drone, even if it is a modifier.
  {id:'swarm',     category:2, name:'蜂群编队', desc:'部署 1 架脉冲激光僚机；每次选择都会增援 1 架（最多 6 架僚机）', weights:[.85,.85,.7,1.1]},
  {id:'cannon',    category:2, name:'磁轨重炮', desc:'部署 1 架磁轨僚机；重型磁轨弹伤害 +60% / 级，可贯穿目标', weights:[.85,.85,.7,1.1]},
  {id:'rapid',     category:2, name:'并行火控', desc:'部署 1 架脉冲僚机；脉冲僚机射速 +35% / 级，磁轨与寻的僚机同步提速', weights:[.85,.85,.7,1.1]},
  {id:'rocket',    category:2, name:'寻的飞弹', desc:'部署 1 架寻的僚机；追踪弹伤害 +45% / 级，高阶时齐射多枚', weights:[.85,.85,.7,1.1]},
  {id:'relay',     category:2, name:'能量中继', desc:'部署 1 架脉冲僚机；所有攻击型僚机命中额外充能 2 点 / 级', weights:[.85,.85,.7,1.1]},
  {id:'intercept', category:2, name:'近防矩阵', desc:'部署 1 架圣盾僚机，自动拦截近身敌弹；拦截冷却 -22% / 级', weights:[.85,.85,.7,1.1]},

  {id:'armor',     category:3, name:'复合装甲', desc:'装甲上限 +1，立即修复 1 点'},
  {id:'shield',    category:3, name:'偏转护盾', desc:'增加 1 层护盾，每次进入新战区时补满'},
  {id:'speed',     category:3, name:'矢量推进', desc:'横向移动速度 +15%，加速与制动更快'},
  {id:'phase',     category:3, name:'相位屏障', desc:'受击后的无敌时间 +0.6 秒，清弹范围扩大'},
  {id:'repair',    category:3, name:'纳米修复', desc:'每击落 75 架敌机修复 1 点装甲，每级再加快 100%'},
  {id:'resolve',   category:3, name:'反击协议', desc:'受击后获得 30 点能量，主炮在 6 秒内增伤 50%'},

  // Hangar-exclusive systems. Only the matching ship can draft them.
  {id:'momentum',  category:0, ship:0, name:'动量核心', desc:'连击引擎层数上限 +1，每层伤害加成 +2% / 级'},
  {id:'surge',     category:3, ship:0, name:'冲击缓冲', desc:'受击时保留 20% / 40% / 60% 的连击层数'},
  {id:'pointblank',category:0, ship:1, name:'近距增压', desc:'近距离伤害上限与有效距离每级各 +15%'},
  {id:'twinload',  category:0, ship:1, name:'双侧供弹', desc:'每次击杀额外返还 0.035 秒装填时间 / 级'},
  {id:'armorbreak',category:0, ship:2, name:'弱化弹头', desc:'破甲标记每层易伤 +4% / 级，持续时间 +1 秒 / 级'},
  {id:'railcore',  category:1, ship:2, name:'轨道增幅', desc:'终极技磁轨弹伤害 +25% / 级'},
  {id:'chain',     category:1, ship:3, name:'链式聚变', desc:'光束击杀爆炸伤害 +35% / 级，范围 +15% / 级'},
  {id:'lens',      category:1, ship:3, name:'聚焦透镜', desc:'超载光束半径 +10% / 级，每跳伤害 +8% / 级'},
]

export const SUPPLIES: Choice[] = [
  {id:'patch',   category:3, name:'现场维修', desc:'立即修复 2 点装甲，满装甲时获得 2000 分'},
  {id:'barrier', category:3, name:'应急护盾', desc:'临时增加 1 层护盾，最多 5 层，已满时获得 2000 分'},
  {id:'bounty',  category:3, name:'战功奖励', desc:'立即获得 5000 分'},
]

export const BOSS_REWARDS: Choice[] = [
  {id:'boss-repair', category:3, name:'全面维修', desc:'立即修复 2 点装甲；装甲已满时获得 3000 分'},
  {id:'boss-crystals', category:3, name:'战利品库', desc:'立即获得 60 合金晶体'},
  {id:'boss-echo', category:3, name:'相位回声', desc:'此后每次终极技能结束时释放环形冲击：清除 320 范围内的敌弹，并对敌人造成 130 + 8% 最大生命的伤害。可叠加。', mechanic:true},
  {id:'boss-prism', category:3, name:'棱镜裂变', desc:'能量弹命中时有 30% 几率分裂出 2 枚追踪碎片，各造成 30% 伤害；可叠加几率、碎片威力与额外碎片。', mechanic:true},
  {id:'boss-orbital', category:3, name:'轨道炮台', desc:'每隔 8 秒，轨道炮自动轰击生命值最高的敌人，造成 180 + 6% 最大生命的伤害并清除其附近敌弹。可叠加。', mechanic:true},
  {id:'boss-wing', category:3, name:'僚机扩编', desc:'立即部署 1 架磁轨僚机和 1 架圣盾僚机，僚机容量永久 +2。可叠加。', mechanic:true},
]
