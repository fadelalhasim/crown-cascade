/** Easing functions: t in [0, 1] → progress (may overshoot for back/elastic). */
export type Ease = (t: number) => number;

const PI = Math.PI;
const c4 = (2 * PI) / 3;
const c5 = (2 * PI) / 4.5;

const bounceOut: Ease = (t) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

/** Back easing with a configurable overshoot (1.70158 is the classic amount). */
export const backOut =
  (s = 1.70158): Ease =>
  (t) =>
    1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2);
export const backIn =
  (s = 1.70158): Ease =>
  (t) =>
    (s + 1) * t * t * t - s * t * t;
export const backInOut = (s = 1.70158): Ease => {
  const k = s * 1.525;
  return (t) =>
    t < 0.5
      ? (Math.pow(2 * t, 2) * ((k + 1) * 2 * t - k)) / 2
      : (Math.pow(2 * t - 2, 2) * ((k + 1) * (t * 2 - 2) + k) + 2) / 2;
};

export const ease = {
  linear: ((t) => t) as Ease,
  quadIn: ((t) => t * t) as Ease,
  quadOut: ((t) => 1 - (1 - t) * (1 - t)) as Ease,
  quadInOut: ((t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)) as Ease,
  cubicIn: ((t) => t * t * t) as Ease,
  cubicOut: ((t) => 1 - Math.pow(1 - t, 3)) as Ease,
  cubicInOut: ((t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)) as Ease,
  quartIn: ((t) => t * t * t * t) as Ease,
  quartOut: ((t) => 1 - Math.pow(1 - t, 4)) as Ease,
  quartInOut: ((t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2)) as Ease,
  sineIn: ((t) => 1 - Math.cos((t * PI) / 2)) as Ease,
  sineOut: ((t) => Math.sin((t * PI) / 2)) as Ease,
  sineInOut: ((t) => -(Math.cos(PI * t) - 1) / 2) as Ease,
  expoIn: ((t) => (t === 0 ? 0 : Math.pow(2, 10 * t - 10))) as Ease,
  expoOut: ((t) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t))) as Ease,
  expoInOut: ((t) =>
    t === 0 ? 0 : t === 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2) as Ease,
  backIn: backIn(),
  backOut: backOut(),
  backInOut: backInOut(),
  elasticOut: ((t) => (t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1)) as Ease,
  elasticIn: ((t) => (t === 0 ? 0 : t === 1 ? 1 : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 10.75) * c4))) as Ease,
  elasticInOut: ((t) =>
    t === 0
      ? 0
      : t === 1
        ? 1
        : t < 0.5
          ? -(Math.pow(2, 20 * t - 10) * Math.sin((20 * t - 11.125) * c5)) / 2
          : (Math.pow(2, -20 * t + 10) * Math.sin((20 * t - 11.125) * c5)) / 2 + 1) as Ease,
  bounceOut,
  bounceIn: ((t) => 1 - bounceOut(1 - t)) as Ease,
  bounceInOut: ((t) => (t < 0.5 ? (1 - bounceOut(1 - 2 * t)) / 2 : (1 + bounceOut(2 * t - 1)) / 2)) as Ease,
} satisfies Record<string, Ease>;

export type EaseName = keyof typeof ease;

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
