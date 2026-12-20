import { useEffect, useImperativeHandle, useRef } from 'react'
import type { Ref } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { createMaterials } from './materials'
import { buildCrank } from './crank'
import { buildReciprocating } from './reciprocating'
import { buildBlock } from './block'
import { buildTurbo } from './turbo'
import { REDLINE } from '../sliderCrank'
import type { Phase } from '../sliderCrank'
import './engine3d.css'

/** What the loader's integrator hands over every frame. */
export interface EngineFrame {
  /** Crank angle in radians — the same integrator value the 2D engine used. */
  theta: number
  rpm: number
  dt: number
  /** Seconds since the loader started; drives the camera drift. */
  t: number
  /** 0–1 turbo boost; heats the exhaust headers. */
  boost: number
  /** 0–1 one-shot jolt (the catch, the blip) on top of the running tremble. */
  shake: number
  phase: Phase
}

export interface Engine3DHandle {
  /** Pose the engine and draw one frame. Called from the loader's single rAF. */
  frame: (f: EngineFrame) => void
}

interface Props {
  /** First frame is on screen. */
  onReady: () => void
  /** WebGL is unavailable or the context was lost — fall back to the 2D engine. */
  onError: () => void
  ref?: Ref<Engine3DHandle>
}

/** Middle of the engine, floor to plug tips. */
const CENTRE_Y = 0.72
/** Vertical field of view, degrees. Narrow, like a long lens — less distortion. */
const FOV = 30
/** Engine extents the framing has to contain. */
const SPAN = { length: 4.7, depth: 2.2, height: 3.6 }
/** The turbo and tailpipe hang off the flywheel end, so the middle sits right of the crank's. */
const CENTRE_X = 0.2
/**
 * The canvas is the whole loader, but the chrome is laid over it. On a wide
 * screen the wordmark owns the top and the tach / boot log sit in the bottom
 * CORNERS, so the engine can run most of the height through the middle. On a
 * phone the tach spans the bottom, so the engine is framed smaller and higher.
 * `height` / `width` are the share of the canvas it may fill; `lift` is how
 * far above the middle of the screen it is centred.
 */
const FRAME_WIDE = { height: 0.6, width: 0.62, lift: 0.015 }
const FRAME_TALL = { height: 0.4, width: 0.94, lift: 0.1 }

/**
 * A real inline-four, modelled from primitives and lit with a physically based
 * environment: glass liners, pistons on a turning crank, valves opening on
 * their strokes, and each cylinder lighting the metal around it as it fires in
 * order (1-3-4-2).
 *
 * It owns no animation loop. The loader already has exactly one rAF that owns
 * rpm and crank angle; this just poses the model for the frame it is given, so
 * the picture, the tach and the sound still cannot disagree.
 */
