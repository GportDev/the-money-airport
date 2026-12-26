export function groupBy<T, K>(rows: T[], keyOf: (row: T) => K) {
	const groups = new Map<K, T[]>();
	for (const row of rows) {
		const key = keyOf(row);
		groups.set(key, [...(groups.get(key) ?? []), row]);
	}
	return groups;
}
