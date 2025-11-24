// TODO use it later
/**
 * Simple rate limiter for provider requests
 */
class RateLimiter {
	private tokens: number;
	private lastRefill: number;

	constructor(
		private capacity: number,
		private refillRate: number,
	) {
		this.tokens = capacity;
		this.lastRefill = Date.now();
	}

	async acquire(): Promise<void> {
		this.refill();

		if (this.tokens > 0) {
			this.tokens--;
			return;
		}

		// Wait for next token
		const waitTime = 1000 / this.refillRate;
		await new Promise((resolve) => setTimeout(resolve, waitTime));
		return this.acquire();
	}

	private refill(): void {
		const now = Date.now();
		const timePassed = now - this.lastRefill;
		const tokensToAdd = Math.floor((timePassed / 1000) * this.refillRate);

		if (tokensToAdd > 0) {
			this.tokens = Math.min(this.capacity, this.tokens + tokensToAdd);
			this.lastRefill = now;
		}
	}
}
