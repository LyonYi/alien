import * as THREE from 'three'
import { backgrounds } from './spaceArt'

// The distant scenery is pre-rendered at build time. The foreground rocks,
// particles and star glints move independently of the camera's slow orbit.
const skyVertex = /* glsl */ `
varying vec2 coord;
uniform vec2 drift;
uniform float aspect;
void main() {
  vec2 crop=vec2(aspect<1. ? aspect*.89 : .968,.968);
  coord = (uv - .5) * crop + .5 + drift;
  gl_Position = vec4(2. * uv - 1., .999, 1.);
}`

const skyFragment = /* glsl */ `
varying vec2 coord;
uniform sampler2D planet;
uniform sampler2D previousPlanet;
uniform float blend;
uniform float lobbyWeight;
uniform float sun;
uniform bool menu;
void main() {
  float progress=smoothstep(0.,1.,blend);
  vec2 travel=vec2(0.,sin(progress*3.14159)*.045);
  vec3 c = mix(texture2D(previousPlanet,coord+travel).rgb,texture2D(planet,coord-travel).rgb,progress);
  {
    // Subtle anamorphic lens streak. Coordinates are in plate space.
    vec2 d = coord - vec2(.612, .714);
    float glare = 1.0/(1.0 + dot(d, d) * 225.);
    float line = 1.0/(1.0 + dot(d*d, vec2(24., 360000.)));
    c += lobbyWeight * sun * (glare + line) * vec3(.23, .49, .8);
  }
  {
    // Bullet readability takes priority over specular highlights in combat.
    vec2 p = coord - .5;
    vec3 combat=vec3(.009,.02,.054) + c * (.38 - .47*dot(p,p));
    c=mix(combat,c,lobbyWeight);
  }
  gl_FragColor = vec4(c, 1.);
}`

const starVertex = /* glsl */ `
uniform float time, scale;
uniform vec2 drift;
varying vec3 intensity;
void main() {
  float mag = position.z;
  vec2 v = (position.xy - .5 - 1.4*drift) / .968;
  gl_Position = vec4(v*2., .99, 1.);
  gl_PointSize = max(1., (1.6 + mag * 15.) * scale);
  float pulse = sin(time * (.65 + mag * 1.5) + position.x * 493.);
  float fade = smoothstep(-.51, -.16, v.x);
  intensity = mix(vec3(.53,.76,1.), vec3(1.,.88,.72), step(.75,fract(position.y*531.)));
  intensity *= (.48 + pulse*.21 + mag*.55) * (.32 + .68*fade);
}`
const starFragment = /* glsl */ `
varying vec3 intensity;
void main() {
  vec2 xy = gl_PointCoord * 2. - 1.;
  float d = dot(xy,xy);
  float glow = 1./(1.+d*48.);
  float rays = 1./(1.+min(xy.x*xy.x,xy.y*xy.y)*450.);
  gl_FragColor = vec4(intensity*(glow + .19*rays)*max(0.,1.-d), 1.);
}`

const rockVertex = /* glsl */ `
varying vec3 vN, toSun;
varying float rough;
void main() {
  mat3 m = mat3(instanceMatrix);
  vN = normalize(m * (normal / vec3(dot(m[0],m[0]), dot(m[1],m[1]), dot(m[2],m[2]))));
  vec4 p = instanceMatrix * vec4(position, 1.);
  toSun = vec3(980.,640.,-460.) - p.xyz;
  rough = length(position);
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`
const rockFragment = /* glsl */ `
varying vec3 vN, toSun;
varying float rough;
uniform float light;
uniform vec3 tint;
void main() {
  vec3 n = normalize(vN);
  vec3 l = normalize(toSun);
  float diffuse = clamp(dot(l,n),0.,1.);
  float fresnel = pow(1.-clamp(n.z,0.,1.), 3.);
  float ambient = (.053 + .025*n.y) * rough * rough;
  float rim = fresnel * max(0.,dot(normalize(l.xy),n.xy));
  float spec = pow(diffuse, 4.) * .34;
  vec3 c = tint*(ambient + (.32*diffuse + spec + rim*.69)*rough);
  gl_FragColor = vec4(light*c,1.);
}`

