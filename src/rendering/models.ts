import * as THREE from 'three'
import { SHIPS } from '../core/data'

// Local coordinates are hundredths of the wingspan. The deck is XY, +Z is up.
// Each surface class gets one non-indexed buffer, regardless of panel count.
type P = [number, number, number]
type XY = [number, number]
type Section = [y: number, width: number, z: number, height: number]
type Surface = 'hull' | 'glass' | 'lamps' | 'jet'
const black = 0x0b1625, iron = 0x293d53, alloy = 0x60798e, silver = 0x9db1bf
const inks = new Map<number, THREE.Color>()
function ink(hex: number) {
  if (!inks.has(hex)) inks.set(hex, new THREE.Color(hex))
  return inks.get(hex)!
}

class Batch {
  positions: number[] = []
  colors: number[] = []
  vertex(p: P, side: number, color: number, opacity: number) {
    this.positions.push(side * p[0] / 100, p[1] / 100, p[2] / 100)
    const c = ink(color)
    this.colors.push(c.r, c.g, c.b, opacity)
  }
  mesh(surface: Surface) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 4))
    g.computeVertexNormals()
    const mat = surface === 'jet'
      ? new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending,
          transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
      : surface === 'lamps'
      ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
      : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: surface === 'glass' ? .18 : .32,
          roughness: surface === 'glass' ? .16 : .46 })
    if (surface === 'jet') mat.forceSinglePass = true
    const mesh = new THREE.Mesh(g, mat)
    mesh.name = surface
    return mesh
  }
}

class Yard {
  side = 1
  surfaces: Record<Surface, Batch> = {hull: new Batch(), glass: new Batch(), lamps: new Batch(), jet: new Batch()}
  finish(name: string) {
    const group = new THREE.Group()
    group.name = name
    for (const key of Object.keys(this.surfaces) as Surface[]) {
      const b = this.surfaces[key]
      if (b.positions.length) group.add(b.mesh(key))
    }
    return group
  }
  pair(draw: () => void) {
    draw()
    this.side = -1
    draw()
    this.side = 1
  }
  tri(a: P, b: P, c: P, color: number, surface: Surface = 'hull', alpha = 1, alphaC = alpha) {
    const batch = this.surfaces[surface]
    batch.vertex(this.side > 0 ? a : b, this.side, color, alpha)
    batch.vertex(this.side > 0 ? b : a, this.side, color, alpha)
    batch.vertex(c, this.side, color, alphaC)
  }
  quad(a: P, b: P, c: P, d: P, color: number, surface: Surface = 'hull') {
    this.tri(a,b,c,color,surface)
    this.tri(a,c,d,color,surface)
  }
  // Convex panel with a bevel and dark exposed skirt. Accept either winding.
  plate(p: P[], color: number, depth = 0, surface: Surface = 'hull', bevel = .07) {
    const size = p.length
    const center: P = [0,0,0]
    let winding = 0
    for (let i = 0; i < size; ++i) {
      const a = p[i], b = p[(i + 1) % size]
      winding += a[0] * b[1] - b[0] * a[1]
      for (let j = 0; j < 3; j++) center[j] += a[j] / size
    }
    if (winding < 0) p = [...p].reverse()
    if (depth > 0) {
      const rim = Math.min(depth * .4, .65)
      const top = p.map<P>(([x,y,z]) => [x+(center[0]-x)*bevel,y+(center[1]-y)*bevel,z])
      for (let i = 0; i < size; i++) {
        const j = (i+1) % size
        const [x,y,z] = p[i], [u,v,w] = p[j]
        const a: P = [x,y,z-rim], b: P = [u,v,w-rim]
        this.quad([x,y,z-depth],[u,v,w-depth],b,a,iron)
        this.quad(a,b,top[j],top[i],color)
      }
      for (let i = 1; i < size-1; i++)
        this.tri([p[0][0],p[0][1],p[0][2]-depth],[p[i+1][0],p[i+1][1],p[i+1][2]-depth],
          [p[i][0],p[i][1],p[i][2]-depth],black)
      p = top
    }
    for (let i = 1; i < size-1; i++) this.tri(p[0],p[i],p[i+1],color,surface)
  }
  stripe(a: P, b: P, width: number, color: number, surface: Surface = 'hull') {
    const dx = b[0]-a[0], dy = b[1]-a[1]
    const s = width / (2*Math.hypot(dx,dy))
    const edge = ([x,y,z]: P, t: number): P => [x-dy*s*t,y+dx*s*t,z]
    this.quad(edge(a,-1),edge(b,-1),edge(b,1),edge(a,1),color,surface)
  }
  // Rings run tail to nose. Parallel facets leave long specular bands in a bank.
  loft(x: number, sections: Section[], color: number | number[], n = 8, surface: Surface = 'hull') {
    const rings = sections.map(([y,r,z,h]) => Array.from({length:n}, (_, i): P => {
      const a = (i+.5)*Math.PI*2/n
      return [x + Math.cos(a)*r, y, z + Math.sin(a)*h]
    }))
    for (let k = 0; k < n; k++) {
      const j = (k+1)%n
      const c = typeof color === 'number' ? color : color[k%color.length]
      for (let i = 1; i < rings.length; i++) {
        const a = rings[i-1], b = rings[i]
        this.quad(a[k],b[k],b[j],a[j],c,surface)
      }
      for (const i of [0,rings.length-1]) {
        const r = rings[i], s = sections[i]
        this.tri([x,s[0],s[2]],r[i?j:k],r[i?k:j],c,surface)
      }
    }
  }
  ring(x: number,y: number,z: number, r: number, inner: number, color: number, n = 12, surface: Surface = 'hull') {
    const pt = (i: number, radius: number): P => [x+Math.cos(i*2*Math.PI/n)*radius,y+Math.sin(i*2*Math.PI/n)*radius,z]
    for (let i = 0; i < n; i++) {
      if (inner === 0) this.tri(pt(i,r),pt(i+1,r),[x,y,z],color,surface)
      else this.quad(pt(i,r),pt(i+1,r),pt(i+1,inner),pt(i,inner),color,surface)
    }
  }
}

