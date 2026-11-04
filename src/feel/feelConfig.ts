/**
 * Every game-feel number in one place: timings (seconds), easing choices,
 * particle counts and camera strengths. Positions and distances are in cells
 * unless noted. Tune here; no other file should hard-code a feel value.
 */

export type Quality = 'high' | 'medium' | 'low';

export const FEEL = {
  /** Global multipliers (the live tuning panel's "strength" sliders). */
  scale: {
    /** Particle counts (on top of the quality tier). */
    particles: 1,
    /** Camera shake trauma. */
    shake: 0.55,
    /** Combo hit-stop length. */
    hitStop: 0.5,
    /** Punch zoom amount. */
    punch: 0.6,
  },

  time: {
    /** Longest frame step; longer gaps (tab switches) are clamped. */
    maxDt: 1 / 20,
  },

  quality: {
    /** A frame slower than this counts as slow for auto quality. */
    slowFrame: 1 / 45,
    /** Seconds of mostly slow frames before stepping the tier down. */
    downAfter: 2.5,
    /** Seconds of fast frames before trying a higher tier again. */
    upAfter: 30,
    /**
     * Board canvas devicePixelRatio cap per tier (sharpness vs fill rate).
     * Measured on a Redmi K40 Gaming (DPR 2.75): at 2.5 the high tier dropped
     * frames in big combos; at 2.0 it held 60 fps with no visible difference.
     */
    dprCap: { high: 2, medium: 1.75, low: 1.5 } as Record<Quality, number>,
    /** The full-screen effects canvas (soft sparkles, flying icons) needs far less. */
    overlayDprCap: { high: 1.5, medium: 1.25, low: 1 } as Record<Quality, number>,
  },

  /** Frame pacing on high-refresh displays (see feel/pacing.ts). */
  pacing: {
    /** Seconds of missed display frames (in auto) before falling back to an even 60. */
    missBudget: 2,
    /** Seconds at 60 before trying the display's full rate again. */
    retryAfter: 45,
  },

  camera: {
    /** Trauma lost per second (shake = trauma²). */
    traumaDecay: 1.6,
    /** Noise speed of the shake wobble. */
    shakeFrequency: 26,
    /** Offset at full trauma, in cells. */
    maxShakeOffset: 0.32,
    /** Rotation at full trauma, in radians. */
    maxShakeAngle: 0.02,
    /** How fast zoom and recoil return (per second, exponential). */
    returnSpeed: 9,
  },

  /**
   * Damped springs (stiffness k, damping c, mass 1). Lower damping = more
   * wobble; higher stiffness = faster. Critical damping is 2·√k.
   */
  spring: {
    /** Tiles settling after a swap or landing: 1-2 soft wobbles. */
    settle: { stiffness: 520, damping: 30 },
    /** Neighbors' sympathetic jiggle when a tile lands next to them. */
    jiggle: { stiffness: 620, damping: 26 },
    /** The dragged tile following the finger. */
    drag: { stiffness: 1100, damping: 48 },
    /** Board ripples from blasts (push out, swing back). */
    ripple: { stiffness: 320, damping: 13 },
    /** HUD and UI bounces. */
    ui: { stiffness: 520, damping: 16 },
  },

  touch: {
    /** Press scale and its duration (ease-out-back). */
    pressScale: 1.12,
    pressTime: 0.08,
    /** How far a tile follows the finger before a swap commits (cells). */
    dragFollow: 0.25,
    /** Drag distance that commits a swap (cells). */
    dragCommit: 0.35,
    /** ...but never less / more than this physical distance (mm), whatever the screen density. */
    dragMinMm: 2.5,
    dragMaxMm: 7,
    /** Release back to rest. */
    releaseTime: 0.12,
  },

  swap: {
    /** Both tiles compress toward each other before moving (anticipation). */
    anticipation: 0.02,
    /** How much they compress during anticipation (fraction). */
    anticipationSquash: 0.05,
    /** Valid swap duration (ease-in-out-cubic). */
    time: 0.21,
    /** Stretch along the path at full speed (scaleX × scaleY stays 1). */
    stretch: 0.05,
    /** Arc height while the tiles pass each other (cells). */
    arc: 0.1,
    /** Scale of the leading / trailing tile at the middle of the swap. */
    leadScale: 1.07,
    trailScale: 0.96,
    /** Small settle overshoot at the end (back easing strength). */
    settleOvershoot: 1.5,
    settleTime: 0.12,
  },

  invalid: {
    /** Tiles travel this fraction of the way, then return (ease-out-back). */
    reach: 0.5,
    outTime: 0.11,
    backTime: 0.2,
    /** Horizontal nope-shake: amplitude in px and duration. */
    shakePx: 2.5,
    shakeTime: 0.15,
  },

  fall: {
    /** Gravity in cells/s² and terminal speed in cells/s. */
    gravity: 58,
    maxSpeed: 17,
    /** Stagger per column and per row (seconds), so falls look natural. */
    columnStagger: 0.018,
    rowStagger: 0.02,
    /** Extra stagger cap so long refills don't wait forever. */
    maxStagger: 0.24,
  },

  land: {
    /** Squash on landing (width grows by this, height shrinks to keep volume). */
    squash: 0.08,
    time: 0.16,
    /** Minimum fall distance (cells) that squashes and ticks. */
    minFall: 0.6,
    /** Landing ticks per frame at most. */
    maxTicksPerFrame: 2,
  },

  refill: {
    /** New tiles fade/scale in from this size as they enter. */
    startScale: 0.85,
    fadeTime: 0.14,
  },

  /**
   * Idle motion (Phase C: calm). The board should look alive only on a close
   * look: rare, small, slow details, never in sync, and only a small share
   * of tiles moving at once. Specials breathe gently; nothing shines.
   */
  idle: {
    /** Seconds between idle details per tile (each tile is phase-shifted, ±25%). */
    every: 9,
    /** Length of one idle detail (s): longer = slower and calmer. */
    time: 0.95,
    /** Multiplier on each tile type's detail amplitude (1 = Phase B). */
    amp: 0.55,
    /** At most this share of the board's tiles in an idle detail at once. */
    maxActive: 0.05,
    /** Seconds between two idle details starting (time-based, so the refresh rate doesn't matter). */
    startGap: 1 / 60,
    /** Breathing of special pieces: scale amplitude and speed (rad/s). */
    breathe: 0.02,
    breatheSpeed: 2.2,
    /** Resting spin of the propeller and the light ball (rad/s). */
    propellerSpin: 1.1,
    lightSpin: 0.7,
  },

  /**
   * Vibration patterns (ms, or on/off lists) for the Phase C interface. All of
   * them go through settings.vibrate, so the vibration setting turns them off.
   */
  haptics: {
    /** Quiet time after each vibration before another may start (ms): no smeared buzzing. */
    minGap: 40,
    /** In-level boosters, on impact. */
    hammer: 28 as number | number[],
    arrow: 16 as number | number[],
    cannon: [30, 30, 14] as number | number[],
    shuffle: [10, 40, 10, 40, 10] as number | number[],
    /** Aiming starts. */
    aim: 8 as number | number[],
    /** Out of moves: the "almost!" beat, then extra moves bought. */
    almost: [18, 60, 18] as number | number[],
    extraMoves: 30 as number | number[],
    /** A tutorial finished (not skipped). */
    lesson: [12, 40, 22] as number | number[],
    /** A castle part builds in. */
    build: [20, 40, 20] as number | number[],
    /** The daily reward is claimed. */
    daily: [15, 50, 25] as number | number[],
    /** A level unlocks on the map; a star lands on a node. */
    unlock: [20, 40, 30] as number | number[],
    star: 15,
  },

  /** The level map (Phase C). */
  map: {
    /** The glide up the road to the current level when the map opens (s). */
    scrollTime: 0.7,
    /** After a win: when the first star lands, the gap between stars, and the road drawing on. */
    landDelay: 0.75,
    starGap: 0.32,
    drawTime: 0.7,
  },

  /** Out of moves: the "almost!" beat before the +moves offer (Phase C). */
  offer: {
    /** Seconds the remaining goals gather over the calm board before the offer opens. */
    almostTime: 1.25,
    /** Stagger between goal icons popping in (s). */
    goalStagger: 0.12,
  },

  /** In-level boosters: aiming and activation (Phase C). */
  boosters: {
    /** The board dims this much while a booster is being aimed. */
    dim: 0.26,
    /** Brightness of the cells the aimed booster would hit. */
    aimAlpha: 0.28,
    /** Hammer wind-up + swing (s) before it strikes, and how long it lingers after. */
    hammerSwing: 0.22,
    hammerLinger: 0.18,
    /** The arrow is drawn back / the cannon fires for this long before the line clears. */
    arrowDraw: 0.12,
    cannonFire: 0.1,
    /** Tiles lift before the shuffle swirls them. */
    shuffleLift: 0.16,
  },

  /** Tutorials (spotlight on "look" steps, caption outside the board). */
  tutor: {
    /** The spotlight fades in this long after the caption appears (s). */
    fadeDelay: 0.15,
    /** Seconds after a level starts (the board drops in) before its first tutorial. */
    startDelay: 0.7,
  },

  /** The hint: no glow, no sparkle, no text; just a calm nudge that repeats. */
  hint: {
    /** Seconds without input before a hint shows. */
    after: 5,
    /** A tutorial's move starts nudging this soon after a step or a touch. */
    lessonAfter: 0.5,
    /** One nudge (toward each other and back, twice) lasts this long (s)... */
    nudgeTime: 0.75,
    /** ...and repeats every this many seconds. */
    every: 2.6,
    /** How far hinted tiles nudge toward each other (cells). */
    nudge: 0.11,
    /** A special to tap hops up this far instead (cells). */
    hop: 0.09,
    /** Reduced motion: a soft still outline instead of motion. */
    outlineAlpha: 0.55,
  },

  /**
   * Tile personalities by color index (0 heart, 1 drop, 2 leaf, 3 star,
   * 4 gem, 5 flower): how each pops (all within ~220 ms), its idle detail,
   * and the scale degree its pop sound sits on (so mixed matches form a chord).
   */
  tiles: {
    pop: ['puff', 'splash', 'spin', 'sparkle', 'shatter', 'split'] as const,
    /** Idle details are motion only (no shine): see Renderer.idleDetail. */
    idle: ['beat', 'bob', 'sway', 'spin', 'rock', 'turn'] as const,
    /** Pop sound: chord tone (scale steps above the cascade note) and timbre. */
    chordStep: [0, 2, 4, 1, 3, 5],
    timbre: ['soft', 'drip', 'pluck', 'bell', 'glass', 'chime'] as const,
  },

  match: {
    /** Pre-pop swell and its time. */
    swell: 1.14,
    swellTime: 0.08,
    /** Pop (shrink + fade) time. */
    popTime: 0.2,
    shards: 7,
    sparkles: 4,
    flashTime: 0.1,
    ringTime: 0.28,
    ringRadius: 0.75,
  },

  merge: {
    /** Matched tiles pulled toward the new special's cell. */
    pullTime: 0.18,
    flashTime: 0.18,
    /** New special pops in with this overshoot. */
    appearTime: 0.36,
    appearOvershoot: 2,
    burst: 16,
  },

  particles: {
    /** Hard caps per quality tier. */
    cap: { high: 1500, medium: 700, low: 250 } as Record<Quality, number>,
    /** Multiplier on every emitter count per tier. */
    countScale: { high: 1, medium: 0.6, low: 0.3 } as Record<Quality, number>,
    gravity: 16,
  },

  obstacles: {
    splinters: 9,
    leaves: 7,
    iceShards: 10,
    eggSparkles: 14,
    carpetRipple: 0.35,
    chestCoins: 8,
  },

  /**
   * Pieces hit by a power-up are knocked off the board instead of shrinking away:
   * a white hit-flash, then they fly out from the blast, spin and fall with gravity.
   */
  toss: {
    /** Lifetime of a knocked piece (s). */
    time: 0.8,
    /** Outward speed from the blast (cells/s) and the upward kick (cells/s). */
    speed: 2.6,
    lift: 5.6,
    gravity: 22,
    /** Spin (rad/s), random sign; and how long the white hit-flash lasts (s). */
    spin: 5,
    flash: 0.08,
    /** Size at launch (a pop toward the camera) and at the end. */
    scaleUp: 1.22,
    scaleEnd: 0.55,
  },

  rocket: {
    /** Anticipation before a player-fired special (rockets: short and sharp). */
    windUp: 0.1,
    /** Motion-blur copies behind each head, and their spacing (seconds back). */
    blurCopies: 2,
    blurGap: 0.012,
    windUpScale: 1.2,
    /** Heads move at the logic's LINE_STEP (board.ts), so no speed here. */
    trailSparks: 2,
    /** Trail emissions per second (halved on low); time-based, so 120 Hz looks the same as 60 Hz. */
    trailRate: 60,
    shake: 0.18,
  },

  bomb: {
    /** Heavy: a longer swell before it goes off. */
    windUp: 0.16,
    /** Lingering scorch glow after the blast. */
    afterglow: 0.45,
    ringTime: 0.5,
    ringRadius: 2.7,
    debris: 18,
    /** Nearby untouched tiles pushed outward (cells) and spring back. */
    push: 0.16,
    pushRadius: 3.6,
    shake: 0.42,
  },

  propeller: {
    liftTime: 0.16,
    /** Must match the logic's PROP_FLIGHT. */
    flight: 0.65,
    arcHeight: 1.6,
    diveScale: 1.5,
    /** Playful flight: wobble (cells) and how far it banks into turns (radians). */
    wobble: 0.05,
    bank: 0.4,
    shake: 0.2,
  },

  light: {
    chargeTime: 0.26,
    /** Beams follow the music grid; the whole volley must fit in this many seconds. */
    volleyMax: 1.4,
    /** Beams leave on the logic's target schedule (0.02 s apart, 0.04 s for conversions). */
    beamLife: 0.36,
    shake: 0.3,
  },

  chain: {
    /** Visual link drawn from a special to one it sets off. */
    linkTime: 0.18,
  },

  /** Combo strength tiers: hit-stop, trauma, zoom, flash alpha, vibration. */
  combos: {
    small: { hitStop: 0.035, trauma: 0.32, punch: 0.02, flash: 0.15, vibrate: [20], recoil: 0.03 },
    medium: { hitStop: 0.045, trauma: 0.5, punch: 0.028, flash: 0.22, vibrate: [30, 30, 40], recoil: 0.045 },
    big: { hitStop: 0.055, trauma: 0.68, punch: 0.032, flash: 0.3, vibrate: [40, 30, 60], recoil: 0.06 },
    huge: { hitStop: 0.07, trauma: 0.85, punch: 0.036, flash: 0.4, vibrate: [60, 40, 80, 40, 120], recoil: 0.08 },
  },

  /** Audio timing options. */
  audio: {
    /** Snap combo stingers to the music's next 16th note (off: it can feel laggy). */
    quantize: false,
    /** Never delay a stinger by more than this (s). */
    maxQuantizeDelay: 0.04,
  },

  /** Board reactions (the reward that replaced praise text). */
  react: {
    /** Ripple wave speed (cells/s) and outward kick (cells/s at the center). */
    rippleSpeed: 22,
    rippleKick: 3.2,
    /** Ripple reach (cells) per unit of strength. */
    rippleReach: 4.5,
    /** Chain count where cascade energy reaches full (x2 subtle, x5+ clear). */
    energyFull: 6,
    /** Energy rise speed and how long it takes to calm down after the board settles. */
    energyRise: 6,
    energyCalm: 0.6,
    /** Light rays behind the board appear from this energy (≈ chain x6). */
    raysFrom: 0.8,
    /** Tiles around a new special lean in by this (cells/s kick). */
    birthLean: 1.6,
    /** Moves left that start the last-moves tension. */
    tensionAt: 3,
    vignette: 0.32,
    /** Longest a single clearing pass may run (s); longer spectacles are compressed. */
    spectacleCap: 1.5,
  },

  cascade: {
    /** Each cascade raises match pitch by one step of this scale (semitones). */
    scale: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24],
    /** Effect intensity added per cascade (capped). */
    intensityStep: 0.08,
    maxIntensity: 1.6,
  },

  /** The only big text on the board: "Level complete!" (entrance time and tilt in radians). */
  banner: {
    enter: 0.28,
    tilt: 0.12,
  },

  score: {
    /** Floating numbers: small, soft, quick, never covering the action. */
    floatRise: 0.7,
    floatTime: 0.6,
    floatScale: 0.72,
    floatAlpha: 0.85,
    /** At most this many numbers per pass (big cascades merge into one). */
    maxFloats: 2,
    /** Floats closer than this (cells) within one pass merge into one. */
    mergeDist: 1.6,
    /** Score counter roll-up speed (fraction of the gap per second). */
    rollRate: 8,
  },

  goals: {
    flyTime: 0.55,
    flyStagger: 0.05,
    /** Max flying icons per pass (more just count). */
    maxFlying: 14,
    arc: 0.35,
    /** A goal with this many or fewer left breathes gently in the HUD (attention budget). */
    nearAt: 3,
  },

  moves: {
    warnAt: 5,
  },

  bonus: {
    bannerTime: 1.0,
    convertGap: 0.08,
  },

  win: {
    starGap: 0.38,
    starDrop: 0.45,
    fireworks: 6,
    coinFly: 10,
  },

  /** Interface timings (applied to CSS through custom properties at startup). */
  ui: {
    /** Seconds a short note (a locked booster) stays in the caption above the board. */
    noteTime: 1.8,
    pressScale: 0.94,
    popupIn: 0.32,
    popupOut: 0.14,
    counterRoll: 0.6,
  },
};
