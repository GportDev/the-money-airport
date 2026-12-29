const BRASILIA_OFFSET_MS = -3 * 3_600_000;

/** The day in Brasília at a moment Pluggy gives in UTC. Brazil has had no summer time since 2019. */
export function brasiliaDate(instant: string | Date) {
	return new Date(new Date(instant).getTime() + BRASILIA_OFFSET_MS).toISOString().slice(0, 10);
}
