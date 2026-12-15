import assert from 'node:assert/strict'
import test from 'node:test'
import { Race } from '../src/race.js'
import { track } from '../src/track.js'

const dt = 1 / 120
function hold(race, seconds, input) {
  for (let i = 0; i < seconds * 120; ++i) race.step(dt, input)
}

test('grid, steering, boost, drift recharge and recovery', () => {
  const race = new Race(track)
  const [p] = race.cars
  assert.equal(race.place, 6)
  hold(race, 1.5, { gas: 1, boost: 1 })
  assert.ok(p.speed > 30 && p.nitro < .7)
  const nitro = p.nitro
  hold(race, .5, { gas: 1, left: 1, drift: 1 })
  assert.ok(p.d < -1 && p.angle > .4 && p.drifting > .9 && p.nitro > nitro + .05)
  race.recover()
  assert.equal(p.angle, 0)
  assert.equal(p.d, 0)
  hold(race, .5, { gas: 1, right: 1 })
  assert.ok(p.d > 1 && p.angle < 0)
  hold(race, 3, { brake: 1 })
  assert.ok(p.speed < 0)
})

test('car contact across the lap line, wall impact and reset', () => {
  const race = new Race(track)
  const [p, ai] = race.cars
  p.speed = 40
  ai.s = track.length + 4.7
  ai.d = 0
  race.step(dt, {})
  assert.ok(p.impact > .5 && p.speed < 30 && ai.speed > 20)
  race.reset()
  assert.ok(race.time === 0 && race.cars[0].impact === 0)
  let hit = false
  for (let i = 0; i < 600; i++) {
    race.step(dt, { gas: 1, right: 1 })
    const car = race.cars[0]
    assert.ok(Math.abs(car.d) <= track.width - 1)
    if (car.d > 8 && car.impact > .3) hit = true
  }
  assert.ok(hit)
})

test('three laps with keyboard inputs, scoring, finish and restart', () => {
  const race = new Race(track)
  const [p] = race.cars
  while (!race.finished && race.time < 240) {
    const k = track.at(p.s + p.speed * .2).k
    const turn = k * p.speed * p.speed / 95 + p.d * .09 - p.heading * .8
    hold(race, .1, { gas: 1, left: turn > .4, right: turn < -.4, boost: Math.abs(k) < .002 })
  }
  assert.ok(race.finished)
  assert.equal(race.place, 1)
  assert.equal(race.lap, 3)
  assert.equal(race.lapTimes.length, 3)
  assert.equal(race.bestLap, Math.min(...race.lapTimes))
  assert.ok(Math.abs(race.lapTimes.reduce((a, b) => a + b) - race.time) < 1e-6)
  const finish = race.time
  hold(race, .5, { gas: 1 })
  assert.equal(race.time, finish)
  race.reset()
  assert.ok(!race.finished && race.lap === 1 && race.lapTimes.length === 0)
})
