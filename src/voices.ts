/**
 * Decides whether a sound may start, so big cascades don't stack dozens of
 * identical voices into noise: a per-sound cooldown, a per-sound voice cap
 * and a global voice cap. Pure logic (no Web Audio) so it can be tested.
 */

export interface VoiceRule {
  /** Minimum seconds between two starts of this sound. */
  cooldown: number;
  /** Most voices of this sound playing at once. */
  max: number;
}

const DEFAULT_RULE: VoiceRule = { cooldown: 0.02, max: 4 };

export class VoiceLimiter {
  private ends = new Map<string, number[]>();
  private lastStart = new Map<string, number>();
  private all: number[] = [];

  constructor(
    private readonly rules: Record<string, VoiceRule> = {},
    /** Simultaneous voices allowed (lowered on the low quality tier). */
    public maxVoices = 28,
  ) {}

  /** Voices still sounding at time [now] (for the debug overlay). */
  active(now: number): number {
    this.prune(now);
    return this.all.length;
  }

  /**
   * Asks to start [name] at [now] for [duration] seconds. Returns false (and
   * records nothing) when it would break a rule.
   */
  request(name: string, now: number, duration: number): boolean {
    const rule = this.rules[name] ?? DEFAULT_RULE;
    this.prune(now);
    const last = this.lastStart.get(name);
    if (last !== undefined && now - last < rule.cooldown) return false;
    const mine = this.ends.get(name) ?? [];
    if (mine.length >= rule.max) return false;
    if (this.all.length >= this.maxVoices) return false;
    const end = now + duration;
    mine.push(end);
    this.ends.set(name, mine);
    this.all.push(end);
    this.lastStart.set(name, now);
    return true;
  }

  private prune(now: number): void {
    if (this.all.length) this.all = this.all.filter((e) => e > now);
    for (const [k, list] of this.ends) {
      const live = list.filter((e) => e > now);
      if (live.length !== list.length) this.ends.set(k, live);
    }
  }
}
