import * as THREE from 'three'
import type { EngineMaterials } from './materials'
import { DIM, CYL_X, xCylinder } from './geometry'

const LEN = 3.0 // block length along the crank
const LINER_FROM = 0.5
const HEAD_Y = DIM.DECK

/** Flat plate in the XZ plane with a hole for every bore. */
function deckPlate(depth: number, holeRadius: number, width = 0.8): THREE.BufferGeometry {
  const hx = LEN / 2
  const hz = width / 2
  const r = 0.07
  const s = new THREE.Shape()
  s.moveTo(-hx + r, -hz)
  s.lineTo(hx - r, -hz)
  s.absarc(hx - r, -hz + r, r, -Math.PI / 2, 0, false)
  s.lineTo(hx, hz - r)
  s.absarc(hx - r, hz - r, r, 0, Math.PI / 2, false)
  s.lineTo(-hx + r, hz)
  s.absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI, false)
  s.lineTo(-hx, -hz + r)
  s.absarc(-hx + r, -hz + r, r, Math.PI, Math.PI * 1.5, false)
  if (holeRadius > 0) {
    for (const x of CYL_X) {
      const hole = new THREE.Path()
      hole.absarc(x, 0, holeRadius, 0, Math.PI * 2, true)
      s.holes.push(hole)
    }
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 40 })
  g.rotateX(Math.PI / 2) // shape y → world z, extrusion hangs downward from y = 0
  return g
}

const tube = (points: [number, number, number][], radius: number) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    36,
    radius,
    14,
    false
  )

/**
 * The rear half of the cylinder block, cut on the crank's centre plane — the
 * way a display cutaway is sectioned. Outline is drawn looking down (x across,
 * z toward the back) with a semicircular notch where each bore was halved,
 * then extruded up to the deck.
 */
function sectionedBlock(height: number): THREE.BufferGeometry {
  const hx = LEN / 2
  const back = 0.44
  const r = DIM.BORE + 0.022
  const s = new THREE.Shape()
  s.moveTo(-hx, 0)
  for (const x of CYL_X) {
    s.lineTo(x - r, 0)
    s.absarc(x, 0, r, Math.PI, 0, true) // bites into the block (toward +y of the shape)
  }
  s.lineTo(hx, 0)
  s.lineTo(hx, back)
  s.lineTo(-hx, back)
  s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false, curveSegments: 36 })
  g.rotateX(-Math.PI / 2) // shape y → world -z (the back), extrusion → world +y
  return g
}

export interface StaticParts {
  group: THREE.Group
  dispose: () => void
}

