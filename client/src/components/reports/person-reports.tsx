import type { ReactNode } from "react";
import { NothingMarked } from "@/components/household/nothing-marked";
import type { PersonView } from "@/hooks/use-person-view";
import { useIncomeVsExpenses } from "@/hooks/use-reports";
import type { ReportScope } from "@/types";

type Props = { view: PersonView; scope: ReportScope; children: ReactNode };

/** The reports that follow the picker, or one empty state when the person has nothing at all. */
export function PersonReports({ view, scope, children }: Props) {
	const months = useIncomeVsExpenses(scope).data?.months;
	const isEmpty = months?.every((month) => month.income === 0 && month.expenses === 0) ?? false;
	if (view.person && isEmpty) {
		return <NothingMarked view={view} className="desk:col-span-full" />;
	}
	return children;
}