const ships = [
  {name:'先锋号', shell:0xeaf3fc, accent:0x13649c, bright:0x42eaff, flame:0x188cff},
  {name:'双星号', shell:0xf1ebe4, accent:0xe44521, bright:0xffcd71, flame:0xff5316},
  {name:'雷霆号', shell:0x586979, accent:0xf59721, bright:0xffee93, flame:0xff881c},
  {name:'星环号', shell:0xe5e2fc, accent:0x7653d3, bright:0xefa5ff, flame:0x944bff}
]
type Livery = typeof ships[number]

function engine(m: Yard, paint: Livery, x: number, hero: boolean) {
  const {shell, accent, bright, flame} = paint
  const wall = [iron,alloy,iron,black,iron,black,iron,black]
  m.loft(x,[[-40,5.4,0,5],[-33,7.2,0,6.4],[-8,7.5,0,6.8],[8,6,0,5],[16,3.2,0,3]],wall)
  m.loft(x,[[-33,6.8,1,6],[-27,7.7,1,7],[-10,7.4,1,7],[1,6.2,1,5.2]],shell)
  m.loft(x,[[-8,7.6,1,7.1],[1,6.6,1,5.5],[10,5,1,4.1],[17,2,1,1.8]],accent)
  m.loft(x,[[3,6.7,1,5.3],[9,5.7,1,4.3],[23,.7,0,1]],shell)
  m.loft(x,[[-44,5.8,0,5.2],[-40,4.9,0,4.5],[-37,6.3,0,5.6]],wall,hero?16:8)
  m.loft(x,[[-44.3,4.2,0,3.9],[-44,4.4,0,4]],bright,12,'lamps')
  m.loft(x,[[-39,5.9,0,5.4],[-37.7,6.4,0,5.7]],bright,12,'lamps')
  m.stripe([x,-26,7.55],[x,-11,7.55],4,black)
  m.stripe([x,-23,7.65],[x,-13,7.65],1.3,bright,'lamps')
  if (hero) {
    // Petals in the variable-area nozzle, staggered against the two collars.
    for (let i=0; i<16; i++) {
      const petal = (i:number,y:number,r:number):P => [x+Math.cos(i*Math.PI/8)*r,y,Math.sin(i*Math.PI/8)*r*.91]
      m.quad(petal(i,-43.9,6.02),petal(i,-40,5.18),petal(i+.8,-40,5.18),petal(i+.9,-43.9,6.02),
        i%2 ? iron : alloy)
    }
    for (const dy of [-36,-34.5]) m.loft(x,[[dy,6.8,0,6.3],[dy+.7,6.9,0,6.5]],alloy,16)
    for (let i = 0; i < 4; i++) {
      m.stripe([x-2.7,-25+i*1.4,7.7],[x+2.7,-25+i*1.4,7.7],.55,alloy)
      m.stripe([x-2.8,-4+i,7.05-i*.16],[x+2.8,-4+i,7.05-i*.16],.6,black)
    }
    for (const offset of [-3,3]) {
      m.stripe([x+offset,-26,7.57],[x+offset,-10,7.57],.36,accent)
      m.stripe([x+offset,-17,7.61],[x+offset,-15,7.61],.56,bright,'lamps')
    }
    m.stripe([x-2,-27.6,7.51],[x+2,-27.6,7.51],.32,iron)
    for (let i=0;i<3;i++) {
      const u = x-1.8+i*1.25
      m.stripe([u,-30.3,7.2],[u+.85,-28.4,7.47],.72,accent)
    }
  }
  // Three cones with feathered tips share a single additive pass.
  for (const [radius,len,col,opacity] of [[5,22,flame,.52],[3.8,16,bright,.68],[2.5,11,0xf1fdff,.98]]) {
    const p = (k: number): P => [x+radius*Math.cos(k*Math.PI/6),-44.4,radius*Math.sin(k*Math.PI/6)]
    for (let k = 0; k < 12; k++) m.tri(p(k),p(k+1),[x,-44.4-len,0],col,'jet',opacity,0)
  }
}