/** Everything that does not move: liners, block skeleton, head, manifolds, floor. */
export function buildBlock(mat: EngineMaterials): StaticParts {
  const group = new THREE.Group()
  const extra: { dispose: () => void }[] = []
  const add = (geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }

  // ── glass liners with steel rims ─────────────────────────────────────
  const linerH = HEAD_Y - LINER_FROM
  const liner = new THREE.CylinderGeometry(DIM.BORE + 0.014, DIM.BORE + 0.014, linerH, 56, 1, true)
  const rim = new THREE.TorusGeometry(DIM.BORE + 0.02, 0.012, 10, 56)
  rim.rotateX(Math.PI / 2)
  for (const x of CYL_X) {
    const glass = add(liner, mat.glass, x, LINER_FROM + linerH / 2)
    glass.renderOrder = 2 // after the opaque parts inside it
    add(rim, mat.steel, x, LINER_FROM + 0.012)
    add(rim, mat.steel, x, HEAD_Y - 0.012)
  }

  // ── block: sectioned upper half, crankcase wall, bulkheads, caps, sump ──
  add(sectionedBlock(linerH), mat.cast, 0, LINER_FROM)
  add(deckPlate(0.07, DIM.BORE + 0.02), mat.cast, 0, LINER_FROM)
  add(new THREE.BoxGeometry(LEN, 1.0, 0.05), mat.cast, 0, -0.03, -0.415)
  const bulkhead = new THREE.BoxGeometry(0.045, 0.56, 0.56)
  const cap = new THREE.BoxGeometry(0.15, 0.3, 0.46)
  const capBolt = new THREE.CylinderGeometry(0.026, 0.026, 0.05, 6)
  for (let i = 0; i <= 4; i++) {
    const x = (i - 2) * DIM.PITCH
    add(bulkhead, mat.cast, x, 0.15)
    add(cap, mat.cast, x, -0.14)
    for (const z of [-0.17, 0.17]) add(capBolt, mat.steel, x, -0.31, z)
  }
  add(new THREE.BoxGeometry(LEN - 0.1, 0.17, 0.66), mat.satin, 0, -0.57)
  add(new THREE.BoxGeometry(LEN, 0.035, 0.84), mat.cast, 0, -0.47, -0.02)
  const sumpRib = new THREE.BoxGeometry(0.03, 0.15, 0.69)
  for (let i = -8; i <= 8; i++) add(sumpRib, mat.cast, i * 0.17, -0.575)

  // ── head, rocker cover, plugs ────────────────────────────────────────
  add(deckPlate(0.06, 0), mat.cast, 0, HEAD_Y + 0.06)
  add(new THREE.BoxGeometry(LEN, 0.24, 0.78), mat.cast, 0, HEAD_Y + 0.18)
  add(new THREE.BoxGeometry(LEN - 0.16, 0.13, 0.5), mat.satin, 0, HEAD_Y + 0.365)
  add(new THREE.BoxGeometry(LEN - 0.5, 0.012, 0.06), mat.amber, 0, HEAD_Y + 0.436, 0.17)
  const fin = new THREE.BoxGeometry(0.03, 0.03, 0.44)
  for (let i = -8; i <= 8; i++) {
    if (Math.abs(i % 4) === 2) continue // leave room for the plug wells
    add(fin, mat.cast, i * (DIM.PITCH / 4), HEAD_Y + 0.44)
  }
  const plugBody = new THREE.CylinderGeometry(0.035, 0.035, 0.16, 16)
  const plugHex = new THREE.CylinderGeometry(0.055, 0.055, 0.045, 6)
  const plugTip = new THREE.CylinderGeometry(0.022, 0.022, 0.05, 12)
  for (const x of CYL_X) {
    add(plugHex, mat.steel, x, HEAD_Y + 0.45)
    add(plugBody, mat.ceramic, x, HEAD_Y + 0.55)
    add(plugTip, mat.amber, x, HEAD_Y + 0.655)
  }

  // ── timing drive on the nose: cam pulley and a belt down to the crank ──
  const beltX = -LEN / 2 - 0.1
  const camY = HEAD_Y + 0.2
  add(xCylinder(0.24, 0.07), mat.satin, beltX, camY)
  add(xCylinder(0.09, 0.09), mat.steel, beltX, camY)
  add(xCylinder(0.11, 0.07), mat.satin, beltX, 0)
  const loop: [number, number, number][] = []
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2
    // a stadium: wrapped round the big cam pulley at the top, the small one below
    const top = Math.sin(a) > 0
    const r = top ? 0.25 : 0.12
    loop.push([beltX, (top ? camY : 0) + Math.sin(a) * r, Math.cos(a) * r])
  }
  const beltCurve = new THREE.CatmullRomCurve3(
    loop.map((p) => new THREE.Vector3(...p)),
    true
  )
  const beltGeo = new THREE.TubeGeometry(beltCurve, 120, 0.016, 6, true)
  beltGeo.scale(2.2, 1, 1) // flatten the round tube into a wide belt
  beltGeo.translate(beltX - beltX * 2.2, 0, 0)
  add(beltGeo, mat.ring)

  // ── intake: a log plenum tucked against the head, a short runner per port ──
  const PLENUM_Y = HEAD_Y + 0.5
  const PLENUM_Z = 0.56
  for (const x of CYL_X) {
    add(
      tube(
        [
          [x, HEAD_Y + 0.2, 0.37],
          [x, HEAD_Y + 0.27, 0.47],
          [x, PLENUM_Y - 0.06, PLENUM_Z - 0.02],
        ],
        0.07
      ),
      mat.alloy
    )
  }
  const plenum = new THREE.CapsuleGeometry(0.135, LEN - 0.62, 10, 28)
  plenum.rotateZ(Math.PI / 2)
  add(plenum, mat.satin, 0, PLENUM_Y, PLENUM_Z)
  add(new THREE.BoxGeometry(LEN - 1.1, 0.012, 0.05), mat.amber, 0, PLENUM_Y + 0.136, PLENUM_Z)
  // throttle body, on the flywheel end where the turbo's charge pipe arrives
  add(xCylinder(0.1, 0.24), mat.alloy, LEN / 2 - 0.1, PLENUM_Y, PLENUM_Z)
  add(xCylinder(0.112, 0.03), mat.steel, LEN / 2 - 0.02, PLENUM_Y, PLENUM_Z)

  // ── x-ray outline of the block the cutaway removed ───────────────────
  const ghostBox = new THREE.BoxGeometry(LEN, HEAD_Y - LINER_FROM + 0.02, 0.44)
  const edges = new THREE.EdgesGeometry(ghostBox)
  const lineMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.16 })
  const ghost = new THREE.LineSegments(edges, lineMat)
  ghost.position.set(0, LINER_FROM + (HEAD_Y - LINER_FROM) / 2, 0.22)
  group.add(ghost)
  extra.push(ghostBox, edges, lineMat)

  // ── floor: a soft pool of shadow, no visible edge ────────────────────
  // Shadow-only: the floor itself is invisible, so there is no lit disc and no
  // hard edge — just the engine's own shadow grounding it on the page.
  const floorMat = new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.6, depthWrite: false })
  const floorGeo = new THREE.PlaneGeometry(11, 8)
  const floor = new THREE.Mesh(floorGeo, floorMat)
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.68
  floor.renderOrder = -1
  floor.receiveShadow = true
  group.add(floor)
  extra.push(floorMat, floorGeo)

  group.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (mesh.isMesh && mesh !== floor && mesh.material !== mat.glass) {
      mesh.castShadow = true
      mesh.receiveShadow = true
    }
  })

  return { group, dispose: () => extra.forEach((e) => e.dispose()) }
}
