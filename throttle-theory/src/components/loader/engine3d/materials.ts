import * as THREE from 'three'

/**
 * Every surface in the 3D engine. Physically based, lit by an environment map,
 * so the metal reads as metal because it reflects a room — not because a
 * gradient was painted onto it.
 */
export interface EngineMaterials {
  /** Machined steel: crank journals, pins, valves. */
  steel: THREE.MeshStandardMaterial
  /** Forged, darker steel: crank webs, con-rods. */
  forged: THREE.MeshStandardMaterial
  /** Bright aluminium: pistons. */
  alloy: THREE.MeshStandardMaterial
  /** Dark piston rings and bearing shells. */
  ring: THREE.MeshStandardMaterial
  /** Cast, near-black: block, head, sump. */
  cast: THREE.MeshStandardMaterial
  /** Satin black: covers and the flywheel face. */
  satin: THREE.MeshStandardMaterial
  /** Glass cylinder liners — you see the pistons through them. */
  glass: THREE.MeshPhysicalMaterial
  /** Exhaust headers; emissive is driven by load so they glow as it revs. */
  header: THREE.MeshStandardMaterial
  /** Brand amber accents. */
  amber: THREE.MeshStandardMaterial
  /** Spark-plug ceramic. */
  ceramic: THREE.MeshStandardMaterial
  /** Additive glow sprite used for combustion flashes. */
  glowTexture: THREE.Texture
  dispose: () => void
}

/** Soft radial falloff, drawn once on a canvas — no image asset to fetch. */
function makeGlowTexture(): THREE.Texture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,246,216,1)')
    g.addColorStop(0.25, 'rgba(255,190,90,0.75)')
    g.addColorStop(0.6, 'rgba(245,120,20,0.22)')
    g.addColorStop(1, 'rgba(245,120,20,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

export function createMaterials(): EngineMaterials {
  const steel = new THREE.MeshStandardMaterial({ color: 0xd9d6cc, metalness: 1, roughness: 0.18 })
  const forged = new THREE.MeshStandardMaterial({ color: 0x8b8880, metalness: 1, roughness: 0.42 })
  const alloy = new THREE.MeshStandardMaterial({ color: 0xe9e6dc, metalness: 1, roughness: 0.3 })
  const ring = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, metalness: 0.9, roughness: 0.45 })
  const cast = new THREE.MeshStandardMaterial({
    color: 0x0c0c0e,
    metalness: 0.25,
    roughness: 0.78,
    envMapIntensity: 0.22,
  })
  const satin = new THREE.MeshStandardMaterial({ color: 0x0e0e10, metalness: 0.7, roughness: 0.38 })
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xcfe6ff,
    metalness: 0,
    roughness: 0.04,
    transparent: true,
    opacity: 0.13,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 1.6,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  })
  const header = new THREE.MeshStandardMaterial({
    color: 0x4a403a,
    metalness: 1,
    roughness: 0.42,
    emissive: new THREE.Color(0xff3c0a),
    emissiveIntensity: 0,
  })
  const amber = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.6,
    roughness: 0.35,
    emissive: new THREE.Color(0xf59e0b),
    emissiveIntensity: 0.55,
  })
  const ceramic = new THREE.MeshStandardMaterial({ color: 0xf2efe6, metalness: 0, roughness: 0.35 })
  const glowTexture = makeGlowTexture()

  const all = [steel, forged, alloy, ring, cast, satin, glass, header, amber, ceramic]
  return {
    steel,
    forged,
    alloy,
    ring,
    cast,
    satin,
    glass,
    header,
    amber,
    ceramic,
    glowTexture,
    dispose: () => {
      all.forEach((m) => m.dispose())
      glowTexture.dispose()
    },
  }
}
