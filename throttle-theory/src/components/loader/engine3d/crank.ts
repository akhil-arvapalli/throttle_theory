import * as THREE from 'three'
import type { EngineMaterials } from './materials'
import { DIM, CYL_X, CYL_PHASE, xCylinder, slab } from './geometry'

/** One crank web: a boss around the pin, fanning out into a counterweight. */
function webShape(): THREE.Shape {
  const boss = 0.13
  const weight = 0.37
  const half = THREE.MathUtils.degToRad(62)
  const s = new THREE.Shape()
  s.moveTo(boss, DIM.R)
  s.absarc(0, DIM.R, boss, 0, Math.PI, false)
  s.lineTo(weight * Math.cos(-Math.PI / 2 - half), weight * Math.sin(-Math.PI / 2 - half))
  s.absarc(0, 0, weight, -Math.PI / 2 - half, -Math.PI / 2 + half, false)
  s.lineTo(boss, DIM.R)
  return s
}

/** Flywheel outline with a real ring gear and six lightening holes. */
function flywheelShape(): THREE.Shape {
  const teeth = 72
  const outer = 0.63
  const root = 0.595
  const s = new THREE.Shape()
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2
    const step = (Math.PI * 2) / teeth
    const pts: [number, number][] = [
      [root, a0],
      [outer, a0 + step * 0.18],
      [outer, a0 + step * 0.5],
      [root, a0 + step * 0.68],
    ]
    pts.forEach(([r, a], k) => {
      const x = r * Math.cos(a)
      const y = r * Math.sin(a)
      if (i === 0 && k === 0) s.moveTo(x, y)
      else s.lineTo(x, y)
    })
  }
  s.closePath()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6
    const hole = new THREE.Path()
    hole.absarc(0.4 * Math.cos(a), 0.4 * Math.sin(a), 0.075, 0, Math.PI * 2, true)
    s.holes.push(hole)
  }
  return s
}

/**
 * The whole rotating assembly as ONE group, turned about X by the crank angle:
 * five main journals, four throws with their webs and pins, the front pulley
 * and the flywheel.
 */
export function buildCrank(mat: EngineMaterials): THREE.Group {
  const crank = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(x, y, z)
    crank.add(mesh)
    return mesh
  }

  // main journals, one between every pair of throws and one at each end
  const journal = xCylinder(0.105, 0.26)
  for (let i = 0; i <= 4; i++) add(journal, mat.steel, (i - 2) * DIM.PITCH)

  // throws
  const web = slab(webShape(), 0.085)
  const pin = xCylinder(0.085, 0.32)
  CYL_X.forEach((x, i) => {
    const phase = CYL_PHASE[i]
    for (const side of [-1, 1]) {
      const w = add(web, mat.forged, x + side * 0.165)
      w.rotation.x = phase
    }
    add(pin, mat.steel, x, DIM.R * Math.cos(phase), DIM.R * Math.sin(phase))
  })

  // nose + front pulley
  add(xCylinder(0.07, 0.42), mat.steel, -2 * DIM.PITCH - 0.3)
  add(xCylinder(0.2, 0.13), mat.satin, -2 * DIM.PITCH - 0.42)
  add(xCylinder(0.225, 0.02), mat.steel, -2 * DIM.PITCH - 0.345)
  add(xCylinder(0.225, 0.02), mat.steel, -2 * DIM.PITCH - 0.495)
  add(xCylinder(0.06, 0.03, 6), mat.forged, -2 * DIM.PITCH - 0.52)

  // flywheel: toothed disc, bright friction face, hub, and an amber timing mark
  const flyX = 2 * DIM.PITCH + 0.26
  add(xCylinder(0.09, 0.2), mat.steel, flyX - 0.13)
  add(slab(flywheelShape(), 0.1, 0.008), mat.satin, flyX)
  const face = new THREE.RingGeometry(0.2, 0.33, 64)
  face.rotateY(Math.PI / 2)
  add(face, mat.steel, flyX + 0.052)
  add(xCylinder(0.14, 0.14), mat.forged, flyX + 0.02)
  add(new THREE.BoxGeometry(0.02, 0.07, 0.03), mat.amber, flyX + 0.055, 0.55, 0)

  return crank
}
