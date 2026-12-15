import * as T from 'three'

// One distance coordinate drives the road mesh, race physics and map.
const points = [
  [0,0,0], [0,0,-135], [-26,1,-226], [-170,5,-360],
  [-189,6,-462], [-105,5,-543], [47,1,-555], [178,0,-503],
  [294,1,-525], [412,3,-613], [532,5,-612], [612,4,-519],
  [591,1,-390], [518,1,-262], [514,6,-150], [514,11,0],
  [514,8,156], [477,3,270], [364,1,322], [227,2,292],
  [152,4,322], [77,3,369], [-34,2,363], [-92,1,288],
  [-67,0,208], [-9,0,141], [0,0,83]
].map(p => new T.Vector3(...p))

const path = new T.CatmullRomCurve3(points, true)
path.arcLengthDivisions = 5000
const length = path.getLength()
const N = Math.ceil(length)
const v = path.getSpacedPoints(N)
const wrap = i => ((i % N) + N) % N
const diff = (a,b) => Math.atan2(Math.sin(a-b),Math.cos(a-b))
const angles = v.map((p,i) => {
  const a = v[wrap(i-1)], b = v[wrap(i+1)]
  return Math.atan2(a.x-b.x, a.z-b.z)
})
const curv = v.map((p,i) => diff(angles[wrap(i+3)],angles[wrap(i-3)]) * N/(6*length))
export const track = {
  length, width: 10.5,
  at(s) {
    const n = wrap(s * N/length), i = Math.floor(n), t = n-i
    const a = v[i], b = v[i+1]
    return {x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t, z:a.z+(b.z-a.z)*t,
      yaw:angles[i]+diff(angles[i+1],angles[i])*t, k:curv[i]+(curv[i+1]-curv[i])*t}
  }
}

export function point(s, d=0, h=0) {
  const {x,y,z,yaw} = track.at(s)
  return new T.Vector3(x+d*Math.cos(yaw), y+h, z-d*Math.sin(yaw))
}
