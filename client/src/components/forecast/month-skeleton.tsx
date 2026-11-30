import { Skeleton, SkeletonCard, SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";

export function MonthSkeleton() {
	return (
		<SkeletonGroup label="Loading month" className="flex flex-col gap-4">
			<div className="grid gap-3 sm:grid-cols-5">
				{["opening", "in", "out", "closing", "lowest"].map((stat) => (
					<SkeletonCard key={stat}>
						<Skeleton className="h-7 w-28" />
					</SkeletonCard>
				))}
			</div>
			<SkeletonCard>
				<Skeleton className="h-64 w-full" />
			</SkeletonCard>
			{["first", "second", "third"].map((group) => (
				<SkeletonCard key={group}>
					<SkeletonRows count={2} />
				</SkeletonCard>
			))}
		</SkeletonGroup>
	);
}
