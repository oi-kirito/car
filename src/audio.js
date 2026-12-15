const shiftSpeeds = [18, 30, 43, 57, 73, 96]

export function telemetry(speed, gas) {
  const v = Math.abs(speed)
  const index = shiftSpeeds.findIndex(limit => v < limit)
  const gear = speed < -0.3 ? -1 : index < 0 ? shiftSpeeds.length : index + 1
  const rpm = 950 + 7400 * v / shiftSpeeds[Math.abs(gear) - 1] + gas * Math.max(0, 1 - v / 10) * 2100
  return { gear, rpm: Math.round(Math.min(8800, rpm)) }
}

const cues = {
  click: [0.07, 0.07, 880],
  count: [0.14, 0.16, 523],
  go: [0.38, 0.19, 1046],
  lap: [0.19, 0.13, 784, 1046, 1318],
  finish: [0.47, 0.15, 392, 523, 659, 784, 1046, 1318, 1568],
}

export class Sound {
  unlock() {
    if (!this.ctx && window.AudioContext) this.init()
    if (this.ctx?.state === 'suspended') this.ctx.resume()
  }

  init() {
    const ctx = this.ctx = new AudioContext()
    this.master = new GainNode(ctx, { gain: this.muted ? 0 : 0.5 })
    this.master.connect(ctx.destination)
    this.drive = new GainNode(ctx, { gain: 0 })
    this.drive.connect(this.master)

    const buffer = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate)
    for (let i = 0; i < 2; ++i) {
      const data = buffer.getChannelData(i)
      for (let j = 0; j < data.length; ++j) data[j] = Math.random() * 2 - 1
    }
    const noise = new AudioBufferSourceNode(ctx, { buffer, loop: true })
    noise.start()
    const layer = (type, frequency, Q) => {
      const filter = new BiquadFilterNode(ctx, { type, frequency, Q })
      const level = new GainNode(ctx, { gain: 0 })
      noise.connect(filter).connect(level).connect(this.drive)
      return { pitch: filter.frequency, volume: level.gain }
    }
    this.road = layer('lowpass', 360, -2)
    this.skid = layer('bandpass', 1200, 23)
    this.jet = layer('bandpass', 1800, 0.9)
    this.hit = layer('lowpass', 950, 5)

    // The engine cycle is two revolutions. Uneven pulses add exhaust harmonics below the firing frequency.
    const partials = Float32Array.of(0, .49, .91, .39, .78, .25, .37, .28, .6, .15, .18, .1, .46, .08, .2, .1, .44, 0, .06, 0, .2, 0, .1, 0, .22)
    this.motor = new OscillatorNode(ctx, { frequency: 8 })
    this.motor.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), partials))
    const exhaust = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 300, Q: -2 })
    const power = new GainNode(ctx, { gain: 0 })
    this.motor.connect(exhaust).connect(power).connect(this.drive)
    const delay = new DelayNode(ctx, { delayTime: 0.033 })
    exhaust.connect(delay).connect(new GainNode(ctx, { gain: 0.31 })).connect(power)
    this.tone = exhaust.frequency
    this.power = power.gain
    const flutter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 28 })
    noise.connect(flutter).connect(new GainNode(ctx, { gain: 2600 })).connect(this.motor.detune)
    const air = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 800 })
    const pulse = new GainNode(ctx, { gain: 0 })
    this.motor.connect(new GainNode(ctx, { gain: 3.4 })).connect(pulse.gain)
    noise.connect(air).connect(pulse).connect(power)
    this.motor.start()
  }

  mute(value) {
    this.muted = value
    if (this.ctx) this.master.gain.setTargetAtTime(value ? 0 : 0.5, this.ctx.currentTime, 0.015)
  }

  cue(name) {
    if (!this.ctx || this.muted || !cues[name]) return
    const ctx = this.ctx
    const [length, volume, ...notes] = cues[name]
    notes.forEach((frequency, i) => {
      const t = ctx.currentTime + i * 0.097
      const note = new OscillatorNode(ctx, { type: 'triangle', frequency })
      const level = new GainNode(ctx, { gain: 0 })
      level.gain.setValueAtTime(0, t)
      level.gain.linearRampToValueAtTime(volume, t + 0.006)
      level.gain.exponentialRampToValueAtTime(0.0001, t + length)
      note.connect(level).connect(this.master)
      note.start(t)
      note.stop(t + length)
    })
  }

  update(dt, car, input, running) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const set = (param, value, time = 0.055) => param.setTargetAtTime(value, t, time)
    if (this.running !== running) {
      set(this.drive.gain, running ? 1 : 0, 0.022)
      this.running = running
    }
    if (!running) return

    const { speed, drifting, boost, impact } = car
    const gas = speed < -0.3 ? input.brake : input.gas
    const { gear, rpm } = telemetry(speed, gas)
    const v = Math.min(1, Math.abs(speed) / 85)
    const upshift = this.gear > 0 && gear > this.gear && gas > 0
    this.gear = gear
    this.shift = upshift ? 0.1 : Math.max(0, (this.shift || 0) - dt)
    const load = this.shift ? 0 : gas
    set(this.motor.frequency, rpm / 120, 0.06)
    set(this.tone, 185 + rpm * (0.052 + 0.06 * load))
    set(this.power, 0.2 + 0.2 * load + 0.01 * boost, 0.025)
    set(this.road.pitch, 260 + v * 950)
    set(this.road.volume, v * 0.39)
    set(this.skid.pitch, 710 + 310 * drifting + 275 * v + 76 * Math.sin(25 * t))
    set(this.skid.volume, 1.75 * drifting * Math.min(1, v * 7))
    set(this.jet.pitch, 620 + 1600 * boost + 360 * v)
    set(this.jet.volume, 0.26 * boost, 0.085)
    if (impact > 0.06 || upshift) {
      set(this.hit.pitch, 115 + 685 * impact, 0.009)
      set(this.hit.volume, Math.max(impact * 1.3, upshift ? 0.42 : 0), 0.004)
    } else set(this.hit.volume, 0, 0.065)
  }
}