function cabin(m: Yard, hero: boolean) {
  // Tinted glazing, titanium frame and a narrow asymmetric reflection
  m.loft(0,[[-11,5,7,2],[-4,7.5,7,5],[7,7,7,6.3],[18,5.4,6,4],[27,.7,5,1]],black)
  m.loft(0,[[-7,4,8,2],[-2,6.5,8,5],[7,6.2,8,6.3],[18,4.4,7,4],[25,.6,5.8,1]],
    [0x0c3a6c,0x095f9e,0x148ecb,0x103c68,0x07182c,black,black,black],8,'glass')
  if (hero) {
    m.loft(0,[[-2.7,6.65,8,5.15],[-1.95,6.73,8,5.2]],alloy)
    m.loft(0,[[14,5.4,7.5,5.1],[14.45,5.37,7.4,5]],iron)
    m.loft(0,[[-7.9,4.35,8,2.45],[-5.8,5.2,8,3.27],[-5.5,5.3,8,3.26]],alloy)
    m.stripe([-1.65,-1.5,12.82],[-1.6,7,13.9],.33,0x9de7ff,'lamps')
    m.stripe([-1.6,7,13.9],[-1.27,13.9,11.95],.33,0x9de7ff,'lamps')
    m.stripe([-1.27,14.6,11.74],[-.65,20,9.65],.2,0x9de7ff,'lamps')
  }
}

// Cant each fin outward from its base. All four edges are closed.
function stabilizer(m: Yard, {shell,accent,bright}: Livery, hero: boolean) {
  const outline: P[] = [[18,-33,4],[18,-13,4],[24,-34,17],[24,-41,17]]
  const inside = outline.map<P>(([x,y,z]) => [x-1.5,y,z])
  m.quad(outline[0],outline[1],outline[2],outline[3],shell)
  m.quad(inside[3],inside[2],inside[1],inside[0],alloy)
  for(let i=0;i<4;i++) {
    const j = (i+1)%4
    m.quad(outline[i],inside[i],inside[j],outline[j],i===2?bright:accent,i===2?'lamps':'hull')
  }
  if (hero) {
    m.quad([22.4,-38.6,13.45],[22.4,-28.8,13.45],[23.5,-32.6,15.8],[23.5,-40.1,15.8],accent)
    m.quad([20,-35.3,8.2],[20,-20.3,8.2],[20.4,-21.6,9.1],[20.4,-35.8,9.1],iron)
  }
}

