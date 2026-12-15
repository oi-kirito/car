const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const approach = (x, target, step) => x + clamp(target - x, -step, step)
const names = ['YOU', 'ROSSI', 'CHEN', 'VEGA', 'YUKI', 'CRUZ']

// Distances are metres. s is unwrapped, d points right, positive yaw turns left.
function grid(name, id) {
  const lane = id % 2 ? -1 : 1
  return {
    name, id, s: id ? id * 7 + 1 : 0, d: id ? lane * 3.1 : 0,
    speed: 0, steer: 0, brake: 0, boost: 0, nitro: 1, drifting: 0, impact: 0,
    angle: 0, heading: 0, slip: 0, lateral: 0, bump: 0,
    lane, targetSpeed: 60, targetD: 0, think: id * .014
  }
}

function drive(c, input, k, dt) {
  const { gas = 0, brake = 0, left = 0, right = 0, drift = 0, boost = 0 } = input
  c.steer = approach(c.steer, left - right, dt * (left || right ? 6 : 9))
  c.brake = Math.max(brake, drift)
  if (!boost || c.nitro > .25) c.empty = false
  c.boost = boost && !brake && !drift && c.speed >= 0 && !c.empty ? 1 : 0

  // Brake to a stop before going into reverse. Boost also opens the throttle.
  let v = c.speed
  if (brake) v = v > 0 ? Math.max(0, v - 25 * brake * dt) : Math.max(-13, v - 6 * brake * dt)
  else if (v < 0) v = Math.min(0, v + (gas ? 22 : 5) * dt)
  else if (gas || c.boost) {
    v += (13 * Math.max(gas, c.boost) + 11 * c.boost - .00204 * v * v) * dt
  } else v = Math.max(0, v - (2.6 + .0014 * v * v) * dt)
  if (drift) v = approach(v, 0, dt * (Math.abs(c.steer) > .25 && gas ? 11 : 21))
  c.speed = Math.min(v, 98)

  const speed = Math.abs(v)
  const slide = drift * clamp((speed - 9) / 13, 0, 1) * Math.min(1, Math.abs(c.steer) * 2)
  c.drifting = approach(c.drifting, slide, dt * (slide ? 3 : 2.2))
  c.nitro = clamp(c.nitro + dt * (c.boost ? -.27 : .028 + .23 * c.drifting), 0, 1)
  if (!c.nitro) c.empty = true

  // Follow part of the road's curvature, limited by available lateral grip.
  // Keep the direction of travel separate from the body's drift angle.
  const turn = Math.min(.15 * speed, 1.35, 42 / Math.max(1, speed))
  const road = k * v / (1 + k * c.d)
  const assist = clamp(road * (.58 + .25 * Math.max(0, 1 - speed / 55)), -turn, turn)
  const yaw = c.steer * Math.sign(v) * turn * (1 + .2 * c.drifting)
  c.heading += dt * (yaw + assist - road - c.heading * (3.3 - .9 * c.drifting))
  c.heading = clamp(c.heading, -.65, .65)
  c.slip += dt * 7 * (c.steer * (.045 + .42 * c.drifting) * Math.min(1, speed / 15) - c.slip)
  c.angle = c.heading + c.slip
  c.lateral = -v * Math.sin(c.heading)
}

function gap(a, b, length) {
  const ds = b.s - a.s
  return ds - Math.round(ds / length) * length
}

function plan(c, cars, track) {
  const lead = c.s - cars[0].s
  const pace = 61 + 3 * c.id - clamp(lead / 65, -4, 5)
  let target = pace
  // Work back from each upcoming corner using braking distance v² / (2a).
  for (let distance = 0; distance <= 160; distance += 16) {
    const k = Math.abs(track.at(c.s + distance).k)
    target = Math.min(target, Math.sqrt((29 + 4.5 * c.id) / Math.max(k, .0001) + 32 * distance))
  }
  const bend = track.at(c.s + c.speed * .65).k
  let lane = c.s < 110 ? c.lane * 3.1 : c.lane * (2.1 + Math.sin(c.s / 78 + c.id)) - clamp(bend * 315, -4, 4)
  for (const other of cars) {
    if (other === c) continue
    const ahead = gap(c, other, track.length)
    if (ahead < -3 || ahead > 28 || Math.abs(lane - other.d) > 3) continue
    const side = other.d > track.width - 5 ? -1 : other.d < 5 - track.width ? 1 : Math.sign(c.d - other.d) || c.lane
    lane = other.d + 3.1 * side
    if (ahead > 0 && ahead < 11 && Math.abs(c.d - other.d) < 2.3) target = Math.min(target, other.speed)
  }
  c.targetD = clamp(lane, 2 - track.width, track.width - 2)
  c.targetSpeed = target
}

