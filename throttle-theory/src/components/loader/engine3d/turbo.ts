import * as THREE from 'three'
import type { EngineMaterials } from './materials'
import { DIM, CYL_X } from './geometry'

const HEAD_Y = DIM.DECK

/**
 * Turbo position: hung off the flywheel end of the head, shaft pointing
 * front-to-back, so the cold side — and the compressor wheel spinning inside
 * its open inlet — faces the camera.
 */
const T = { x: 1.98, y: HEAD_Y + 0.12, hot: -0.34, cold: 0.2 }

const tube = (points: [number, number, number][], radius: number, segments = 48) =>
  new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
    segments,
    radius,
    16,
    false
  )

/** A cylinder whose axis runs front-to-back (Z), like the turbo's shaft. */
const zCylinder = (r1: number, r2: number, length: number, segments = 36) => {
  const g = new THREE.CylinderGeometry(r1, r2, length, segments)
  g.rotateX(Math.PI / 2)
  return g
}

export interface Turbo {
  group: THREE.Group
  /** Spin the compressor with boost; `blip` lights the exhaust flame. */
  update: (dt: number, boost: number, blip: boolean, t: number) => void
}

/**
 * The breathing side of the engine, as one connected path you can follow:
 * exhaust ports → manifold → turbine → downpipe → tailpipe, and
 * open inlet → compressor → charge pipe → throttle body.
 */