function wing(m: Yard, id: number, paint: Livery, hero: boolean) {
  const {shell,accent,bright} = paint
  const deck = (x: number,y: number,z: number): P => [x,y,z-.105*x]
  const plate = (xy: XY[],z: number,d: number,c: number,s: Surface='hull') =>
    m.plate(xy.map(([x,y])=>deck(x,y,z)),c,d,s)
  const stripe = (a:XY,b:XY,z:number,w:number,c:number,s: Surface='hull') =>
    m.stripe(deck(...a,z),deck(...b,z),w,c,s)
  if (id === 3) {
    // Ring generator supported by two wide, split swept booms.
    plate([[5,14],[40,2],[40,-9],[7,-22]],2,4,black)
    plate([[11,10],[39,1],[39,-3],[12,-6]],3,2,shell)
    plate([[10,-6],[39,-4],[38,-8],[9,-21]],3,2,accent)
    for (let i = -8; i < 8; i++) {
      const arc = (k:number,r:number): XY => [Math.cos(k*.145)*r,Math.sin(k*.145)*r-4]
      plate([arc(i,43),arc(i,46),arc(i+1,46),arc(i+1,43)],3,4,iron)
      plate([arc(i,40.5),arc(i,42.5),arc(i+1,42.5),arc(i+1,40.5)],3.2,0,bright,'lamps')
      plate([arc(i,44),arc(i,50),arc(i+1,50),arc(i+1,44)],4,3,i%4===0?accent:shell)
    }
    for (const point of SHIPS[id].aux.filter(p => p.x > 0)) {
      const x = point.x*100, y = point.y*100
      m.loft(x, [[y-7,1.3,3,1.3],[y-2,1.7,3,1.7],[y,1.1,3,1.1]], alloy)
      m.loft(x, [[y-4,1.0,3,1.0],[y-1,1.3,3,1.3],[y+.4,.7,3,.7]], bright, 8, 'lamps')
    }
    return
  }
  const tip = id===0 ? -19 : id===1 ? -4 : -12
  const end = id===2 ? -32 : tip-10
  plate([[6,24],[50,tip],[49,end],[13,-35],[5,-30]],2.8,5,iron)
  plate([[9,22],[49.6,tip],[46,tip-6],[11,7]],4.15,2.3,shell)
  plate([[13,5],[45,tip-6.9],[35,end-1],[14,-20]],3.85,2, id===2?alloy:shell)
  plate([[15,-20.8],[34,end-1.6],[29,-32],[17,-34]],3.7,2,alloy)
  plate([[36,end-1.5],[46,tip-6],[49,tip-3],[48,end]],3.65,2,accent)
  stripe([16,8.5],[45.4,tip-5.1],4.55,1.7,accent)
  stripe([18,8.3],[44,tip-3.1],4.66,.55,bright,'lamps')
  const leading = (x:number) => 22+(tip-22)*(x-9)/40.6
  const band = (a:number, b:number, c:number) => plate([
    [a,leading(a)-.5],[b,leading(b)-.5],[b,leading(b)-9],[a,leading(a)-9]
  ],4.8,1.4,c)
  band(37,44,accent)
  band(35,36,iron)
  if (hero) {
    // Hatches, hydraulic slots, fasteners and ID chevrons on the wing.
    stripe([25,-7],[25,-21],4.12,.25,alloy)
    stripe([25,-21],[31,-24],4.12,.25,alloy)
    stripe([26,-22.7],[32,-25.3],4.12,.28,alloy)
    stripe([34,-19],[39,tip-5],4.12,.28,alloy)
    stripe([19,leading(19)-1],[33,leading(33)-1],4.46,.28,alloy)
    for (let i=0;i<3;i++) {
      const x = 27+i*1.28
      stripe([x,leading(x)-2.4],[x+.22,leading(x)-3.6],4.51,.65,iron)
    }
    stripe([20,leading(20)-2.25],[24.5,leading(24.5)-2.25],4.51,.44,accent)
    stripe([20,leading(20)-3.22],[22,leading(22)-3.22],4.51,.47,accent)
    for (let i = 0; i < 4; i++) {
      stripe([19,-14-i*1.64],[23.5,-16.5-i*1.64],4.44,1.15,black)
      stripe([19,-14.55-i*1.64],[23.5,-17.05-i*1.64],4.51,.32,silver)
    }
    for (const [x,y] of [[26,-20],[26,-12],[32,-22],[36,-19]]) m.ring(...deck(x,y,4.3),.31,0,iron,6)
    if (id===0) {
      stripe([27,-17.5],[30,-12.5],4.48,1.17,accent)
      stripe([30,-12.5],[33,-17.5],4.48,1.17,accent)
      stripe([28.8,-17.5],[31.2,-17.5],4.48,.66,accent)
      stripe([28.8,-19.2],[31.2,-19.2],4.48,.33,accent)
    }
  }
  // Rail tips and independent weapon pods.
  if (id===0) {
    m.loft(45,[[-32,1.4,-1,1],[-26,2.5,-1,2],[-16,1.8,-1,1.7],[-8,.8,-1,.85]],iron)
    m.loft(45,[[-25,2.6,-1,2.3],[-16,1.97,-1,2.1]],shell)
    m.loft(45,[[-11,1.27,-1,1.2],[-8,1.05,-1,1]],bright,8,'lamps')
  } else {
    const x = id===1?28:23
    const y = id===1?40:28
    m.loft(x,[[-29,4.9,2,4],[-18,6.3,2,5],[6,5.8,2,4.8],[18,4,2,3.5]],iron)
    m.loft(x,[[-19,6.5,2,5.2],[5,6,2,5],[13,4.9,2,4.1]],accent)
    m.loft(x,[[-14,6.4,2,5.25],[0,6.3,2,5.5],[10,5.55,2,4.7]],shell)
    m.loft(x,[[13,3,2,3],[y-3,2.5,2,2.5],[y,3,2,3]],alloy)
    m.loft(x,[[y-6,3,2,3],[y-3,3,2,3]],bright,8,'lamps')
    m.stripe([x,-10,7.32],[x,7,7.32],1.5,bright,'lamps')
    if (hero) {
      for (let i=0;i<3;i++) {
        const yy=15+i*3
        m.loft(x,[[yy,3.32,2,3.32],[yy+1.6,3.32,2,3.32]],iron)
      }
      for (const offset of [-1,1]) {
        m.stripe([x+offset*2,-11,7.32],[x+offset*2,6,7.32],.55,iron)
        m.stripe([x+offset*2,-10,7.4],[x+offset*2,-7,7.4],.9,accent)
      }
    }
  }
  // Secondary wing guns; research unlocks rounds from these visible hardpoints.
  for (const point of SHIPS[id].aux.filter(p => p.x > 0)) {
    const x = point.x*100, y = point.y*100
    m.loft(x, [[y-9,1.4,2,1.4],[y-3,1.8,2,1.8],[y,1.0,2,1.0]], iron)
    m.loft(x, [[y-6,1.0,2,1.0],[y-2,1.3,2,1.3],[y+.3,.7,2,.7]], bright, 8, 'lamps')
  }
}

