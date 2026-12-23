import { SkeletonCard, SkeletonGroup } from "@/components/ui/skeleton";

const ROW_CARDS = ["income", "top", "net"];

export function ReportsSkeleton() {
	return (
		<SkeletonGroup label="Loading reports" className="grid grid-cols-1 gap-4 desk:grid-cols-3">
			<SkeletonCard className="h-[34rem] desk:col-span-full" />
			{ROW_CARDS.map((card) => (
				<SkeletonCard key={card} className="h-72" />
			))}
			<SkeletonCard className="h-72 desk:col-span-full" />
		</SkeletonGroup>
	);
}
