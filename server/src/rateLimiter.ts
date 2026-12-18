/**
 * Lightweight sliding-window rate limiter per socket & event category.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  allow(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const cutoff = now - windowMs;
    const timestamps = this.buckets.get(key) ?? [];
    const recent = timestamps.filter((t) => t > cutoff);

    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }

    recent.push(now);
    this.buckets.set(key, recent);
    return true;
  }

  clearPrefix(prefix: string): void {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