export function makeShip(id: number, hero: boolean): THREE.Group {
  const m = new Yard()
  const paint = ships[id] ?? ships[0]
  const {shell,accent,bright} = paint
  const nose = id===2?51:id===1?40:48
  m.loft(0,[[-39,8,0,4],[-24,15,0,7],[1,15,0,7.4],[18,10,0,6],[nose,1,0,1]],iron)
  m.loft(0,[[-30,9.6,2,6],[-13,11,2,7],[4,10,2,7.5],[18,8.8,2,5.5],[31,5.8,1,4],[nose,1,0,1.2]],shell)
  m.loft(0,[[-38,6,2,4],[-28,8,2,6.4],[-20,7,3,6],[-9,4,4,5]],accent)
  m.stripe([0,-35,7.4],[0,-26,8.4],3,black)
  m.stripe([0,-33,7.8],[0,-26,8.58],1.5,bright,'lamps')
  if (hero) {
    m.loft(0,[[-38.15,4.5,2.3,2.9],[-38,4.7,2.3,3.1]],black)
    m.loft(0,[[-38.3,3.4,2.3,1.1],[-38.15,3.4,2.3,1.1]],bright,8,'lamps')
    for (let i=0;i<3;i++) m.stripe([-2.3,-9-i,9.02],[2.3,-9-i,9.02],.5,iron)
  }
  if (id===2) m.loft(0,[[20,3,4,3],[44,2,2,2],[51,1,1,1]],accent)
  m.pair(()=>{
    wing(m,id,paint,hero)
    engine(m,paint,id===2?12:13,hero)
    stabilizer(m,paint,hero)
    m.plate([[6,-16,9],[11,-25,8],[12,4,7.8],[8,18,6.6],[6,11,8.8]],shell,3)
    m.plate([[5.8,9,8.8],[8,17,6.8],[2.4,nose-5,2.65],[3.25,23,6.8]],shell,2.6)
    m.stripe([6.9,14,8.22],[2,nose-4,2.52],1.05,accent)
    m.stripe([8,-12,9.2],[8,7,8.87],1.15,bright,'lamps')
    if (hero) {
      m.stripe([9.2,-13,9.23],[9.2,3,8.66],.35,iron)
      for (let j=0;j<4;j++) m.stripe([1,-17-j*1.7,8.95],[4.4,-18-j*1.7,8.95],.76,black)
      m.stripe([5.7,21,7.15],[1.7,nose-2,2.12],.34,alloy)
    }
  })
  cabin(m,hero)
  const group = m.finish(paint.name)
  group.userData = { shipId:id, hero }
  return group
}

