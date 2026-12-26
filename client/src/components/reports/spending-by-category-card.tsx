import { ReportCard } from "@/components/reports/report-card";
import { SpendingFlowChart } from "@/components/reports/spending-flow-chart";
import { useSpendingByCategory } from "@/hooks/use-reports";
import { reportStatus } from "@/lib/report-status";
import type { CategoryTotal, ReportScope } from "@/types";

type Props = {
	scope: ReportScope;
	onSelect: (category: CategoryTotal) => void;
};

export function SpendingByCategoryCard({ scope, onSelect }: Props) {
	const spending = useSpendingByCategory(scope);
	return (
		<ReportCard
			onRetry={() => void spending.refetch()}
			title="Spending by category"
			info="Where income in this range went, by budget group and category. Percentages are shares of income, or of spending when it is higher. Transfers are left out."
			status={reportStatus(spending, (report) => report.categories.length === 0)}
			omittedCurrencies={spending.data?.omittedCurrencies}
			emptyMessage="No spending in this range."
			className="desk:col-span-full"
			skeletonClassName="h-[30rem]"
		>
			{spending.data ? <SpendingFlowChart report={spending.data} onSelect={onSelect} /> : null}
		</ReportCard>
	);
}
