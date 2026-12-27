export function positiveLimit(value: number, label: string, maximum = 1_000_000, minimum = 1) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new Error(`Invalid ${label}`);
  return value;
}

export class TokenBucket {
  private tokens: number;
  private updated: number;
  private readonly rate: number;
  private readonly burst: number;
  private readonly now: () => number;
  constructor(rate: number, burst: number, now: () => number = () => performance.now()) {
    this.rate = rate;
    this.burst = burst;
    this.now = now;
    positiveLimit(rate, "token rate");
    positiveLimit(burst, "token burst");
    this.tokens = burst;
    this.updated = now();
  }
  take(): boolean {
    const time = this.now();
    this.tokens = Math.min(
      this.burst,
      this.tokens + (Math.max(0, time - this.updated) * this.rate) / 1000,
    );
    this.updated = time;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
}
