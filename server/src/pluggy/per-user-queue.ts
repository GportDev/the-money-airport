/** Runs one piece of work at a time for each User, in the order it was asked for. */
export class PerUserQueue {
	private readonly last = new Map<string, Promise<unknown>>();

	async run<T>(userId: string, work: () => Promise<T>): Promise<T> {
		const previous = this.last.get(userId) ?? Promise.resolve();
		const current = previous.then(work);
		const settled = current.catch(() => undefined);
		this.last.set(userId, settled);
		try {
			return await current;
		} finally {
			if (this.last.get(userId) === settled) this.last.delete(userId);
		}
	}
}
