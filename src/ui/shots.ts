import type { Shot } from '../types'
export function drawShots(ctx:CanvasRenderingContext2D,shot:Shot){
 const {x,y,vx,vy,hostile,kind}=shot
 const ang=Math.atan2(vy,vx)+Math.PI/2
 ctx.save();ctx.translate(x,y);ctx.rotate(ang)
 if(hostile){
  const colors:Record<string,string>={needle:'#ffba74',orb:'#ff655e',plasma:'#ff4696',bolt:'#f871ff',rocket:'#ff9948'}
  const c=colors[kind]||'#ff746b'
  ctx.shadowBlur=17;ctx.shadowColor=c;ctx.fillStyle=c
  if(kind==='plasma'||kind==='orb'){ctx.beginPath();ctx.arc(0,0,shot.r*1.35,0,7);ctx.fill();ctx.globalAlpha=.35;ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(0,0,shot.r*.55,0,7);ctx.fill()}
  else {ctx.beginPath();ctx.moveTo(0,-shot.r*1.85);ctx.lineTo(shot.r*.7,0);ctx.lineTo(0,shot.r*1.4);ctx.lineTo(-shot.r*.7,0);ctx.closePath();ctx.fill()}
 }else{
  const c=kind==='rocket'?'#ffa746':kind==='orb'?'#c68cff':kind==='plasma'?'#72faff':'#63eaff'
  const w=kind==='rocket'?shot.r*.53:kind==='pierce'?shot.r*.4:shot.r*.31
  const len=kind==='rocket'?17:kind==='pierce'?27:14
  ctx.fillStyle=c;ctx.shadowBlur=13;ctx.shadowColor=c;ctx.globalAlpha=.75
  ctx.beginPath();ctx.ellipse(0,5,w*.65,len*.76,0,0,7);ctx.fill()
  ctx.globalAlpha=1;ctx.fillStyle=kind==='rocket'?'#fff0b4':'#ecffff'
  ctx.beginPath();ctx.ellipse(0,-1,w,len,0,0,7);ctx.fill()
  if(kind==='pierce'){ctx.fillStyle='#b9f4ff44';ctx.fillRect(-5,-24,10,44)}
 }
 ctx.restore()
}

