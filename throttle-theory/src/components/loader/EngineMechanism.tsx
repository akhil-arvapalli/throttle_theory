import { useImperativeHandle, useMemo, useRef } from 'react'
import type { Ref, RefObject } from 'react'
import './mechanism.css'

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Slider-crank mechanism — the loader's centre stage.
 *
 * Ported verbatim from `D:/projects/ui/index.html` `#engine` (lines 48-408).
 * The SVG is already `viewBox`-scaled, so this component needs no resize
 * handling: it just declares a height in mechanism.css and lets the aspect
 * ratio follow.
 *
 * THREE RULES THAT MAKE THIS FILE WORK
 *
 * 1. Nothing animates through React state. There is no `setState` in this
 *    component and there must not be one. The integrator's single rAF owns
 *    `rpm` and `theta` and writes `setAttribute('transform', …)` straight onto
 *    the refs handed out by `useImperativeHandle`.
 *
 * 2. Every id and class is byte-identical to the source. `render()` in the
 *    original addressed elements by id (`el.crank = $('#crank')`) and the CSS
 *    keys its animations to classes. Renaming either silently disconnects the
 *    animation from the drawing.
 *
 * 3. The static subtrees below are hoisted to module scope. They never change,
 *    so keeping them out of the component body means React is handed the *same
 *    element object* on every render and bails out of reconciling them.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * TRANSFORM CONVENTION — every ref and the exact string it expects
 *
 * The original writes `node.setAttribute('transform', v)`. `v` is always a
 * complete transform list, never a bare number: degrees, SVG user units,
 * explicit pivots. Reproduce these character-for-character.
 *
 *   crank            rotate(${deg} 210 228)
 *   pulley           rotate(${deg} 210 228)
 *   rod              translate(${pin.x} ${pin.y}) rotate(${rodDeg})
 *   piston           translate(210 ${py})
 *   rotor            rotate(${deg / 2 + ROTOR_BASE} 86 87)
 *   turbineWheel     rotate(${turbineAngle} 302 84)
 *   compressorWheel  rotate(${compressorAngle} 302 130)
 *   butterfly        rotate(${-8 + open * 74} 106 43)
 *   spark            translate(210 60) translate(-210 -60) scale(${s})
 *   puff             translate(${dx} ${dy}) translate(284 45) scale(${s}) translate(-284 -45)
 *   chamberGlow      opacity attribute only — no transform
 *   crownHeat        opacity attribute only — no transform
 *
 * Pivots: crank/pulley at the crank centre (210,228); rod origin IS the crank
 * pin, which is why the rod is authored along +x at exact length L and only
 * ever rotated; rotor about the distributor hub (86,87); turbine about its own
 * centre (302,84); compressor about (302,130); butterfly about its pivot
 * (106,43); spark and puff scale about their own art centre.
 *
 * `ROTOR_BASE`, `pinAt`, `pistonPinY` and the `GEO` table are NOT here — they
 * belong to `sliderCrank.ts` (porting note #1), which this file deliberately
 * does not duplicate.
 *
 * CSS CUSTOM PROPERTIES — written on `parts.root`, inherited by the drawing
 *
 *   --heat        0..1   rpm/redline. Drives the root drop-shadow.
 *   --rev         0..1   rpm/redline. Drives the intake chevron march rate.
 *   --load        0..1   boost^0.7. Drives `.exhaust-glow` and `.turbo-heat`.
 *   --belt-speed  0..n   drives the belt-tooth march rate.
 *
 * `#engine.stall` is toggled by the integrator with
 * `root.classList.toggle('stall', …)` — same call the original makes.
 */

/* ═══ exposed surface ═══════════════════════════════════════════════════ */

export interface EngineMechanismParts {
  /** Root `<svg id="engine">`. Where the four custom properties above go. */
  root: SVGSVGElement | null
  crank: SVGGElement | null
  rod: SVGGElement | null
  piston: SVGGElement | null
  pulley: SVGGElement | null
  rotor: SVGGElement | null
  spark: SVGGElement | null
  turbineWheel: SVGGElement | null
  compressorWheel: SVGGElement | null
  butterfly: SVGCircleElement | null
  chamberGlow: SVGEllipseElement | null
  crownHeat: SVGRectElement | null
  puff: SVGGElement | null
}

/**
 * HUD nodes the integrator drives from the same rAF tick. They are NOT inside
 * this component — the tach gauge in particular belongs to the React project's
 * own Gauge/Odometer corner cluster (porting note #6), and `Gauge` is a plain
 * function component with no imperative handle, so it cannot be reached from
 * here. The integrator passes its own refs in and gets them back on the handle
 * so the whole tick stays in one place. Every field is optional: `Gauge` will
 * simply never supply `tachNeedle`.
 */
export interface EngineMechanismHud {
  tachNeedle: SVGElement | null
  boostRead: HTMLElement | null
  statusText: HTMLElement | null
  bootLines: HTMLElement | null
  sparkBurst: HTMLElement | null
}

export type EngineMechanismHandle = EngineMechanismParts & EngineMechanismHud

/**
 * The matching *input* shape: caller-owned refs, passed in so the integrator's
 * one rAF can reach both the drawing and the HUD from the same handle. Each
 * field keeps its own element type, so `useRef<HTMLPreElement>(null)` is
 * accepted for `bootLines` without a cast.
 */
export interface EngineMechanismHudRefs {
  tachNeedle?: RefObject<SVGElement | null>
  boostRead?: RefObject<HTMLElement | null>
  statusText?: RefObject<HTMLElement | null>
  bootLines?: RefObject<HTMLElement | null>
  sparkBurst?: RefObject<HTMLElement | null>
}

interface Props {
  /** Extra classes on the root `<svg>`. Merged after the built-in id hook. */
  className?: string
  /** Caller-owned refs for the HUD nodes listed above. */
  hud?: EngineMechanismHudRefs
  ref?: Ref<EngineMechanismHandle>
}

/* ═══ static geometry — hoisted, never re-created ═════════════════════════ */

const DEFS = (
  <defs>
    <linearGradient id="gBlock" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#1e1e1e" />
      <stop offset="1" stopColor="#0e0e0e" />
    </linearGradient>
    <linearGradient id="gLiner" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#0a0a0a" />
      <stop offset="0.16" stopColor="#242424" />
      <stop offset="0.5" stopColor="#161616" />
      <stop offset="0.84" stopColor="#242424" />
      <stop offset="1" stopColor="#0a0a0a" />
    </linearGradient>
    <linearGradient id="gPiston" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#4a4a48" />
      <stop offset="0.22" stopColor="#b9b6ad" />
      <stop offset="0.5" stopColor="#8e8b83" />
      <stop offset="0.78" stopColor="#b9b6ad" />
      <stop offset="1" stopColor="#4a4a48" />
    </linearGradient>
    <linearGradient id="gRod" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#6a6a68" />
      <stop offset="0.5" stopColor="#c9c6bd" />
      <stop offset="1" stopColor="#6a6a68" />
    </linearGradient>
    <linearGradient id="gHead" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#26262a" />
      <stop offset="1" stopColor="#121214" />
    </linearGradient>
    <linearGradient id="gHeat" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stopColor="#f59e0b" stopOpacity="0" />
      <stop offset="1" stopColor="#f59e0b" stopOpacity="0.9" />
    </linearGradient>
    <radialGradient id="gFlash" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stopColor="#fff6d8" stopOpacity="1" />
      <stop offset="0.35" stopColor="#f59e0b" stopOpacity="0.75" />
      <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
    </radialGradient>
    <radialGradient id="gGlow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stopColor="#ffd27a" stopOpacity="0.55" />
      <stop offset="1" stopColor="#f59e0b" stopOpacity="0" />
    </radialGradient>
    <linearGradient id="gPlug" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#8d8a80" />
      <stop offset="0.4" stopColor="#f2efe6" />
      <stop offset="1" stopColor="#8d8a80" />
    </linearGradient>
    {/* gLamp deleted with the work lamps */}
    {/* turbine housing heats toward cherry as exhaust energy arrives */}
    <radialGradient id="gHeatSide" cx="0.42" cy="0.42" r="0.62">
      <stop offset="0" stopColor="#ff9d4d" stopOpacity="0.7" />
      <stop offset="0.55" stopColor="#c1502e" stopOpacity="0.45" />
      <stop offset="1" stopColor="#c1502e" stopOpacity="0" />
    </radialGradient>
    {/* ── materials ──────────────────────────────────────────────────────
        One light, top-left, for every part. The first pass drew each part as
        a flat fill with a grey outline, so nothing read as metal and nothing
        sat in front of anything else. These are gradients only — no filters
        on anything that moves, so the polish costs nothing per frame. */}
    <linearGradient id="gCast" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#2f2f34" />
      <stop offset="0.07" stopColor="#1c1c20" />
      <stop offset="0.5" stopColor="#131316" />
      <stop offset="0.93" stopColor="#17171a" />
      <stop offset="1" stopColor="#0a0a0c" />
    </linearGradient>
    <linearGradient id="gTopLight" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#f5f5f0" stopOpacity="0.1" />
      <stop offset="0.22" stopColor="#f5f5f0" stopOpacity="0" />
      <stop offset="0.8" stopColor="#000" stopOpacity="0" />
      <stop offset="1" stopColor="#000" stopOpacity="0.45" />
    </linearGradient>
    <radialGradient id="gCase" cx="0.5" cy="0.34" r="0.75">
      <stop offset="0" stopColor="#17171b" />
      <stop offset="0.7" stopColor="#0a0a0c" />
      <stop offset="1" stopColor="#040405" />
    </radialGradient>
    <linearGradient id="gRoof" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#000" stopOpacity="0.75" />
      <stop offset="1" stopColor="#000" stopOpacity="0" />
    </linearGradient>
    <linearGradient id="gFin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#4a4a52" />
      <stop offset="1" stopColor="#1d1d21" />
    </linearGradient>
    <linearGradient id="gSteelV" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#4f4f4b" />
      <stop offset="0.22" stopColor="#e2dfd5" />
      <stop offset="0.5" stopColor="#96938b" />
      <stop offset="0.8" stopColor="#bdbab1" />
      <stop offset="1" stopColor="#3f3f3c" />
    </linearGradient>
    <linearGradient id="gSkirt" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#343432" />
      <stop offset="0.08" stopColor="#807d76" />
      <stop offset="0.3" stopColor="#d9d6cc" />
      <stop offset="0.44" stopColor="#f3f0e7" />
      <stop offset="0.62" stopColor="#b3b0a7" />
      <stop offset="0.9" stopColor="#6a6862" />
      <stop offset="1" stopColor="#2b2b29" />
    </linearGradient>
    <radialGradient id="gHub" cx="0.38" cy="0.32" r="0.8">
      <stop offset="0" stopColor="#d6d3c9" />
      <stop offset="0.55" stopColor="#85827b" />
      <stop offset="1" stopColor="#3c3b38" />
    </radialGradient>
    <radialGradient id="gWeb" cx="0.4" cy="0.3" r="0.85">
      <stop offset="0" stopColor="#4a4a51" />
      <stop offset="0.6" stopColor="#2a2a2f" />
      <stop offset="1" stopColor="#141417" />
    </radialGradient>
    <radialGradient id="gFly" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stopColor="#1b1b1e" />
      <stop offset="0.62" stopColor="#101012" />
      <stop offset="0.8" stopColor="#1f1f23" />
      <stop offset="1" stopColor="#09090a" />
    </radialGradient>
    <radialGradient id="gHot" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stopColor="#3a302b" />
      <stop offset="1" stopColor="#12100f" />
    </radialGradient>
    <radialGradient id="gCold" cx="0.4" cy="0.35" r="0.75">
      <stop offset="0" stopColor="#4a4a52" />
      <stop offset="1" stopColor="#17171b" />
    </radialGradient>
    <linearGradient id="gBlade" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#f5f2e8" />
      <stop offset="1" stopColor="#7d7a73" />
    </linearGradient>
    <linearGradient id="gPipe" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stopColor="#1a1a1d" />
      <stop offset="0.3" stopColor="#55555d" />
      <stop offset="0.55" stopColor="#2c2c31" />
      <stop offset="1" stopColor="#0c0c0e" />
    </linearGradient>
    <filter id="fSoft" x="-60%" y="-60%" width="220%" height="220%">
      <feGaussianBlur stdDeviation="3" />
    </filter>
    <filter id="fBloom" x="-120%" y="-120%" width="340%" height="340%">
      <feGaussianBlur stdDeviation="5" result="b" />
      <feMerge>
        <feMergeNode in="b" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  </defs>
)

/* engine block, cooling fins, crankcase + sump, liner, head, strut towers */
const BLOCK = (
  <>
    {/* contact shadow — the block sits in the scene instead of floating on it */}
    <ellipse cx="210" cy="305" rx="88" ry="6" fill="#000" opacity="0.6" filter="url(#fSoft)" />

    {/* cooling fins, behind the wall so their roots are hidden */}
    <g fill="url(#gFin)">
      <rect x="133" y="44.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="60.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="76.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="92.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="108.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="124.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="140.4" width="14" height="3.2" rx="1.6" />
      <rect x="133" y="156.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="58.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="74.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="90.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="106.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="122.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="138.4" width="14" height="3.2" rx="1.6" />
      <rect x="273" y="154.4" width="14" height="3.2" rx="1.6" />
    </g>

    {/* cast block: side-lit body, then a top-light / bottom-shade pass over it */}
    <rect x="146" y="24" width="128" height="278" rx="10" fill="url(#gCast)" stroke="#3a3a41" />
    <rect x="146" y="24" width="128" height="278" rx="10" fill="url(#gTopLight)" />
    <rect x="148.5" y="26.5" width="123" height="273" rx="8" fill="none" stroke="#f5f5f0" strokeOpacity="0.05" />
    {/* head gasket — the one amber line on the casting */}
    <rect x="150" y="54" width="120" height="1.6" fill="#f59e0b" opacity="0.55" />

    {/* crankcase window, lit from inside the top */}
    <rect x="160" y="196" width="100" height="96" rx="6" fill="url(#gCase)" stroke="#2a2a30" />
    <rect x="160.8" y="196.8" width="98.4" height="94.4" rx="5.4" fill="none" stroke="#000" strokeOpacity="0.6" strokeWidth="1.6" />
    {/* main-cap bolts either side of the window */}
    <g fill="#3a3a41" stroke="#0a0a0c" strokeWidth="0.8">
      <circle cx="153" cy="206" r="2.6" />
      <circle cx="267" cy="206" r="2.6" />
      <circle cx="153" cy="282" r="2.6" />
      <circle cx="267" cy="282" r="2.6" />
    </g>
    {/* sump */}
    <rect x="166" y="284" width="88" height="10" rx="3" fill="#18181b" stroke="#33333a" />
    <rect x="168" y="285.2" width="84" height="1.2" rx="0.6" fill="#f5f5f0" opacity="0.1" />
    <circle cx="210" cy="291" r="2" fill="#4a4a52" />

    {/* bore: concave liner, dark at the roof where the chamber closes over it */}
    <path
      d="M172 186 L172 54 L248 54 L248 186"
      fill="url(#gLiner)"
      stroke="#3d3d44"
      strokeWidth="1"
    />
    <rect x="172" y="54" width="76" height="30" fill="url(#gRoof)" />
    <rect x="172" y="54" width="5" height="132" fill="#3a3a40" opacity="0.55" />
    <rect x="243" y="54" width="5" height="132" fill="#3a3a40" opacity="0.55" />
    <rect x="177" y="54" width="1" height="132" fill="#f5f5f0" opacity="0.08" />
    <rect x="172" y="182" width="76" height="6" fill="#222228" stroke="#38383f" />

    {/* head + rocker cover */}
    <rect x="162" y="34" width="96" height="20" rx="3" fill="url(#gHead)" stroke="#46464e" />
    <rect x="164" y="35.2" width="92" height="1.4" rx="0.7" fill="#f5f5f0" opacity="0.16" />
    <g fill="#55555d" stroke="#0a0a0c" strokeWidth="0.8">
      <circle cx="169" cy="47" r="2.2" />
      <circle cx="191" cy="47" r="2.2" />
      <circle cx="229" cy="47" r="2.2" />
      <circle cx="251" cy="47" r="2.2" />
    </g>
    <rect x="256" y="40" width="22" height="11" rx="2" fill="#111" stroke="#3d3d44" />

    {/* cam towers + pushrods */}
    <g stroke="#3a3a42" fill="url(#gCast)">
      <rect x="150" y="4" width="21" height="34" rx="3" />
      <rect x="249" y="4" width="21" height="34" rx="3" />
    </g>
    <rect x="152" y="5.4" width="17" height="1.4" rx="0.7" fill="#f5f5f0" opacity="0.14" />
    <rect x="251" y="5.4" width="17" height="1.4" rx="0.7" fill="#f5f5f0" opacity="0.14" />
    <circle cx="160.5" cy="34" r="7" fill="url(#gHub)" stroke="#2a2a2f" />
    <circle cx="259.5" cy="34" r="7" fill="url(#gHub)" stroke="#2a2a2f" />
    <circle cx="160.5" cy="34" r="2.2" fill="#101012" />
    <circle cx="259.5" cy="34" r="2.2" fill="#101012" />
    <line x1="160.5" y1="41" x2="160.5" y2="60" stroke="#6a6a72" strokeWidth="3" />
    <line x1="259.5" y1="41" x2="259.5" y2="60" stroke="#6a6a72" strokeWidth="3" />
  </>
)

/**
 * Cold-air bellmouth. The mouth centreline stays at y=43 and the flare's lower
 * edge stops at y62→y50, because the distributor cap plate's top edge runs y62
 * at x74 to y71 at x97 — running the flare to y70 collides by 23×8 units.
 * The throat streaks reuse `.intake-chev` so there is exactly one airflow rate
 * in the file and it stays tied to `--rev`.
 */
const INTAKE_DEFS = (
  <>
    <linearGradient id="gIntake" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stopColor="#0a0a0c" />
      <stop offset="0.3" stopColor="#2a2a2e" />
      <stop offset="0.5" stopColor="#16161a" />
      <stop offset="0.72" stopColor="#2a2a2e" />
      <stop offset="1" stopColor="#0a0a0c" />
    </linearGradient>
    <clipPath id="clipMouth">
      <ellipse cx="40" cy="43" rx="7" ry="27" />
    </clipPath>
  </>
)

const INTAKE_TRACT = (
  <>
    <path d="M40 16 L97 34 L97 50 L40 62 Z" fill="url(#gIntake)" stroke="#3d3d44" strokeWidth="1" />
    {/* throat interior, visible through the mouth */}
    <ellipse cx="40" cy="43" rx="7" ry="27" fill="#08080a" />
    {/* mesh guard across the mouth (min 1.6u: thinner dies at 240px) */}
    <g clipPath="url(#clipMouth)" stroke="#4e4e56" strokeWidth="1.6" fill="none">
      <line x1="33" y1="27" x2="47" y2="27" />
      <line x1="33" y1="35" x2="47" y2="35" />
      <line x1="33" y1="43" x2="47" y2="43" />
      <line x1="33" y1="51" x2="47" y2="51" />
      <line x1="33" y1="59" x2="47" y2="59" />
      <line x1="37" y1="16" x2="37" y2="70" />
      <line x1="43" y1="16" x2="43" y2="70" />
    </g>
    {/* rolled lip + throat streaks */}
    <ellipse cx="40" cy="43" rx="7" ry="27" fill="none" stroke="#5a5a62" strokeWidth="2" />
    <path
      d="M48 39 L94 41"
      stroke="#5a5a62"
      strokeWidth="7"
      fill="none"
      strokeDasharray="4 10"
      className="intake-chev"
    />
    <path
      d="M48 47 L94 45"
      stroke="#4a4a52"
      strokeWidth="5"
      fill="none"
      strokeDasharray="4 10"
      className="intake-chev"
    />
    {/* bolted heat-shield tab */}
    <rect x="48" y="4" width="24" height="9" rx="2" fill="#1c1c20" stroke="#3d3d44" />
    <line x1="58" y1="13" x2="58" y2="18" stroke="#5a5a62" strokeWidth="1.4" />
    {/* clamp band where the trumpet bolts to the throttle body */}
    <rect x="92" y="33" width="6" height="20" fill="#232329" stroke="#45454d" strokeWidth="1" />
    <circle cx="95" cy="37" r="1.4" fill="#6a6a72" />
    <circle cx="95" cy="49" r="1.4" fill="#6a6a72" />
  </>
)

const PLENUM = (
  <>
    {/* plenum */}
    <rect x="114" y="33" width="48" height="20" rx="10" fill="url(#gHead)" stroke="#4a4a52" />
    <rect x="122" y="35" width="32" height="1.4" rx="0.7" fill="#f5f5f0" opacity="0.2" />
    <rect x="122" y="50" width="32" height="1.6" rx="0.8" fill="#000" opacity="0.5" />
    {/* runners into the head */}
    <g stroke="#141417" strokeWidth="6.4" fill="none" strokeLinecap="round">
      <path d="M158 38 C168 38 168 42 176 44" />
      <path d="M158 44 L176 47" />
      <path d="M158 50 C168 50 168 48 176 47" />
    </g>
    <g stroke="#3d3d45" strokeWidth="4.2" fill="none" strokeLinecap="round">
      <path d="M158 38 C168 38 168 42 176 44" />
      <path d="M158 44 L176 47" />
      <path d="M158 50 C168 50 168 48 176 47" />
    </g>
  </>
)

/* exhaust manifold from the head down to the turbine inlet */
const TURBO_MANIFOLD = (
  <>
    <path d="M258 46 C276 46 278 62 288 70" stroke="#2b2320" strokeWidth="10.5" fill="none" strokeLinecap="round" />
    <path d="M258 46 C276 46 278 62 288 70" stroke="#54423a" strokeWidth="8" fill="none" strokeLinecap="round" />
    <path
      d="M258 46 C276 46 278 62 288 70"
      stroke="#c1502e"
      strokeWidth="8"
      fill="none"
      strokeLinecap="round"
      className="exhaust-glow"
      opacity="0.5"
    />
    <path d="M259 44 C275 44 278 58 287 66.5" stroke="#f5f5f0" strokeOpacity="0.16" strokeWidth="1.4" fill="none" strokeLinecap="round" />
  </>
)

/* Turbo wheels. Curved, tapered blades rather than straight spokes — the
   spokes read as an asterisk, and at speed as a flickering star. Each wheel is
   still one group rotated about its own centre by the integrator. */
const TURBINE_WHEEL = (
  <>
    <circle cx="302" cy="84" r="16.5" fill="#0c0b0b" stroke="#55555c" strokeWidth="1" />
    <g fill="url(#gBlade)" stroke="#2a2a28" strokeWidth="0.5" strokeLinejoin="round">
      <path d="M302.00 79.80 Q303.39 74.30 314.53 75.04 Q308.58 75.21 302.00 79.80 Z" />
      <path d="M304.70 80.78 Q309.30 77.46 317.35 85.19 Q312.69 81.50 304.70 80.78 Z" />
      <path d="M306.14 83.27 Q311.79 83.69 313.00 94.78 Q311.80 88.95 306.14 83.27 Z" />
      <path d="M305.64 86.10 Q309.71 90.06 303.49 99.33 Q306.32 94.09 305.64 86.10 Z" />
      <path d="M303.44 87.95 Q304.01 93.59 293.29 96.70 Q298.83 94.51 303.44 87.95 Z" />
      <path d="M300.56 87.95 Q297.37 92.64 287.17 88.13 Q292.81 90.01 300.56 87.95 Z" />
      <path d="M298.36 86.10 Q292.90 87.65 287.98 77.63 Q291.10 82.70 298.36 86.10 Z" />
      <path d="M297.86 83.27 Q292.69 80.94 295.35 70.11 Q294.49 76.00 297.86 83.27 Z" />
      <path d="M299.30 80.78 Q296.83 75.67 305.84 69.09 Q301.39 73.04 299.30 80.78 Z" />
    </g>
    <circle cx="302" cy="84" r="4.2" fill="url(#gHub)" stroke="#2f2f2d" />
    <circle cx="302" cy="84" r="1.4" fill="#17171a" />
  </>
)

const COMPRESSOR_WHEEL = (
  <>
    <circle cx="302" cy="130" r="13" fill="#0d0d10" stroke="#4e4e56" strokeWidth="1" />
    <g fill="url(#gBlade)" stroke="#2a2a28" strokeWidth="0.5" strokeLinejoin="round">
      <path d="M302.00 126.60 Q300.78 122.30 291.42 123.93 Q296.32 123.36 302.00 126.60 Z" />
      <path d="M304.66 127.88 Q307.26 124.24 300.15 117.94 Q303.65 121.42 304.66 127.88 Z" />
      <path d="M305.31 130.76 Q309.78 130.52 310.27 121.03 Q309.74 125.94 305.31 130.76 Z" />
      <path d="M303.48 133.06 Q306.44 136.41 314.17 130.88 Q310.00 133.52 303.48 133.06 Z" />
      <path d="M300.52 133.06 Q299.76 137.47 308.90 140.06 Q304.23 138.45 300.52 133.06 Z" />
      <path d="M298.69 130.76 Q294.76 132.91 298.44 141.67 Q296.79 137.01 298.69 130.76 Z" />
      <path d="M299.34 127.88 Q295.21 126.15 290.66 134.49 Q293.27 130.30 299.34 127.88 Z" />
    </g>
    <circle cx="302" cy="130" r="3.4" fill="url(#gHub)" stroke="#2f2f2d" />
    <circle cx="302" cy="130" r="1.1" fill="#17171a" />
  </>
)

/* centre housing between the two wheels */
const TURBO_CENTRE = (
  <>
    <rect x="289" y="105" width="26" height="9" rx="3" fill="url(#gSteelV)" stroke="#2f2f2d" strokeWidth="0.8" />
    <rect x="296" y="103" width="12" height="13" rx="2" fill="#2a2a2f" stroke="#55555c" strokeWidth="0.8" />
  </>
)

/* charge pipe back to the intake side */
const CHARGE_PIPE = (
  <>
    <path d="M284 130 C270 130 262 112 246 96" stroke="#141417" strokeWidth="9.5" fill="none" strokeLinecap="round" />
    <path d="M284 130 C270 130 262 112 246 96" stroke="#3d3d45" strokeWidth="7" fill="none" strokeLinecap="round" />
    <path d="M283 128 C270.5 128 263 111 247.5 95" stroke="#f5f5f0" strokeOpacity="0.18" strokeWidth="1.3" fill="none" strokeLinecap="round" />
  </>
)

/* downpipe: turbine outlet down to the converter inlet flange */
const DOWNPIPE = (
  <>
    <rect x="297" y="147" width="10" height="26" fill="url(#gPipe)" />
    <path
      d="M302 148 L302 172"
      stroke="#c1502e"
      strokeWidth="10"
      strokeLinecap="butt"
      className="exhaust-glow"
      opacity="0.5"
    />
  </>
)

/* catalytic converter / mid-pipe can + cat-back out through the bay edge */
const EXHAUST_CAN = (
  <g id="exhaust">
    {/* inlet flange, converter can with heat-shield ribs, outlet flange */}
    <rect x="291" y="168" width="22" height="6" rx="1.5" fill="url(#gSteelV)" stroke="#2f2f2d" strokeWidth="0.8" />
    <rect x="291" y="174" width="22" height="62" rx="4" fill="url(#gPipe)" stroke="#0a0a0c" strokeWidth="1" />
    <path
      d="M302 176 L302 234"
      stroke="#c1502e"
      strokeWidth="18"
      strokeLinecap="round"
      className="exhaust-glow"
      opacity="0.5"
    />
    <g stroke="#0a0a0c" strokeOpacity="0.7" strokeWidth="1.6">
      <line x1="292" y1="186" x2="312" y2="186" />
      <line x1="292" y1="199" x2="312" y2="199" />
      <line x1="292" y1="212" x2="312" y2="212" />
      <line x1="292" y1="225" x2="312" y2="225" />
    </g>
    <g stroke="#f5f5f0" strokeOpacity="0.12" strokeWidth="0.8">
      <line x1="292" y1="187.4" x2="312" y2="187.4" />
      <line x1="292" y1="200.4" x2="312" y2="200.4" />
      <line x1="292" y1="213.4" x2="312" y2="213.4" />
      <line x1="292" y1="226.4" x2="312" y2="226.4" />
    </g>
    <rect x="291" y="236" width="22" height="6" rx="1.5" fill="url(#gSteelV)" stroke="#2f2f2d" strokeWidth="0.8" />
    {/* cat-back */}
    <path d="M302 242 L302 268 Q302 282 316 282 L334 282" stroke="#141417" strokeWidth="11.5" strokeLinecap="butt" fill="none" />
    <path d="M302 242 L302 268 Q302 282 316 282 L334 282" stroke="#3d3d45" strokeWidth="9" strokeLinecap="butt" fill="none" />
    <path
      d="M302 242 L302 268 Q302 282 316 282 L334 282"
      stroke="#c1502e"
      strokeWidth="9"
      strokeLinecap="butt"
      className="exhaust-glow"
      opacity="0.5"
      fill="none"
    />
    <path d="M299.6 243 L299.6 268 Q299.6 284.4 316 284.4" stroke="#f5f5f0" strokeOpacity="0.16" strokeWidth="1.2" fill="none" />
    <rect x="326" y="275.5" width="8" height="13" rx="1.5" fill="url(#gSteelV)" stroke="#2f2f2d" strokeWidth="0.8" />
  </g>
)

/* drive belt: tensioner idler + belt run, teeth march with the crank */
const BELT = (
  <g id="belt">
    <circle cx="152" cy="272" r="15" fill="#1c1c20" stroke="#3d3d44" strokeWidth="2" />
    <circle cx="152" cy="272" r="4" fill="#3a3a40" />
    <path
      id="beltPath"
      d="M210 284 L167 282 A15 15 0 0 1 148 258 L180 200 A56 56 0 0 1 236 176 L214 176"
      fill="none"
      stroke="#2a2a30"
      strokeWidth="6"
    />
    <path
      d="M210 284 L167 282 A15 15 0 0 1 148 258 L180 200 A56 56 0 0 1 236 176 L214 176"
      fill="none"
      stroke="#4a4a52"
      strokeWidth="6"
      strokeDasharray="3 9"
      className="belt-teeth"
    />
  </g>
)

/* flywheel / crank pulley (behind the web) */
const PULLEY = (
  <>
    <circle cx="210" cy="228" r="56" fill="url(#gFly)" stroke="#2f2f34" strokeWidth="1.5" />
    {/* ring gear — a dashed stroke reads as teeth and costs one element */}
    <circle cx="210" cy="228" r="54" fill="none" stroke="#45454c" strokeWidth="3" strokeDasharray="2.2 2.5" />
    <circle cx="210" cy="228" r="49.5" fill="none" stroke="#000" strokeOpacity="0.55" strokeWidth="2" />
    <g fill="#050506" stroke="#2c2c31" strokeWidth="1">
      <circle cx="229.0" cy="195.1" r="5.2" />
      <circle cx="248.0" cy="228.0" r="5.2" />
      <circle cx="229.0" cy="260.9" r="5.2" />
      <circle cx="191.0" cy="260.9" r="5.2" />
      <circle cx="172.0" cy="228.0" r="5.2" />
      <circle cx="191.0" cy="195.1" r="5.2" />
    </g>
    <g className="pulley-ticks">
      <line x1="210" y1="181" x2="210" y2="188" stroke="#6a6a72" strokeWidth="1.6" />
      <line x1="210" y1="268" x2="210" y2="275" stroke="#4a4a4a" strokeWidth="1.6" />
      <line x1="163" y1="228" x2="170" y2="228" stroke="#4a4a4a" strokeWidth="1.6" />
      <line x1="250" y1="228" x2="257" y2="228" stroke="#4a4a4a" strokeWidth="1.6" />
    </g>
    <circle cx="210" cy="181" r="2.6" fill="#f59e0b" filter="url(#fBloom)" />
  </>
)

/* crankshaft: counterweight + pin, all driven by one rotate() */
const CRANK = (
  <>
    {/* one forging: throw up to the pin, fan-shaped counterweight below.
        The pin stays at (210,200) and the journal at (210,228) — the
        integrator's kinematics depend on both. */}
    <path
      d="M199 198 A11 11 0 0 1 221 198 L224 226 L240.8 242.4 A34 34 0 0 1 179.2 242.4 L196 226 Z"
      fill="url(#gWeb)"
      stroke="#5a5a62"
      strokeWidth="0.9"
      strokeLinejoin="round"
    />
    <path d="M200.5 198 A9.5 9.5 0 0 1 219.5 198" fill="none" stroke="#f5f5f0" strokeOpacity="0.22" strokeWidth="1" />
    {/* balance drillings */}
    <g fill="#08080a" stroke="#3a3a41" strokeWidth="0.8">
      <circle cx="196" cy="249" r="2.6" />
      <circle cx="210" cy="254" r="2.6" />
      <circle cx="224" cy="249" r="2.6" />
    </g>
    {/* main journal */}
    <circle cx="210" cy="228" r="9" fill="url(#gHub)" stroke="#2a2a2f" />
    <circle cx="210" cy="228" r="3" fill="#0c0c0e" />
    <circle id="crankPin" cx="210" cy="200" r="7" fill="#f59e0b" filter="url(#fBloom)" />
  </>
)

/* con-rod: drawn along +x at exact length L, then rotated onto the pin */
const ROD = (
  <>
    {/* I-beam shank: polished flanks, recessed web */}
    <path
      d="M8 -9 L90 -5.2 L90 5.2 L8 9 Z"
      fill="url(#gSteelV)"
      stroke="#3f3f3c"
      strokeWidth="0.8"
      strokeLinejoin="round"
    />
    <path d="M20 -4.6 L80 -2.6 L80 2.6 L20 4.6 Z" fill="#000" opacity="0.3" />
    <path d="M20 -4.6 L80 -2.6" stroke="#000" strokeOpacity="0.45" strokeWidth="0.8" fill="none" />
    {/* big end is a RING, not a disc: the glowing crank pin shows through
        its eye instead of being painted over */}
    <circle cx="0" cy="0" r="8.6" fill="none" stroke="url(#gHub)" strokeWidth="7.4" />
    <circle cx="0" cy="0" r="12.3" fill="none" stroke="#2f2f2d" strokeWidth="0.9" />
    <circle cx="0" cy="0" r="5" fill="none" stroke="#1a1a1c" strokeWidth="1.4" />
    {/* cap bolts */}
    <rect x="-3.2" y="-15.4" width="6.4" height="4" rx="1" fill="#55554f" stroke="#2a2a28" strokeWidth="0.7" />
    <rect x="-3.2" y="11.4" width="6.4" height="4" rx="1" fill="#55554f" stroke="#2a2a28" strokeWidth="0.7" />
    {/* small end */}
    <circle cx="96" cy="0" r="5.3" fill="none" stroke="url(#gHub)" strokeWidth="4.6" />
    <circle cx="96" cy="0" r="7.6" fill="none" stroke="#2f2f2d" strokeWidth="0.9" />
  </>
)

/* piston: local origin = wrist pin. Split in two because #crownHeat carries a
   ref and so has to live in the component body — it sits between them in the
   source, above the crown and below the skirt. */
const PISTON_SKIRT = (
  <>
    <rect x="-31" y="-34" width="62" height="46" rx="3" fill="url(#gSkirt)" stroke="#55534e" />
    {/* slipper skirt: the lower corners are cut away, as on a real forged piston */}
    <path d="M-31.5 12.5 L-31.5 0 Q-22 -3 -15 12.5 Z" fill="#131315" stroke="#55534e" strokeWidth="0.8" />
    <path d="M31.5 12.5 L31.5 0 Q22 -3 15 12.5 Z" fill="#131315" stroke="#55534e" strokeWidth="0.8" />
    {/* three ring grooves, each a dark groove with the ring's lit edge under it */}
    <g>
      <rect x="-31" y="-28.2" width="62" height="2.2" fill="#1d1d1c" />
      <rect x="-31" y="-26" width="62" height="0.8" fill="#f5f2e8" opacity="0.55" />
      <rect x="-31" y="-22.2" width="62" height="2.2" fill="#1d1d1c" />
      <rect x="-31" y="-20" width="62" height="0.8" fill="#f5f2e8" opacity="0.55" />
      <rect x="-31" y="-16.2" width="62" height="2.6" fill="#1d1d1c" />
      <rect x="-31" y="-13.6" width="62" height="0.8" fill="#f5f2e8" opacity="0.4" />
    </g>
    {/* crown land */}
    <rect x="-31" y="-34" width="62" height="5" rx="2" fill="#efece2" opacity="0.9" />
    <rect x="-28" y="-33.4" width="56" height="1" rx="0.5" fill="#fff" opacity="0.7" />
    {/* pin boss */}
    <circle cx="0" cy="0" r="9.5" fill="#000" opacity="0.22" />
  </>
)

const PISTON_PIN = (
  <>
    <circle cx="0" cy="0" r="5.5" fill="url(#gHub)" stroke="#2f2f2d" />
    <circle cx="0" cy="0" r="2" fill="#0e0e10" />
  </>
)

/* spark plug body + electrodes */
const PLUG = (
  <>
    {/* terminal, ribbed ceramic insulator, hex, thread, electrodes */}
    <rect x="207" y="-1" width="6" height="6" rx="1.6" fill="#c9922f" stroke="#7a5718" strokeWidth="0.8" />
    <rect x="205" y="4" width="10" height="15" rx="2.2" fill="url(#gPlug)" stroke="#6f6d66" strokeWidth="0.8" />
    <g stroke="#8d8a80" strokeWidth="0.9">
      <line x1="205.6" y1="8" x2="214.4" y2="8" />
      <line x1="205.6" y1="11.5" x2="214.4" y2="11.5" />
      <line x1="205.6" y1="15" x2="214.4" y2="15" />
    </g>
    <rect x="201.5" y="19" width="17" height="8" rx="1.2" fill="url(#gSteelV)" stroke="#2f2f2d" strokeWidth="0.8" />
    <rect x="204.5" y="27" width="11" height="8" fill="#6f6d66" stroke="#2f2f2d" strokeWidth="0.8" />
    <rect x="205" y="34" width="3" height="16" fill="#9aa0a6" />
    <rect x="212" y="34" width="3" height="16" fill="#9aa0a6" />
    <rect x="207.4" y="46" width="1.6" height="5" fill="#c9922f" />
    <rect x="211" y="46" width="1.6" height="5" fill="#c9922f" />
  </>
)

/* spark flash — `opacity` and `transform` are both written by render() */
const SPARK = (
  <>
    <circle cx="210" cy="60" r="16" fill="url(#gFlash)" filter="url(#fSoft)" />
    <path d="M210 52 L212.4 59 L210 68 L207.6 59 Z" fill="#fffbe8" />
    <path d="M202 60 L210 57 L218 60 L210 63 Z" fill="#fffbe8" opacity="0.9" />
    <line x1="210" y1="50" x2="210" y2="42" stroke="#fff3cf" strokeWidth="1.4" />
  </>
)

/* distributor cap + HT lead — rotor turns at half crank speed (4-cyl) */
const DISTRIBUTOR = (
  <>
    {/* HT lead: a dark jacket with a lit top edge, up and over to the plug */}
    <path d="M86 78 C120 26 176 8 206 4" fill="none" stroke="#0c0c0e" strokeWidth="4.4" strokeLinecap="round" />
    <path d="M86 78 C120 26 176 8 206 4" fill="none" stroke="#2c2c31" strokeWidth="2.6" strokeLinecap="round" />
    <path d="M86 77 C120 25 176 7 206 3" fill="none" stroke="#f5f5f0" strokeOpacity="0.14" strokeWidth="0.8" />
    <path d="M150 62 L74 78 L150 96 Z" fill="#131315" stroke="#2f2f35" />
    <rect x="70" y="70" width="32" height="34" rx="5" fill="url(#gCast)" stroke="#4a4a52" />
    <rect x="73" y="71.4" width="26" height="1.3" rx="0.65" fill="#f5f5f0" opacity="0.16" />
    <circle cx="86" cy="87" r="15" fill="#0e0e10" stroke="#4a4a52" strokeWidth="1.6" />
    {/* the four contact posts the rotor sweeps past */}
    <g fill="#8d8a80">
      <circle cx="86" cy="75.5" r="1.5" />
      <circle cx="97.5" cy="87" r="1.5" />
      <circle cx="86" cy="98.5" r="1.5" />
      <circle cx="74.5" cy="87" r="1.5" />
    </g>
  </>
)

/* exhaust puff */
const PUFF = (
  <>
    <circle cx="284" cy="45" r="7" fill="#6b6b6b" filter="url(#fSoft)" />
    <circle cx="292" cy="42" r="5" fill="#5a5a5a" filter="url(#fSoft)" />
  </>
)

/* Construction lines from the original loader. This stays above the engine
   so the crank circle and piston reference marks cannot be painted over. */
const KINEMATICS_OVERLAY = (
  <svg id="ovlLayer" className="kinematics-overlay" viewBox="34 -6 300 322" aria-hidden="true">
    <circle cx="210" cy="228" r="28" fill="none" stroke="#f59e0b" strokeWidth="0.9" strokeDasharray="3 3.5" opacity="0.6" />
    <line x1="210" y1="56" x2="210" y2="184" stroke="#f5f5f0" strokeWidth="0.7" strokeDasharray="1.5 4" opacity="0.32" />
    <line x1="164" y1="70" x2="268" y2="70" stroke="#f5f5f0" strokeWidth="0.7" strokeDasharray="5 3" opacity="0.4" />
    <line x1="164" y1="126" x2="268" y2="126" stroke="#f5f5f0" strokeWidth="0.7" strokeDasharray="5 3" opacity="0.4" />
    {/* end ticks, like a dimension line */}
    <g stroke="#f5f5f0" strokeWidth="0.9" opacity="0.6">
      <line x1="268" y1="66.5" x2="268" y2="73.5" />
      <line x1="268" y1="122.5" x2="268" y2="129.5" />
      <line x1="164" y1="66.5" x2="164" y2="73.5" />
      <line x1="164" y1="122.5" x2="164" y2="129.5" />
    </g>
    <text x="266" y="66.4" className="ovl" textAnchor="end">TDC</text>
    <text x="266" y="122.4" className="ovl" textAnchor="end">BDC</text>
  </svg>
)

/* ═══ component ══════════════════════════════════════════════════════════ */

/**
 * The mechanism, exposed as a bag of imperative refs. Drive it from one rAF
 * that owns `rpm` and `theta`; never through props or state.
 *
 * `className` is deliberately the only styling input. There is no `style`
 * prop on purpose: an inline style object that changes identity every render
 * would re-render the whole tree and React would rewrite the `opacity`
 * attributes that render() owns, snapping the spark and the chamber glow off
 * mid-flash. Size the SVG from CSS instead.
 */
export default function EngineMechanism({ className, hud, ref }: Props) {
  const root = useRef<SVGSVGElement | null>(null)
  const crank = useRef<SVGGElement | null>(null)
  const rod = useRef<SVGGElement | null>(null)
  const piston = useRef<SVGGElement | null>(null)
  const pulley = useRef<SVGGElement | null>(null)
  const rotor = useRef<SVGGElement | null>(null)
  const spark = useRef<SVGGElement | null>(null)
  const turbineWheel = useRef<SVGGElement | null>(null)
  const compressorWheel = useRef<SVGGElement | null>(null)
  const butterfly = useRef<SVGCircleElement | null>(null)
  const chamberGlow = useRef<SVGEllipseElement | null>(null)
  const crownHeat = useRef<SVGRectElement | null>(null)
  const puff = useRef<SVGGElement | null>(null)

  const { tachNeedle, boostRead, statusText, bootLines, sparkBurst } = hud ?? {}

  // Deps are the ref *objects*, which are stable, so the handle identity holds
  // still across renders and a rAF effect that captured it stays valid.
  useImperativeHandle(
    ref,
    () => ({
      root: root.current,
      crank: crank.current,
      rod: rod.current,
      piston: piston.current,
      pulley: pulley.current,
      rotor: rotor.current,
      spark: spark.current,
      turbineWheel: turbineWheel.current,
      compressorWheel: compressorWheel.current,
      butterfly: butterfly.current,
      chamberGlow: chamberGlow.current,
      crownHeat: crownHeat.current,
      puff: puff.current,
      tachNeedle: tachNeedle?.current ?? null,
      boostRead: boostRead?.current ?? null,
      statusText: statusText?.current ?? null,
      bootLines: bootLines?.current ?? null,
      sparkBurst: sparkBurst?.current ?? null,
    }),
    [tachNeedle, boostRead, statusText, bootLines, sparkBurst]
  )

  /* One element object for the whole tree, rebuilt only when the class list
     changes. React therefore reconciles nothing on an ordinary re-render, and
     the `opacity` attributes render() writes onto #spark / #chamberGlow /
     #crownHeat / #puff are never stamped back over by React. (React does not
     rewrite a prop whose VDOM value did not change, but relying on that is
     thinner than not reconciling at all.) */
  const engine = useMemo(
    () => (
      <svg
        ref={root}
        id="engine"
        className={className}
        viewBox="34 -6 300 322"
        aria-hidden="true"
      >
        {DEFS}
        {BLOCK}

        {/* ── INTAKE TRACT (left) ── cold-air bellmouth → throttle → plenum ── */}
        <g id="intake">
          {INTAKE_DEFS}
          {INTAKE_TRACT}
          {/* throttle body */}
          <rect x="98" y="35" width="16" height="16" rx="2" fill="#202025" stroke="#45454d" />
          <circle
            id="butterfly"
            ref={butterfly}
            cx="106"
            cy="43"
            r="6"
            fill="none"
            stroke="#6a6a72"
            strokeWidth="2"
          />
          {PLENUM}
        </g>

        {/* ── TURBOCHARGER (right) ── turbine driven by exhaust, compressor faster ── */}
        <g id="turbo">
          {TURBO_MANIFOLD}
          {/* turbine (hot side) */}
          <g id="turbineHousing">
            <circle cx="302" cy="84" r="23" fill="url(#gHot)" stroke="#5a4a40" strokeWidth="1.6" />
            <circle cx="302" cy="84" r="19.4" fill="none" stroke="#000" strokeOpacity="0.5" strokeWidth="2" />
            <path d="M283.5 76 A20.5 20.5 0 0 1 300 63.6" fill="none" stroke="#f5f5f0" strokeOpacity="0.2" strokeWidth="1.2" strokeLinecap="round" />
            <circle cx="302" cy="84" r="23" fill="url(#gHeatSide)" className="turbo-heat" opacity="0" />
            <g id="turbineWheel" ref={turbineWheel}>
              {TURBINE_WHEEL}
            </g>
          </g>
          {TURBO_CENTRE}
          {/* compressor (cold side, spins ~3.05x the turbine) */}
          <g id="compressorHousing">
            <circle cx="302" cy="130" r="18" fill="url(#gCold)" stroke="#5a5a62" strokeWidth="1.4" />
            <circle cx="302" cy="130" r="15.2" fill="none" stroke="#000" strokeOpacity="0.45" strokeWidth="1.8" />
            <path d="M287.6 123.6 A15.8 15.8 0 0 1 300.4 114.3" fill="none" stroke="#f5f5f0" strokeOpacity="0.28" strokeWidth="1.1" strokeLinecap="round" />
            <g id="compressorWheel" ref={compressorWheel}>
              {COMPRESSOR_WHEEL}
            </g>
            {CHARGE_PIPE}
          </g>
          {DOWNPIPE}
          {EXHAUST_CAN}
        </g>

        {BELT}

        {/* combustion chamber glow (behind the piston crown) */}
        <ellipse id="chamberGlow" ref={chamberGlow} cx="210" cy="66" rx="46" ry="20" fill="url(#gGlow)" opacity="0" />

        {/* flywheel / crank pulley (behind the web) */}
        <g id="pulley" ref={pulley}>
          {PULLEY}
        </g>

        {/* crankshaft: counterweight + pin, all driven by one rotate() */}
        <g id="crank" ref={crank}>
          {CRANK}
        </g>

        {/* con-rod: drawn along +x at exact length L, then rotated onto the pin */}
        <g id="rod" ref={rod}>
          {ROD}
        </g>

        {/* piston: local origin = wrist pin */}
        <g id="piston" ref={piston}>
          {PISTON_SKIRT}
          <rect
            id="crownHeat"
            ref={crownHeat}
            className="crown-heat"
            x="-31"
            y="-40"
            width="62"
            height="12"
            fill="url(#gHeat)"
            opacity="0"
          />
          {PISTON_PIN}
        </g>

        {/* spark plug + ignition */}
        {PLUG}
        <g id="spark" ref={spark} opacity="0">
          {SPARK}
        </g>

        {/* distributor: rotor turns at half crank speed (4-cyl) */}
        <g id="dist">
          {DISTRIBUTOR}
          <g id="rotor" ref={rotor}>
            <rect x="84.5" y="74" width="3" height="26" fill="#f59e0b" opacity="0.9" />
          </g>
          <circle cx="86" cy="87" r="4" fill="#0c0c0e" stroke="#4a4a52" />
        </g>

        {/* exhaust puff */}
        <g id="puff" ref={puff} opacity="0">
          {PUFF}
        </g>
      </svg>
    ),
    [className]
  )

  return (
    <>
      {engine}
      {KINEMATICS_OVERLAY}
    </>
  )
}