export default function Engine3D({ onReady, onError, ref }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const frameRef = useRef<(f: EngineFrame) => void>(() => {})

  useImperativeHandle(ref, () => ({ frame: (f) => frameRef.current(f) }), [])

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      onError()
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const roomScene = new RoomEnvironment()
    const env = pmrem.fromScene(roomScene, 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.42

    // Three lights with three jobs: warm key from the front, cool rim from
    // behind to cut the silhouette out of the dark, amber glow from below.
    const key = new THREE.DirectionalLight(0xffdcb0, 2.6)
    key.position.set(2.2, 5.5, 4)
    key.castShadow = true
    key.shadow.mapSize.set(2048, 2048)
    key.shadow.bias = -0.0005
    key.shadow.normalBias = 0.02
    const sc = key.shadow.camera
    sc.left = -3.4
    sc.right = 3.4
    sc.top = 3.4
    sc.bottom = -3.4
    sc.near = 1
    sc.far = 16
    const rim = new THREE.DirectionalLight(0xdfe6ff, 1.2)
    rim.position.set(-4, 0.9, -5)
    const under = new THREE.PointLight(0xf59e0b, 7, 7, 2)
    under.position.set(0.4, -0.3, 1.9)
    scene.add(key, rim, under)

    const mat = createMaterials()
    const crank = buildCrank(mat)
    const moving = buildReciprocating(mat)
    const block = buildBlock(mat)
    const turbo = buildTurbo(mat)
    scene.add(crank, moving.group, block.group, turbo.group)
    for (const part of [crank, moving.group, turbo.group]) {
      part.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.isMesh) {
          mesh.castShadow = true
          mesh.receiveShadow = true
        }
      })
    }

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80)
    const TAN = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    const target = new THREE.Vector3()
    let distance = 8
    let baseAzimuth = 0.6
    let frame = FRAME_WIDE

    const fit = () => {
      const w = Math.max(1, wrap.clientWidth)
      const h = Math.max(1, wrap.clientHeight)
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      // A tall, narrow canvas (a phone) turns the engine more end-on so its
      // length is foreshortened instead of shrinking the whole thing to fit.
      baseAzimuth = camera.aspect < 1 ? 1.02 : camera.aspect < 1.4 ? 0.8 : 0.6
      frame = camera.aspect < 1 ? FRAME_TALL : FRAME_WIDE
      const width = SPAN.length * Math.cos(baseAzimuth) + SPAN.depth * Math.sin(baseAzimuth)
      distance = Math.max(
        SPAN.height / (2 * TAN * frame.height),
        width / (2 * TAN * camera.aspect * frame.width)
      )
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(wrap)

    let announced = false
    let zoom = 1

    /* Quality governor. A real but weak GPU passes the capability check and
       then draws this at 10fps. So the frame rate is measured once the engine
       is up: too slow, and it first gives up the expensive things (shadows,
       retina resolution); still too slow, and it hands over to the 2D engine
       rather than stutter through the intro. */
    let lastFrameAt = 0
    let sampled = 0
    let sampleMs = 0
    let stage = 0
    const SKIP = 12 // shader compilation makes the first frames slow on any machine
    const WINDOW = 24
    const govern = () => {
      const now = performance.now()
      const gap = lastFrameAt ? now - lastFrameAt : 0
      lastFrameAt = now
      if (!gap || gap > 400) return // first frame, or the tab was in the background
      sampled++
      if (sampled <= SKIP) return
      sampleMs += gap
      if (sampled < SKIP + WINDOW) return
      const average = sampleMs / WINDOW
      sampled = SKIP
      sampleMs = 0
      if (stage === 0 && average > 42) {
        stage = 1
        renderer.setPixelRatio(1)
        renderer.shadowMap.enabled = false
        key.castShadow = false
        scene.traverse((o) => {
          const m = (o as THREE.Mesh).material
          if (Array.isArray(m)) m.forEach((x) => (x.needsUpdate = true))
          else if (m) m.needsUpdate = true
        })
        fit()
      } else if (stage === 1 && average > 60) {
        stage = 2
        frameRef.current = () => {}
        onError()
      }
    }

    frameRef.current = (f) => {
      const norm = THREE.MathUtils.clamp(f.rpm / REDLINE, 0, 1)

      crank.rotation.x = f.theta
      // While the starter is only turning it over the cylinders barely catch.
      moving.update(f.theta, f.dt, f.phase === 'crank' ? 0.22 : 0.6 + norm * 0.9)
      // Cold and dark at idle; a deep glow on boost that still leaves the
      // pipe's shading visible — flat-out emissive turned it into a neon tube.
      mat.header.emissiveIntensity = Math.pow(f.boost, 3) * 0.5
      turbo.update(f.dt, f.boost, f.phase === 'blip', f.t)

      // Slow drift around the front three-quarter, pushing in as it revs.
      const azimuth = baseAzimuth + Math.sin(f.t * 0.34) * 0.2
      const elevation = 0.2 + Math.sin(f.t * 0.23 + 1) * 0.05
      const wantZoom = f.phase === 'blip' ? 0.9 : f.phase === 'handoff' ? 0.78 : 1
      zoom += (wantZoom - zoom) * Math.min(1, f.dt * 4)
      const d = distance * zoom

      // Aim below the engine's middle so it sits in the upper band of the screen.
      target.set(CENTRE_X, CENTRE_Y - frame.lift * 2 * d * TAN, 0)

      // The engine trembles with its own revs, and jolts on the catch and the blip.
      const amp = 0.003 + norm * 0.012 + f.shake * 0.05
      const jx = (Math.sin(f.t * 41) + Math.sin(f.t * 57) * 0.7 + Math.sin(f.t * 83) * 0.4) * amp
      const jy = (Math.cos(f.t * 47) + Math.sin(f.t * 61) * 0.6) * amp

      camera.position.set(
        target.x + Math.sin(azimuth) * Math.cos(elevation) * d + jx,
        target.y + Math.sin(elevation) * d + jy,
        target.z + Math.cos(azimuth) * Math.cos(elevation) * d
      )
      target.x += jx
      target.y += jy
      camera.lookAt(target)

      renderer.render(scene, camera)
      govern()
      if (!announced) {
        announced = true
        wrap.dataset.ready = 'true'
        onReady()
      }
    }

    const onLost = (e: Event) => {
      e.preventDefault()
      frameRef.current = () => {}
      onError()
    }
    canvas.addEventListener('webglcontextlost', onLost)

    return () => {
      frameRef.current = () => {}
      canvas.removeEventListener('webglcontextlost', onLost)
      observer.disconnect()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        if (mesh.geometry) geometries.add(mesh.geometry)
        const m = mesh.material
        if (Array.isArray(m)) m.forEach((x) => materials.add(x))
        else if (m) materials.add(m)
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      mat.dispose()
      block.dispose()
      roomScene.dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
    }
  }, [onReady, onError])

  return (
    <div ref={wrapRef} className="engine3d" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  )
}