export function buildTurbo(mat: EngineMaterials): Turbo {
  const group = new THREE.Group()
  const add = (geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, material)
    mesh.position.set(x, y, z)
    group.add(mesh)
    return mesh
  }

  // ── exhaust manifold: a stub from every port into one log, into the turbine ──
  for (const x of CYL_X) {
    add(
      tube(
        [
          [x, HEAD_Y + 0.17, -0.38],
          [x + 0.02, HEAD_Y + 0.16, -0.52],
          [x + 0.14, HEAD_Y + 0.14, -0.63],
        ],
        0.06,
        20
      ),
      mat.header
    )
  }
  add(
    tube(
      [
        [-0.95, HEAD_Y + 0.14, -0.63],
        [0.6, HEAD_Y + 0.14, -0.64],
        [1.6, HEAD_Y + 0.14, -0.62],
        [T.x - 0.16, T.y + 0.1, T.hot - 0.04],
        [T.x - 0.02, T.y + 0.19, T.hot],
      ],
      0.085
    ),
    mat.header
  )

  // ── turbine (hot side): volute, body, outlet flange ──────────────────
  add(new THREE.TorusGeometry(0.2, 0.1, 20, 48), mat.header, T.x, T.y, T.hot)
  add(zCylinder(0.2, 0.2, 0.13), mat.header, T.x, T.y, T.hot)
  add(zCylinder(0.12, 0.13, 0.12), mat.header, T.x, T.y, T.hot - 0.12)

  // ── centre cartridge, with its oil feed ──────────────────────────────
  add(zCylinder(0.1, 0.1, T.cold - T.hot), mat.forged, T.x, T.y, (T.cold + T.hot) / 2)
  add(zCylinder(0.13, 0.13, 0.05), mat.steel, T.x, T.y, (T.cold + T.hot) / 2)
  add(
    tube(
      [
        [T.x, T.y + 0.1, (T.cold + T.hot) / 2],
        [T.x - 0.05, T.y + 0.3, -0.12],
        [T.x - 0.35, T.y + 0.32, -0.2],
        [LEN_END, HEAD_Y + 0.2, -0.2],
      ],
      0.014,
      24
    ),
    mat.steel
  )

  // ── wastegate actuator and rod ───────────────────────────────────────
  add(zCylinder(0.075, 0.075, 0.1), mat.satin, T.x + 0.27, T.y + 0.24, -0.02)
  add(zCylinder(0.085, 0.085, 0.02), mat.amber, T.x + 0.27, T.y + 0.24, -0.02)
  add(zCylinder(0.01, 0.01, 0.3, 8), mat.steel, T.x + 0.27, T.y + 0.24, -0.2)

  // ── compressor (cold side): volute, backplate, open bellmouth inlet ──
  add(new THREE.TorusGeometry(0.215, 0.088, 20, 48), mat.alloy, T.x, T.y, T.cold)
  add(zCylinder(0.22, 0.22, 0.05), mat.alloy, T.x, T.y, T.cold - 0.07)
  const mouthProfile: [number, number][] = [
    [0.155, 0],
    [0.155, 0.1],
    [0.17, 0.17],
    [0.205, 0.215],
    [0.25, 0.232],
    [0.262, 0.222],
  ]
  const mouth = new THREE.LatheGeometry(mouthProfile.map(([r, y]) => new THREE.Vector2(r, y)), 56)
  mouth.rotateX(Math.PI / 2) // lathe axis (y) → the turbo's shaft (z)
  const mouthMat = mat.alloy.clone()
  mouthMat.side = THREE.DoubleSide
  add(mouth, mouthMat, T.x, T.y, T.cold + 0.02)

  // ── the compressor wheel: the one part of the turbo that visibly lives ──
  const wheel = new THREE.Group()
  wheel.position.set(T.x, T.y, T.cold + 0.08)
  const hub = new THREE.ConeGeometry(0.062, 0.17, 24)
  hub.rotateX(Math.PI / 2)
  wheel.add(new THREE.Mesh(hub, mat.steel))
  const blade = new THREE.BoxGeometry(0.012, 0.1, 0.11)
  for (let i = 0; i < 10; i++) {
    const arm = new THREE.Group()
    arm.rotation.z = (i / 10) * Math.PI * 2
    const b = new THREE.Mesh(blade, mat.steel)
    b.position.set(0, 0.092, -0.02)
    b.rotation.y = 0.62 // swept back, like a real inducer
    b.rotation.x = -0.18
    arm.add(b)
    wheel.add(arm)
  }
  const nut = zCylinder(0.022, 0.022, 0.03, 6)
  const nutMesh = new THREE.Mesh(nut, mat.amber)
  nutMesh.position.z = 0.09
  wheel.add(nutMesh)
  group.add(wheel)

  // ── charge pipe: compressor outlet up and over to the throttle body ──
  add(
    tube(
      [
        [T.x - 0.02, T.y + 0.27, T.cold],
        [T.x - 0.06, T.y + 0.46, T.cold + 0.08],
        [T.x - 0.22, HEAD_Y + 0.52, 0.46],
        [1.52, HEAD_Y + 0.5, 0.56],
      ],
      0.072,
      36
    ),
    mat.alloy
  )
  // silicone coupler and its two clamps
  const coupler = new THREE.CylinderGeometry(0.086, 0.086, 0.16, 28)
  coupler.rotateZ(Math.PI / 2)
  add(coupler, mat.satin, 1.56, HEAD_Y + 0.5, 0.56)
  const clamp = new THREE.TorusGeometry(0.088, 0.008, 8, 28)
  clamp.rotateY(Math.PI / 2)
  add(clamp, mat.steel, 1.5, HEAD_Y + 0.5, 0.56)
  add(clamp, mat.steel, 1.62, HEAD_Y + 0.5, 0.56)

  // ── exhaust: a short upswept stack straight off the turbine ──────────
  // (It used to be a long downpipe looping round to the front, which read as
  // a hose hanging off the engine. A dump stack is what a built turbo motor
  // on a stand actually wears, and it keeps the whole thing compact.)
  const stackTop: [number, number, number] = [T.x + 0.17, T.y + 0.7, T.hot - 0.5]
  add(
    tube(
      [
        [T.x, T.y, T.hot - 0.16],
        [T.x + 0.02, T.y + 0.03, T.hot - 0.34],
        [T.x + 0.1, T.y + 0.32, T.hot - 0.48],
        stackTop,
      ],
      0.105,
      40
    ),
    mat.steel
  )
  const lip = new THREE.TorusGeometry(0.108, 0.012, 10, 36)
  lip.rotateX(Math.PI / 2)
  lip.rotateZ(-0.18)
  add(lip, mat.steel, ...stackTop)

  // ── exhaust flame on the throttle blip ───────────────────────────────
  const flameMat = new THREE.SpriteMaterial({
    map: mat.glowTexture,
    color: 0xffb060,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0,
  })
  const flame = new THREE.Sprite(flameMat)
  flame.position.set(stackTop[0] + 0.04, stackTop[1] + 0.24, stackTop[2])
  group.add(flame)
  const coreMat = flameMat.clone()
  coreMat.color.set(0xbfd8ff)
  const core = new THREE.Sprite(coreMat)
  core.position.set(stackTop[0] + 0.02, stackTop[1] + 0.1, stackTop[2])
  group.add(core)
  const flameLight = new THREE.PointLight(0xff8a3a, 0, 3, 2)
  flameLight.position.set(stackTop[0], stackTop[1] + 0.3, stackTop[2] + 0.2)
  group.add(flameLight)

  let burn = 0
  let spin = 0

  const update = (dt: number, boost: number, blip: boolean, t: number) => {
    // idles lazily, screams on boost
    spin += (5 + boost * boost * 150) * dt
    wheel.rotation.z = -spin

    // the flame catches fast and dies slower, and flickers while it burns
    const want = blip ? 1 : 0
    burn += (want - burn) * Math.min(1, dt * (blip ? 14 : 5))
    const flicker = 0.72 + 0.28 * Math.sin(t * 61) * Math.sin(t * 37)
    const lit = burn * flicker
    flameMat.opacity = Math.min(1, lit)
    flame.scale.set(0.34 + lit * 0.22, 0.5 + lit * 0.5, 1) // taller than wide: it licks upward
    coreMat.opacity = Math.min(1, lit * 0.9)
    core.scale.setScalar(0.2 + lit * 0.16)
    flameLight.intensity = lit * 4
  }

  return { group, update }
}

/** Flywheel-end face of the head — where the turbo's oil line lands. */
const LEN_END = 1.5
