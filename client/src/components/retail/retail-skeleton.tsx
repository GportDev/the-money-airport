import { Skeleton, SkeletonGroup, SkeletonRows } from "@/components/ui/skeleton";

export function RetailSkeleton() {
	return (
		<SkeletonGroup label="Loading Retail Sync" className="flex flex-col gap-4">
			<Skeleton className="h-11 w-full rounded-2xl" />
			<Skeleton className="h-16 w-full rounded-xl" />
			<SkeletonRows count={6} />
		</SkeletonGroup>
	);
}
