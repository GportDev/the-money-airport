/** `actual` names whose Money the middle column shows, like "Ana spent". */
export function BudgetColumnLabels({ actual = "Actual" }: { actual?: string }) {
	return (
		<div
			aria-hidden
			className="hidden justify-end pr-12 pl-3 text-xs text-muted-foreground sm:flex"
		>
			<span className="grid w-80 grid-cols-3 gap-3 text-right">
				<span>Planned</span>
				<span className="truncate">{actual}</span>
				<span>Remaining</span>
			</span>
		</div>
	);
}
