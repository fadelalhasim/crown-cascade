/**
 * A tiny scheduler driven by game time (the clock's scaled delta), for UI
 * sequences like the win screen: slow motion slows it down and hit-stop
 * pauses it, exactly like the board.
 */
export class Timeline {
  private items: { at: number; fn: () => void }[] = [];
  /** Seconds of game time since the timeline started. */
  time = 0;

  /** Runs [fn] after [seconds] of game time. */
  at(seconds: number, fn: () => void): void {
    this.items.push({ at: this.time + seconds, fn });
  }

  /** Calls [fn] every frame with progress 0 → 1 over [seconds], then [done]. */
  over(seconds: number, fn: (p: number) => void, done?: () => void): void {
    const start = this.time;
    const tick = () => {
      const p = Math.min(1, (this.time - start) / seconds);
      fn(p);
      if (p < 1) this.items.push({ at: this.time, fn: tick });
      else done?.();
    };
    this.items.push({ at: this.time, fn: tick });
  }

  get pending(): number {
    return this.items.length;
  }

  clear(): void {
    this.items = [];
    this.time = 0;
  }

  /** Advances by [dt] seconds of game time and runs everything due. */
  update(dt: number): void {
    if (!this.items.length) return;
    this.time += dt;
    const due = this.items.filter((i) => i.at <= this.time);
    if (!due.length) return;
    this.items = this.items.filter((i) => i.at > this.time);
    for (const i of due) i.fn();
  }
}
