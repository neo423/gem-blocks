/** A repeatable random stream (mulberry32). Saving `state` lets a round continue with the same gems to come. */
export class SeededRandom {
  constructor(public state: number) {}

  next = () => {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x100000000;
  };
}