function orbitField() {
  let state = 179023
  function random() {
    state = Math.imul(1664525, state) + 1013904223 | 0
    return (state >>> 0) / 4294967296
  }
  const points = []
  for (let i=0; i<3000; i++) {
    const x = random(), y = random()
    // Omit points below Earth's horizon.
    if (Math.hypot(x - .985, y * 9/16 - .870) < .82) continue
    points.push(x, 1 - y, random() ** 7)
  }
  const stars = new THREE.BufferGeometry()
  stars.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))

  // Distort a non-indexed icosphere, keeping every shared vertex watertight.
  const rock = new THREE.IcosahedronGeometry(1, 3)
  const vertices = rock.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i)
    const warp = .19*Math.sin(x*3+y*1.6+z*3.7) + .13*Math.sin(x*16+z*17-y*9)
      + .083*Math.cos(x*34-y*43+z*7)
    const r = 1 + warp
    vertices.setXYZ(i, x*r, y*r, z*r)
  }
  rock.computeVertexNormals()

  // The large silhouettes bracket the ship. Debris clusters share the orbits.
  const anchors = [
    [.436,.347,19], [.911,.136,36], [.966,.675,22], [.372,.717,14],
    [.771,.068,8], [.574,.818,9], [.838,.193,12], [.517,.212,7],
  ]
  const rocks = [...anchors]
  for (let i=0; i<124; i++) {
    const [x,y,r] = anchors[i % anchors.length]
    const dx = (random() - .5) * .22
    rocks.push([x+dx,y-dx*.74+(random()-.5)*.20,random()**3*r*.26+.56])
  }
  const bodies = rocks.map(([x,y,r]) => ({
    x:x*1600, y:(1-y)*900, r, phase:random()*6.28, speed:random()*.11-.052,
    width:.68+random()*.54, height:.44+random()*.54,
  }))
  return {stars,rock,bodies}
}

export function createSpace() {
  const scene = new THREE.Scene()
  const camera = new THREE.OrthographicCamera(0,1600,900,0,1,2200)
  camera.position.z = 1100
  const loader = new THREE.TextureLoader()
  const planets = backgrounds.map(uri => loader.load(uri))
  const drift = new THREE.Vector2()
  const params = {
    drift: { value:drift },
    planet: { value:planets[0] },
    previousPlanet:{value:planets[0]},
    blend:{value:1},
    lobbyWeight:{value:1},
    sun: { value:0 },
    menu: { value:true },
    time: { value:0 },
    scale: { value:1 },
    light: { value:1 },
    tint: { value:new THREE.Vector3(.68,.81,1) },
    aspect: { value:16/9 },
  }
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
    vertexShader:skyVertex,fragmentShader:skyFragment,uniforms:params,
    depthTest:false, depthWrite:false,
  }))
  backdrop.frustumCulled = false
  backdrop.renderOrder = -2
  const field = orbitField()
  const stars = new THREE.Points(field.stars,new THREE.ShaderMaterial({
    vertexShader:starVertex, fragmentShader:starFragment, uniforms:params,
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
  }))
  stars.frustumCulled = false
  const resolution = new THREE.Vector2()
  stars.onBeforeRender = renderer => {
    params.scale.value = renderer.getDrawingBufferSize(resolution).y / 900
  }
  const rocks = new THREE.InstancedMesh(field.rock, new THREE.ShaderMaterial({
    vertexShader:rockVertex,fragmentShader:rockFragment,uniforms:params,
  }), field.bodies.length)
  rocks.frustumCulled = false
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const dummy = new THREE.Object3D()
  scene.add(backdrop,rocks,stars)

  const tints=[new THREE.Vector3(.68,.81,1),new THREE.Vector3(1,.54,.32),new THREE.Vector3(.74,.53,1)]
  let menuLight=1
  function update(timeSeconds:number, sector:number, menu:boolean, quality:number, aspect=16/9,previous=sector,blend=1,dt=1/60) {
    const t = timeSeconds
    const map = menu ? 0 : sector
    params.planet.value = planets[map]
    params.previousPlanet.value=planets[menu?0:previous]
    params.blend.value=menu?1:blend
    params.menu.value = menu
    params.aspect.value=aspect
    params.time.value = t
    params.sun.value = .092 + .046*Math.sin(t*.86)
    menuLight+=(Number(menu)-menuLight)*(1-Math.exp(-dt*2.5))
    params.lobbyWeight.value=menuLight
    params.light.value = .43+.57*menuLight
    params.tint.value.copy(tints[menu?0:previous]).lerp(tints[map],menu?1:blend)
    drift.set(.012*Math.sin(t*.068),.008*Math.cos(t*.14))
    stars.visible = true
    rocks.count = quality>=2 ? field.bodies.length : quality===1 ? 68 : 24
    const {bodies} = field
    for (let i=0; i<rocks.count; i++) {
      const b = bodies[i]
      const dx = Math.cos(b.phase+.055*t)*b.r*1.39
      const dy = Math.sin(b.phase+.077*t)*b.r*.87
      const wide=aspect>=1
      const fieldW=wide?1600:900,fieldH=wide?900:900/aspect
      dummy.position.set((b.x/1600-.5)*fieldW+dx-drift.x*fieldW*.9,
        (.5-b.y/900)*fieldH+dy-drift.y*fieldH*.9,b.r*4)
      dummy.rotation.set(b.phase+t*b.speed, b.phase*.4+t*b.speed*.72, b.phase-.49*b.speed*t)
      dummy.scale.set(b.r*b.width,b.r*b.height,b.r*.78)
      dummy.updateMatrix()
      rocks.setMatrixAt(i,dummy.matrix)
    }
    rocks.instanceMatrix.needsUpdate = true
  }
  return { scene, camera, update }
}