const sectors = [
  {name:'蜂巢母舰', steel:0x594965, trim:0xd7a9a1, light:0xff476d},
  {name:'裂星者', steel:0x823825, trim:0xf39356, light:0xffb836},
  {name:'虚空主宰', steel:0x47386d, trim:0xab75eb, light:0xdc5eff}
]

function reactor(m: Yard, x: number,y: number,z: number,r: number,c: number,n: number) {
  m.ring(x,y,z,r,0,black,n)
  m.ring(x,y,z+.12,r*.86,r*.67,c,n,'lamps')
  m.ring(x,y,z+.17,r*.41,0,0xffefdb,n,'lamps')
}

// Three-art model progression: two-bar bosses skip straight from the base
// form to the berserk crown when their second (final) bar opens.
export function bossForm(bar=1,bars=1){
  if(bars<=1)return 1
  if(bar>=bars)return 3
  return bar<=1?1:2
}

export function makeEnemy(kind: string, sector: number, form=1): THREE.Group {
  if (kind==='boss') return makeBoss(sector,form)
  const m = new Yard()
  const {steel,trim} = sectors[sector] ?? sectors[0]
  const c = ({scout:0xff547e,gunner:0xff984e,diver:0xff3753,guard:0xffcb6e,sniper:0x79ffbf,
    stealth:0xeb68ff,elite:0xffec81,bomber:0xffb95e,weaver:0x6feaff,juggernaut:0xff704b,
    commander:0xc4ff72} as Record<string,number>)[kind] ?? 0xff4166
  const spear = kind==='diver' || kind==='sniper'
  const heavy = kind==='guard' || kind==='elite' || kind==='bomber' || kind==='juggernaut' || kind==='commander'
  const wing = (p:XY[],z:number,d:number,col:number) => m.plate(p.map(([x,y])=>[x,y,z-.08*x]),col,d)
  m.loft(0,[[-(spear?46:36),2,0,1],[-10,heavy?25:18,0,9],[16,heavy?24:17,0,8],[34,6,0,4]],steel)
  m.pair(()=>{
    switch (kind) {
      case 'sniper':
      case 'diver':
        wing([[7,-22],[50,40],[27,32],[10,9]],5,7,kind==='sniper'?alloy:0xde4547)
        wing([[14,-7],[38,27],[28,21]],7,2,trim)
        m.stripe([20,2,7],[39,29,5],2.8,c,'lamps')
        if (kind==='sniper') {
          m.loft(10,[[-44,3,3,3],[2,6,3,6],[23,4,3,4]],alloy,6)
          m.stripe([10,-39,7],[10,-6,10],2.5,c,'lamps')
        }
        break
      case 'guard':
      case 'gunner':
        wing([[7,19],[24,34],[45,21],[50,-8],[22,-23],[10,-16]],6,10,steel)
        wing([[14,12],[24,32],[43,19],[48,-3],[38,-10],[18,-1]],9,4,trim)
        m.loft(30,[[-35,5,1,5],[-10,8,1,7],[10,6,1,6]],iron)
        m.loft(30,[[-34,5.6,1,6],[-28,6.2,1,6.5]],c,8,'lamps')
        if (heavy) {
          wing([[5,-17],[47,-8],[42,-23],[14,-33]],11,6,trim)
          m.stripe([9,-22,12],[41,-14,10],3,c,'lamps')
        }
        break
      case 'stealth':
        wing([[3,-34],[50,17],[31,37],[8,10]],8,7,0x463874)
        wing([[12,-15],[45,17],[32,21]],10,2,trim)
        m.stripe([16,-15,8],[48,17,6],2.6,c,'lamps')
        break
      case 'bomber':
        // Twin payload pods with glowing mine rails.
        wing([[7,18],[25,38],[48,23],[53,-5],[28,-23],[10,-15]],7,11,steel)
        wing([[14,14],[27,34],[45,21],[49,-2],[31,-14],[18,-7]],10,5,trim)
        m.loft(22,[[-36,-13,2,5],[2,-10,2,8],[36,-9,2,5]],iron,6)
        m.loft(24,[[-38,-15,3,2],[3,-11,3,4],[38,-10,3,2]],c,6,'lamps')
        m.loft(20,[[-24,12,2,5],[8,19,2,7],[33,11,2,5]],0x4a3825,6)
        break
      case 'weaver':
        // Wide resonance fins and two side emitters for orb sweeps.
        wing([[5,10],[48,34],[51,6],[28,-23],[9,-11]],8,8,steel)
        wing([[14,11],[46,29],[46,9],[30,1],[18,-4]],10,4,trim)
        m.loft(13,[[-42,-7,2,4],[0,4,2,7],[42,-7,2,4]],alloy,6)
        m.loft(14,[[-45,-9,2,2],[-30,-6,2,3]],c,6,'lamps')
        m.stripe([15,-7,11],[42,8,8],2.2,c,'lamps')
        break
      case 'juggernaut':
        // Layered siege armor and a broad reactor housing.
        wing([[7,25],[25,49],[55,34],[58,-12],[30,-37],[9,-25]],8,15,0x4b2d28)
        wing([[14,18],[27,43],[50,31],[53,-7],[36,-25],[19,-13]],11,8,steel)
        wing([[20,7],[36,27],[49,10],[34,-17],[23,-11]],14,5,trim)
        m.loft(17,[[-42,2,3,5],[0,14,3,12],[38,6,3,6]],iron,8)
        m.stripe([22,11,18],[39,23,14],3.3,c,'lamps')
        break
      case 'commander':
        // Carrier deck with twin command fins and relay pylons.
        wing([[6,15],[43,35],[52,7],[35,-27],[11,-19]],9,10,steel)
        wing([[14,12],[40,29],[47,8],[34,-17],[18,-11]],11,5,trim)
        m.loft(22,[[-39,4,2,5],[3,14,2,9],[35,7,2,5]],alloy,7)
        m.loft(27,[[-26,12,1,3],[-5,17,1,4]],0x35583c,5)
        m.stripe([17,11,15],[39,21,11],2.5,c,'lamps')
        break
      case 'elite':
        wing([[14,13],[43,38],[50,3],[42,-30],[22,-18]],9,12,0xb16226)
        wing([[19,11],[42,31],[46,2],[39,-19],[27,-13]],12,6,0xf3ac54)
        m.stripe([33,-15,11],[42,23,10],4,c,'lamps')
        m.loft(21,[[-41,1,1,2],[4,10,1,10],[31,5,1,4]],trim,6)
        break
      default:
        wing([[8,17],[40,31],[50,10],[30,-23],[12,-11]],6,8,steel)
        wing([[15,12],[40,28],[45,11],[28,1]],8,4,trim)
        wing([[28,-5],[48,9],[31,-32]],7,4,trim)
        m.stripe([31,-16,6],[43,6,6],3,c,'lamps')
    }
    m.stripe([5,-13,10],[13,-6,10],2.4,c,'lamps')
  })
  reactor(m,0,1,10.4,heavy?14:10,c,8)
  const group = m.finish(kind)
  group.userData = {kind,sector}
  return group
}

