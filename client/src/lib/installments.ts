/** "Jun 2027" for a `YYYY-MM` month. */
export function monthYearLabel(month: string) {
	return new Intl.DateTimeFormat("en-US", {
		month: "short",
		year: "numeric",
		timeZone: "UTC",
	}).format(new Date(`${month}-01T00:00:00Z`));
}
