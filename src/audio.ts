import type { Profile } from './profile'
import type { Effect } from './types'

type Wave = OscillatorType | PeriodicWave
type Envelope = {
  wait?:number; attack?:number; hold?:number; pan?:number
  to?:number; wave?:Wave; noise?:BiquadFilterType
}

const pitch = (note:number) => 440 * 2 ** ((note-69)/12)
const limits: Partial<Record<Effect['kind']|'hover', number>> = {
  fire:.063, enemyFire:.17, kill:.066, hit:.068, arc:.1, hover:.06, shield:.17, echo:.24, orbital:.24,
  shieldBreak:.22, shieldRestore:.2, berserk:.3,
}

// An original 16-bar score. Each voicing lasts two bars, while the bass,
// high partials and percussion can change with the encounter mid-phrase.
const chords = [
  [38, 53, 60, 64, 69], [34, 53, 60, 62, 69],
  [36, 55, 62, 65, 67], [33, 52, 60, 64, 71],
  [38, 53, 60, 67, 69], [41, 57, 60, 67, 72],
  [31, 53, 58, 62, 69], [36, 55, 60, 64, 69],
]
const pulse = [2,0,4,0,3,0,1,2,0,4,0,1,0,2,4,0]

export class Sound {
  private ctx?: AudioContext
  private master!: GainNode
  private music!: GainNode
  private fx!: GainNode
  private noise!: AudioBuffer
  private pad!: PeriodicWave
  private next = 0
  private step = 0
  private active = false
  private sleeping = false
  private played = new Map<string,number>()

  constructor(private p:Profile) {
    const sleep = () => {
      this.sleeping = true
      if (this.ctx?.state === 'running') void this.ctx.suspend().catch(()=>{})
    }
    const wake = () => {
      if (document.hidden) return
      this.sleeping = false
      if (this.ctx?.state === 'suspended') void this.ctx.resume().catch(()=>{})
    }
    document.addEventListener('visibilitychange', () => document.hidden ? sleep() : wake())
    window.addEventListener('blur',sleep)
    window.addEventListener('focus',wake)
  }