function pilot(c, cars, track, k, dt) {
  c.think -= dt
  if (c.think <= 0) {
    plan(c, cars, track)
    c.think += .1
  }
  c.brake = c.speed > c.targetSpeed + 1 ? 1 : 0
  const power = 9 + .53 * c.id - .00144 * c.speed * c.speed
  c.speed = approach(c.speed, c.targetSpeed, dt * (c.speed > c.targetSpeed ? 19 : power))
  const lateral = clamp((c.targetD - c.d) * 2, -4.6, 4.6) * Math.min(c.speed / 20, 1)
  c.lateral = approach(c.lateral, lateral, dt * 10)
  c.angle = c.heading = -Math.atan2(c.lateral, Math.max(c.speed, 1))
  c.steer = clamp(k * 35 + c.angle * 3, -1, 1)
}

function contact(a, b, length) {
  const ds = gap(a, b, length)
  if (Math.abs(ds) >= 4.6) return
  const dd = b.d - a.d
  const overlap = 2.04 + 1.15 * (Math.abs(a.angle) + Math.abs(b.angle)) - Math.abs(dd)
  if (overlap <= 0) return
  const front = 4.6 - Math.abs(ds)
  let hit
  if (front < overlap) {
    const sign = Math.sign(ds) || 1
    a.s -= sign * front / 2
    b.s += sign * front / 2
    hit = Math.max(0, sign * (a.speed - b.speed))
    a.speed -= sign * hit * .6
    b.speed += sign * hit * .6
  } else {
    const sign = Math.sign(dd) || 1
    a.d -= sign * overlap / 2
    b.d += sign * overlap / 2
    hit = Math.max(0, sign * (a.lateral + a.bump - b.lateral - b.bump))
    a.bump -= sign * hit * .65
    b.bump += sign * hit * .65
  }
  const impact = Math.min(1, hit / 14)
  a.impact = Math.max(a.impact, impact)
  b.impact = Math.max(b.impact, impact)
}

function wall(c, width, dt) {
  const limit = width - 1.03 - 1.45 * Math.abs(Math.sin(c.angle))
  if (Math.abs(c.d) <= limit) return
  const side = Math.sign(c.d)
  c.d = side * limit
  const hit = Math.max(0, (c.lateral + c.bump) * side)
  c.speed = approach(c.speed, 0, hit * 1.08 + Math.abs(c.speed) * dt * .52)
  c.impact = Math.max(c.impact, Math.min(1, hit / 12))
  c.bump = -side * hit * .42
  c.heading *= -.24
  c.lateral *= -.24
}

export class Race {
  constructor(track, laps = 3) {
    this.track = track
    this.laps = laps
    this.reset()
  }

  reset() {
    this.cars = names.map(grid)
    this.time = this.lapTime = this.bestLap = this.lapStart = 0
    this.lapTimes = []
    this.lap = 1
    this.place = this.cars.length
    this.finished = false
  }

  recover() {
    if (this.finished) return
    const [p] = this.cars
    const free = [0, -3, 3, -6, 6].find(d => this.cars.every(c =>
      c === p || Math.abs(gap(p, c, this.track.length)) > 5 || Math.abs(c.d - d) > 2.4))
    p.d = free ?? 0
    p.angle = p.heading = p.slip = p.steer = p.lateral = p.bump = p.drifting = p.impact = 0
    p.speed = clamp(p.speed, 0, 25)
  }

  step(dt, input) {
    if (this.finished) return
    const { cars, track } = this
    const [p] = cars
    const start = p.s
    for (const c of cars) {
      const { k } = track.at(c.s)
      c.impact = Math.max(0, c.impact - dt * 3.5)
      c.bump *= 1 - dt * 5
      if (c === p) drive(c, input, k, dt)
      else pilot(c, cars, track, k, dt)
      c.s += dt * c.speed * Math.cos(c.heading) / (1 + c.d * k)
      c.d += dt * (c.lateral + c.bump)
    }
    for (let i = 0; i < cars.length; ++i) {
      for (let j = i + 1; j < cars.length; ++j) contact(cars[i], cars[j], track.length)
      wall(cars[i], track.width, dt)
    }
    this.place = 1
    for (const c of cars) if (c.s > p.s) ++this.place
    this.time += dt
    this.lapTime = this.time - this.lapStart
    const finish = this.lap * track.length
    if (p.s >= finish) {
      const across = this.time - dt * (p.s - finish) / (p.s - start)
      this.lapTimes.push(across - this.lapStart)
      this.bestLap = Math.min(...this.lapTimes)
      if (this.lap === this.laps) {
        this.finished = true
        this.time = across
        this.lapTime = across - this.lapStart
      } else {
        this.lap++
        this.lapStart = across
        this.lapTime = this.time - across
      }
    }
  }
}
