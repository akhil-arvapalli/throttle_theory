import * as THREE from 'three'
import type { EngineMaterials } from './materials'
import { DIM, CYL_X, CYL_PHASE, FIRE_AT, wristY, slab, xCylinder } from './geometry'

const CYCLE = Math.PI * 4 // 720° — one full four-stroke cycle
const VALVE_LIFT = 0.085

/** Piston as a hollow shell with real ring grooves turned into its side. */
function pistonGeometry(): THREE.BufferGeometry {
  const r = DIM.BORE
  const g = r - 0.016 // groove floor
  const pts: [number, number][] = [
    [r - 0.02, -0.17],
    [r, -0.15],
    [r, 0.05],
    [g, 0.055], [g, 0.07], [r, 0.075],
    [r, 0.1],
    [g, 0.105], [g, 0.12], [r, 0.125],
    [r, 0.15],
    [g, 0.155], [g, 0.17], [r, 0.175],
    [r, DIM.CROWN - 0.008],
    [r - 0.01, DIM.CROWN],
    [0.12, DIM.CROWN],
    [0.1, DIM.CROWN - 0.012], // shallow valve-relief dish in the crown
    [0, DIM.CROWN - 0.012],
  ]
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 56)
}

/** Con-rod shank: tapered, wider at the big end. Hangs down from the wrist pin. */
function shankShape(): THREE.Shape {
  const top = -0.06
  const bottom = -DIM.L + 0.12
  const s = new THREE.Shape()
  s.moveTo(-0.045, top)
  s.lineTo(0.045, top)
  s.lineTo(0.075, bottom)
  s.lineTo(-0.075, bottom)
  s.closePath()
  return s
}

export interface Reciprocating {
  group: THREE.Group
  /**
   * Move everything to crank angle `theta`. `firing` (0–1) scales how hard the
   * cylinders light up — low while the starter is only turning the engine over.
   */
  update: (theta: number, dt: number, firing: number) => void
}

export function buildReciprocating(mat: EngineMaterials): Reciprocating {
  const group = new THREE.Group()

  const pistonGeo = pistonGeometry()
  const pistonMat = mat.alloy.clone()
  pistonMat.side = THREE.DoubleSide
  const ringGeo = new THREE.TorusGeometry(DIM.BORE - 0.006, 0.0075, 8, 56)
  ringGeo.rotateX(Math.PI / 2)
  const wristPinGeo = xCylinder(0.058, DIM.BORE * 1.7)

  const shankGeo = slab(shankShape(), 0.06, 0.01)
  const ribGeo = new THREE.BoxGeometry(0.066, DIM.L - 0.36, 0.03)
  const smallEndGeo = xCylinder(0.088, 0.1)
  const bigEndGeo = xCylinder(0.152, 0.13)
  const shellGeo = xCylinder(0.156, 0.03)
  const boltGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.2, 10)

  const valveHeadGeo = new THREE.CylinderGeometry(0.088, 0.06, 0.024, 28)
  const valveStemGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.34, 10)

  const glowMat = new THREE.SpriteMaterial({
    map: mat.glowTexture,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  })

  const cylinders = CYL_X.map((x, i) => {
    // piston
    const piston = new THREE.Group()
    piston.add(new THREE.Mesh(pistonGeo, pistonMat))
    for (const y of [0.0625, 0.1125, 0.1625]) {
      const ring = new THREE.Mesh(ringGeo, mat.ring)
      ring.position.y = y
      piston.add(ring)
    }
    piston.add(new THREE.Mesh(wristPinGeo, mat.steel))
    piston.position.x = x
    group.add(piston)

    // con-rod, pivoting on the wrist pin
    const rod = new THREE.Group()
    rod.add(new THREE.Mesh(shankGeo, mat.forged))
    const rib = new THREE.Mesh(ribGeo, mat.steel)
    rib.position.y = -DIM.L / 2 + 0.03
    rod.add(rib)
    rod.add(new THREE.Mesh(smallEndGeo, mat.forged))
    const bigEnd = new THREE.Mesh(bigEndGeo, mat.forged)
    bigEnd.position.y = -DIM.L
    rod.add(bigEnd)
    const shell = new THREE.Mesh(shellGeo, mat.amber)
    shell.position.y = -DIM.L
    rod.add(shell)
    for (const z of [-0.125, 0.125]) {
      const bolt = new THREE.Mesh(boltGeo, mat.steel)
      bolt.position.set(0, -DIM.L, z)
      rod.add(bolt)
    }
    rod.position.x = x
    group.add(rod)

    // valves: intake toward +z, exhaust toward -z
    const valves = [1, -1].map((side) => {
      const valve = new THREE.Group()
      const head = new THREE.Mesh(valveHeadGeo, mat.steel)
      const stem = new THREE.Mesh(valveStemGeo, mat.steel)
      stem.position.y = 0.18
      valve.add(head, stem)
      valve.position.set(x, DIM.DECK - 0.014, side * 0.115)
      group.add(valve)
      return valve
    })

    // combustion: a light that actually illuminates the metal, plus its glow
    const light = new THREE.PointLight(0xffa64a, 0, 2.6, 2)
    light.position.set(x, DIM.DECK - 0.1, 0)
    group.add(light)
    const glow = new THREE.Sprite(glowMat.clone())
    glow.position.set(x, DIM.DECK - 0.09, 0)
    glow.scale.setScalar(0.95)
    group.add(glow)

    return { piston, rod, intake: valves[0], exhaust: valves[1], light, glow, flash: 0, lastCycle: NaN, phase: CYL_PHASE[i], fireAt: FIRE_AT[i] }
  })

  const update = (theta: number, dt: number, firing: number) => {
    for (const c of cylinders) {
      const a = theta + c.phase
      const y = wristY(a)
      c.piston.position.y = y
      c.rod.position.y = y
      c.rod.rotation.x = Math.asin((-DIM.R * Math.sin(a)) / DIM.L)

      // position in this cylinder's own four-stroke cycle, 0 = the moment it fires
      const turns = (theta - c.fireAt) / CYCLE
      const cycle = Math.floor(turns)
      const pos = (turns - cycle) * CYCLE
      if (cycle !== c.lastCycle) {
        if (!Number.isNaN(c.lastCycle)) c.flash = 1
        c.lastCycle = cycle
      }
      c.flash *= Math.exp(-dt / 0.075)

      const lit = c.flash * firing
      c.light.intensity = lit * 9
      ;(c.glow.material as THREE.SpriteMaterial).opacity = Math.min(1, lit * 1.15)
      c.glow.scale.setScalar(0.7 + lit * 0.55)

      // exhaust valve opens through the exhaust stroke, intake through the intake stroke
      const lift = (from: number) => {
        const k = (pos - from) / Math.PI
        return k > 0 && k < 1 ? Math.sin(k * Math.PI) ** 2 * VALVE_LIFT : 0
      }
      c.exhaust.position.y = DIM.DECK - 0.014 - lift(Math.PI)
      c.intake.position.y = DIM.DECK - 0.014 - lift(Math.PI * 2)
    }
  }

  return { group, update }
}