  // Created only in response to a real input. Web Audio can be unavailable
  // in a restricted browsing context; gameplay never depends on it.
  unlock() {
    if (document.hidden) return
    this.sleeping = false
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(()=>{})
      return
    }
    if (typeof AudioContext === 'undefined') return
    let ctx:AudioContext | undefined
    try {
      ctx = new AudioContext({latencyHint:'interactive'})
      this.master = ctx.createGain()
      this.music = ctx.createGain()
      this.fx = ctx.createGain()
      this.master.gain.value = this.music.gain.value = this.fx.gain.value = 0
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -14
      limiter.knee.value = 8
      limiter.ratio.value = 5
      limiter.attack.value = .002
      limiter.release.value = .19
      this.music.connect(limiter)
      this.fx.connect(limiter)
      limiter.connect(this.master).connect(ctx.destination)

      // Short stereo reflections and a darker recirculating echo on music.
      const delay = ctx.createDelay(1), low = ctx.createBiquadFilter(), echo = ctx.createGain()
      delay.delayTime.value = .316
      low.frequency.value = 1580
      echo.gain.value = .24
      this.music.connect(delay).connect(low).connect(echo)
      echo.connect(delay)
      echo.connect(limiter)
      for (const side of [-1,1]) {
        const reflection = ctx.createDelay(.1), wet = ctx.createGain(), pan = ctx.createStereoPanner()
        pan.pan.value = side
        reflection.delayTime.value = side < 0 ? .038 : .061
        wet.gain.value = .095
        this.fx.connect(reflection).connect(wet).connect(pan).connect(limiter)
      }
      this.noise = ctx.createBuffer(1, Math.ceil(2.5*ctx.sampleRate), ctx.sampleRate)
      const values = this.noise.getChannelData(0)
      for (let i=0;i<values.length;i++) values[i]=Math.random()*2-1
      this.pad = ctx.createPeriodicWave(new Float32Array(10),
        Float32Array.of(0, 1,.27,.19,.07,.08,.04,.015,.018,.009))
      this.ctx = ctx
      this.sync()
      if (ctx.state === 'suspended') void ctx.resume().catch(()=>{})
    } catch {
      void ctx?.close().catch(()=>{})
      this.ctx = undefined
    }
  }

  sync() {
    if (!this.ctx) return
    const now = this.ctx.currentTime
    this.master.gain.setTargetAtTime(this.p.mute ? 0 : .9, now, .008)
    this.music.gain.setTargetAtTime(this.p.music / 100, now, .025)
    this.fx.gain.setTargetAtTime(this.p.fx / 100, now, .018)
  }

  private note(bus:GainNode, hz:number, level:number, length:number, cfg:Envelope={}) {
    const ctx = this.ctx!
    const start = ctx.currentTime + (cfg.wait ?? 0)
    const end = start + length
    const envelope = ctx.createGain()
    const peak = start + (cfg.attack ?? .004)
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(level, peak)
    if (cfg.hold) envelope.gain.linearRampToValueAtTime(level*.82, peak+cfg.hold)
    envelope.gain.exponentialRampToValueAtTime(.00008,end)

    if (cfg.pan) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = cfg.pan
      envelope.connect(pan).connect(bus)
    } else envelope.connect(bus)

    if (cfg.noise) {
      const burst = ctx.createBufferSource()
      burst.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.type = cfg.noise
      filter.Q.value = .76
      filter.frequency.setValueAtTime(hz, start)
      if (cfg.to) filter.frequency.exponentialRampToValueAtTime(cfg.to,end)
      burst.connect(filter).connect(envelope)
      burst.start(start, Math.random()*.42)
      burst.stop(end)
    } else {
      const oscillator = ctx.createOscillator()
      if (typeof cfg.wave === 'object') oscillator.setPeriodicWave(cfg.wave)
      else oscillator.type = cfg.wave ?? 'sine'
      oscillator.frequency.setValueAtTime(hz,start)
      if (cfg.to) oscillator.frequency.exponentialRampToValueAtTime(cfg.to,end)
      oscillator.connect(envelope)
      oscillator.start(start)
      oscillator.stop(end)
    }
  }

  tick(playing:boolean, sector:number, boss:boolean) {
    if (!this.ctx || this.sleeping || this.ctx.state !== 'running' || this.p.mute || !this.p.music) return
    const now = this.ctx.currentTime
    if (this.active !== playing) {
      this.active = playing
      this.step = (this.step+31) & ~31
      this.next = now
    }
    // Schedule against the audio clock, so render-rate jitter does not
    // displace notes or replay a backlog after switching browser tabs.
    const beat = 60 / (!playing ? 72 : boss ? 132 : [100,109,116][sector] ?? 100)
    this.next = Math.max(this.next, now)
    while (this.next < now+.18) {
      const wait = this.next-now
      const i = this.step%32, s = i%16
      const key = !playing ? 0 : [0,-2,3][sector] ?? 0
      const notes = chords[Math.floor(this.step/32)%chords.length]
      const n = (voice:number, semitones=0) => pitch(notes[voice]+key+semitones)
      const bus = this.music
      if (i===0) {
        for (let j=1;j<=4;j++) {
          const pan = (j%2 ? -1 : 1)*.59
          this.note(bus,n(j),playing?.059:.091,beat*10.5,{
            wave:this.pad,attack:beat*1.4,hold:beat*3.8,wait,pan,
          })
          this.note(bus,n(j)*1.0031,.034,beat*9.6,{attack:beat*1.7,hold:beat*3,wait,pan:-pan})
        }
        if (!playing) this.note(bus,n(0),.165,beat*9.5,{wave:this.pad,attack:.69,hold:beat*4,wait})
      }
      if (!playing) {
        if (i===6 || i===16 || i===21 || i===27) {
          const voice = [3,2,4,1][[6,16,21,27].indexOf(i)]
          this.note(bus,n(voice,12),.052,beat*4,{wait,pan:Math.sin(i)*.52,attack:.027})
        }
      } else {
        if (s===0 || s===10 || (boss && s%4===0))
          this.note(bus,142,.32,.32,{wait,to:35,attack:.002})
        if (s===4 || s===12) {
          this.note(bus,1800,.11,.16,{noise:'bandpass',wait,to:680})
          this.note(bus,212,.065,.12,{wait,to:124})
        }
        if (s%4===2 || (boss && s%2===0))
          this.note(bus,7200,.039,.071,{noise:'highpass',wait,pan:s<8?-.31:.31})
        if (s%4===0 || s===7 || s===14) {
          this.note(bus,n(0,s===7?12:0),.20,beat*.95,{wave:this.pad,wait,hold:.077})
        }
        const tone = pulse[(s+(i>=16 ? 6 : 0))%16]
        if (tone) {
          this.note(bus,n(tone,boss && s===8?12:0),.079,beat*1.5,
            {wave:'triangle',wait,pan:Math.sin(this.step*.57)*.5})
        }
      }
      this.step = (this.step+1)%256
      this.next += beat/4
    }
  }

  private canPlay(kind:string) {
    if (!this.ctx || this.sleeping || this.p.mute || this.p.fx<=0) return false
    const now = this.ctx.currentTime
    const throttle = limits[kind as keyof typeof limits] ?? .025
    if ((this.played.get(kind) ?? -1) + throttle > now) return false
    this.played.set(kind,now)
    return true
  }

  private chime(notes:number[], speed:number, level:number) {
    notes.forEach((m,i) => {
      const wait = i*speed
      this.note(this.fx,pitch(m),level,.68,{wait,pan:(i%2?1:-1)*.28})
      this.note(this.fx,2.007*pitch(m),level*.19,.27,{wait})
    })
  }

  event(e:Effect) {
    if (!this.canPlay(e.kind)) return
    const pan = Math.max(-.7,Math.min(.7,(e.x-800)/1150))
    const s = (freq:number, level:number, length:number, cfg:Envelope={}) =>
      this.note(this.fx,freq,level,length,{pan,...cfg})
    switch (e.kind) {
      case 'fire':
        s(710+Math.random()*84,.088,.109,{to:141,wave:'triangle'})
        s(3900,.057,.044,{noise:'bandpass',to:1400})
        break
      case 'hit':
        s(e.crit ? 2840 : 1450,.043,.066,{noise:'bandpass',to:600})
        if (e.crit) s(1130,.052,.15,{to:725})
        break
      case 'kill': case 'bossKill': {
        const big = e.kind==='bossKill'
        s(2750,.34,big?1.9:.43,{noise:'lowpass',to:155})
        s(116+Math.random()*17,.26,big?1.3:.37,{to:34,wave:this.pad})
        if (big) {
          s(64,.33,1.68,{to:27,wait:.18})
          s(1000,.47,1.5,{noise:'lowpass',to:90,wait:.22})
        }
        break
      }
      case 'enemyFire':
        s(178,.049,.23,{to:432,wave:'triangle'})
        break
      case 'hurt':
        s(2900,.4,.5,{to:210,noise:'bandpass'})
        s(239,.25,.59,{to:54,wave:this.pad})
        s(270,.12,.32,{to:156,wave:'triangle',wait:.17})
        break
      case 'beam':
        s(92,.26,.24,{to:1150,wave:'triangle'})
        s(2800,.15,2,{to:342,noise:'bandpass',attack:.06,hold:1.4})
        s(104,.13,2,{to:67,attack:.047,hold:1.58,wave:this.pad,pan:.38})
        s(209,.076,2,{to:132,attack:.047,hold:1.58,wave:'triangle',pan:-.38})
        break
      case 'arc':
        s(2600,.095,.21,{noise:'bandpass',to:360})
        break
      case 'boss':
        for (const f of [83,88,126]) s(f,.134,1.65,{wave:this.pad,attack:.24,hold:.28,to:f*.82})
        break
      case 'phase':
        s(168,.2,.8,{to:56,wave:this.pad})
        s(920,.11,.38,{to:210,wave:'triangle'})
        break
      case 'wave': s(175,.055,.39,{to:341,attack:.055}); break
      case 'heal': this.chime([67,76],.086,.1); break
      case 'ready': this.chime([76,83,88],.076,.08); break
      case 'shield': s(464,.14,.36,{to:120, wave:'triangle'}); break
      case 'echo':
        s(74,.22,.7,{to:330,wave:'triangle'})
        s(2300,.11,.42,{to:540,noise:'bandpass'})
        break
      case 'orbital':
        s(320,.12,.5,{to:2600,wave:'triangle',attack:.02})
        s(1400,.18,.32,{noise:'lowpass',to:120,wait:.1})
        break
      case 'shieldBreak':
        s(1800,.16,.34,{to:280,noise:'bandpass'})
        s(118,.2,.42,{to:42,wave:'triangle'})
        break
      case 'shieldRestore':
        s(320,.12,.5,{to:1340,wave:'triangle'})
        s(960,.075,.28,{wait:.12})
        break
      case 'berserk':
        s(66,.28,1.1,{to:132,wave:this.pad,attack:.06,hold:.35})
        s(1800,.16,.5,{to:380,noise:'bandpass'})
        s(520,.12,.7,{to:1560,wave:'triangle',wait:.16})
        break
    }
  }

  ui(kind:'hover'|'confirm'|'start'|'upgrade'|'dead'|'victory') {
    if (!this.canPlay(kind)) return
    switch (kind) {
      case 'hover': this.note(this.fx,942,.046,.071,{to:1240}); break
      case 'confirm': this.chime([74,81],.042,.075); break
      case 'start':
        this.note(this.fx,650,.206,1.15,{attack:.14,to:4200,noise:'bandpass'})
        this.note(this.fx,93,.21,.83,{to:36,wave:this.pad})
        this.chime([50,62,69,76],.072,.095)
        break
      case 'upgrade': this.chime([69,74,84,88],.092,.117); break
      case 'dead':
        this.note(this.fx,142,.22,1.26,{to:38,wave:this.pad})
        this.chime([62,53,45],.25,.115)
        break
      case 'victory': this.chime([50,62,69,76,81,89],.138,.141); break
    }
  }
}
