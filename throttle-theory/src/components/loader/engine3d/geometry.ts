import * as THREE from 'three'

/**
 * Engine dimensions, in scene units. The crank radius and rod length keep the
 * same 28 : 96 ratio as the 2D loader's slider-crank, so the piston motion is
 * the same real kinematics — only now there are four of them.
 */
export const DIM = {
  /** Crank throw radius. */
  R: 0.28,
  /** Con-rod length, pin centre to pin centre. */
  L: 0.96,
  /** Bore radius (piston). */
  BORE: 0.27,
  /** Distance between cylinder centres, along the crank (X). */
  PITCH: 0.66,
  /** Piston crown height above the wrist pin. */
  CROWN: 0.2,
  /** Top of the block / underside of the head. */
  DECK: 1.5,
} as const

/** Cylinder centres along X, cylinder 1 first. */
export const CYL_X = [-1.5, -0.5, 0.5, 1.5].map((n) => n * DIM.PITCH)

/** Crank-throw phase per cylinder: a flat-plane inline four (1 & 4 up, 2 & 3 down). */
export const CYL_PHASE = [0, Math.PI, Math.PI, 0]

/**
 * Where in the 720° cycle each cylinder fires. Firing order 1-3-4-2, each
 * landing exactly on that cylinder's top dead centre.
 */
export const FIRE_AT = [0, 3 * Math.PI, Math.PI, 2 * Math.PI]

/** Wrist-pin height for a crank angle `a` (0 = top dead centre). */
export const wristY = (a: number): number => {
  const s = DIM.R * Math.sin(a)
  return DIM.R * Math.cos(a) + Math.sqrt(DIM.L * DIM.L - s * s)
}

/** A cylinder lying along X (three's cylinders stand along Y by default). */
export function xCylinder(radius: number, length: number, segments = 40): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, length, segments)
  g.rotateZ(Math.PI / 2)
  return g
}

/**
 * Extrude a 2D outline drawn in the (z, y) plane into a slab of `thickness`
 * along X, centred on x = 0. Used for everything flat-and-machined: crank
 * webs, the flywheel, con-rod shanks.
 */
export function slab(shape: THREE.Shape, thickness: number, bevel = 0.012): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 28,
  })
  // Extrusion runs along +Z from the shape's XY plane. Re-map so the shape's
  // x → world z, shape's y → world y, and depth → world x, then centre it.
  g.translate(0, 0, -(thickness - bevel * 2) / 2)
  g.rotateY(Math.PI / 2)
  return g
}