export function makeBoss(sector: number, form=1): THREE.Group {
  const phase=Math.max(1,Math.min(3,Math.floor(form)))
  const m = new Yard()
  const {name,steel,trim,light} = sectors[sector] ?? sectors[0]
  const armor = (points:XY[], z:number, depth:number, color:number) =>
    m.plate(points.map(([x,y])=>[x,y,z-.08*x]),color,depth)
  m.loft(0,[[-25,4,0,2],[-9,21,0,8],[10,23,0,8],[25,10,0,4]],steel)
  m.pair(()=>{
    const plate = (points:XY[], z:number, d:number, c:number) =>
      m.plate(points.map(([x,y])=>[x,y,z-.08*x]),c,d)
    if (sector===0) {
      plate([[7,-13],[35,-19],[50,-7],[47,11],[28,22],[8,19]],5,10,steel)
      plate([[18,12],[29,23],[46,12],[46,7],[31,4]],8,4,trim)
      plate([[18,-11],[31,-7],[47,-10],[40,-21],[26,-22]],8,4,trim)
      for(const [x,y] of [[22,3],[29,7],[36,3],[29,-1],[22,-5],[36,-5],[43,-1]]) {
        m.ring(x,y,7.8,4.5,0,alloy,6)
        reactor(m,x,y,8,4,light,6)
      }
    } else if (sector===1) {
      plate([[4,16],[35,30],[50,7],[42,-13],[13,-6]],4,11,steel)
      for(let i=0;i<3;i++) {
        const x = 13+i*11
        plate([[x,14],[x+9,22-i*4],[x+12,-6],[x+2,-29+i*4]],8+i,7,i%2?steel:trim)
        m.stripe([x+3,-20+i*4,8+i],[x+7,11,8+i],1.85,light,'lamps')
      }
    } else {
      plate([[5,7],[41,13],[43,-4],[12,-10]],4,9,steel)
      for (let i=-4;i<4;i++) {
        const arc = (j:number,r:number): XY => [Math.cos(j*.28)*r,Math.sin(j*.28)*r*.65]
        plate([arc(i,36),arc(i,50),arc(i+1,50),arc(i+1,36)],8,7,i%2?trim:steel)
        plate([arc(i,31),arc(i,34),arc(i+1,34),arc(i+1,31)],6,4,trim)
        m.stripe([...arc(i,41),6],[...arc(i+1,41),6],1.7,light,'lamps')
      }
      reactor(m,26,0,6,5.7,light,8)
    }
    m.loft(12,[[-25,3,3,3],[-5,6,4,6],[13,7,3,7],[22,3,1,4]],iron)
    for (const y of [-22,-19,-16]) m.loft(12,[[y,4.7,3,4.7],[y+1,4.9,3,4.9]],light,8,'lamps')
    m.stripe([6,-16,9],[13,19,9],1.6,light,'lamps')
  })
  const n = [6,8,20][sector] ?? 6
  m.ring(0,1,10.6,15,0,trim,n)
  reactor(m,0,1,10.8,13.5,light,n)
  m.ring(0,1,11,6.3,5.7,trim,n)

  // The boss visibly evolves with every health bar. Form II unfolds a second
  // layer of armor wings and reactor pods; Form III grows hooked outer blades,
  // a raised crown ring and an exposed overloaded core.
  if(phase>=2){
    m.pair(()=>{
      if(sector===0){
        armor([[28,-8],[42,25],[55,12],[52,-20],[36,-25]],11,9,steel)
        armor([[35,-5],[44,20],[52,10],[49,-15],[40,-19]],14,4,trim)
        m.ring(46,3,14.8,7.5,0,0x2b1420,8)
        reactor(m,46,3,15.1,5.5,light,8)
      }else if(sector===1){
        armor([[22,-12],[42,27],[55,10],[50,-20],[31,-27]],12,9,steel)
        armor([[31,-7],[44,21],[52,10],[47,-15],[36,-20]],15,4,trim)
        m.stripe([35,-18,16],[51,8,15],2.2,light,'lamps')
      }else{
        armor([[28,-15],[41,16],[55,8],[52,-24],[35,-31]],11,9,steel)
        armor([[35,-12],[44,10],[51,6],[48,-19],[38,-25]],14,4,trim)
        m.ring(46,-5,14.8,7,0,trim,8)
        reactor(m,46,-5,15.1,5,light,8)
      }
    })
    m.ring(0,1,13.2,18,0,trim,n)
    m.ring(0,1,13.6,10.5,6.5,light,n,'lamps')
  }
  if(phase>=3){
    m.pair(()=>{
      m.plate([[5,-31,16],[31,-37,18],[51,-18,16],[47,3,16],[30,-8,14],[13,-17,14]],0x351a22,8)
      m.plate([[16,-28,21],[33,-33,22],[47,-18,20],[43,-1,19],[33,-12,18],[22,-18,18]],trim,4)
      m.stripe([18,-23,24],[42,-22,22],2.5,light,'lamps')
      m.plate([[8,21,18],[17,34,20],[26,24,18],[23,13,16],[14,14,16]],trim,6)
    })
    m.ring(0,1,18,26,0,trim,n)
    reactor(m,0,1,18.5,21.5,light,n)
    m.ring(0,1,21.5,8,0,0x24121a,8)
    reactor(m,0,1,22,5.8,light,8)
  }
  const g = m.finish(name)
  g.userData = {kind:'boss',sector,boss:true,form:phase}
  return g
}
