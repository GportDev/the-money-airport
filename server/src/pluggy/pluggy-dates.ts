const BRASILIA_OFFSET_MS = -3 * 3_600_000;

/** Bill dates are plain days that Pluggy writes as midnight UTC. */
export function billDate(value: string) {
	const isPlainDay = !value.includes("T") || value.includes("T00:00:00");
	return isPlainDay ? value.slice(0, 10) : brasiliaDate(value);
}

/** The day in Brasília at a moment Pluggy gives in UTC. Brazil has had no summer time since 2019. */
export function brasiliaDate(instant: string | Date) {
	return new Date(new Date(instant).getTime() + BRASILIA_OFFSET_MS).toISOString().slice(0, 10);
}
