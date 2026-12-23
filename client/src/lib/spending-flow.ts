import { BUDGET_GROUP_LABELS } from "@/lib/budget";
import { seriesColor } from "@/lib/chart";
import type { BudgetGroupKey, CategoryTotal, SpendingByCategoryReport } from "@/types";

export type FlowNode = {
	name: string;
	value: number;
	/** 0-1 share of the flow's total. */
	share: number;
	fill: string;
	/** Labels on the left half read rightward from the node, the rest leftward into it. */
	labelSide: "left" | "right";
	/** Set on Category nodes; opens its Transactions. */
	category?: CategoryTotal;
};

export type FlowLink = { source: number; target: number; value: number };

export type SpendingFlow = {
	nodes: FlowNode[];
	links: FlowLink[];
	/** Rows in the tallest column. */
	rows: number;
};

const GROUPS: { key: BudgetGroupKey; fill: string }[] = [
	{ key: "fixed", fill: seriesColor(1) },
	{ key: "flexible", fill: seriesColor(0) },
	{ key: "non_monthly", fill: seriesColor(3) },
];

function sumTotals(rows: CategoryTotal[]) {
	return rows.reduce((sum, row) => sum + row.total, 0);
}

/**
 * Income Categories → one total → budget groups → expense Categories. Both sides must add up,
 * so what income does not cover comes in as "Over income" and what is not spent leaves as
 * "Left over".
 */
export function buildSpendingFlow(report: SpendingByCategoryReport): SpendingFlow {
	const income = sumTotals(report.income);
	const spending = sumTotals(report.categories);
	const total = Math.max(income, spending);
	const isOverIncome = spending > income;
	const nodes: FlowNode[] = [];
	const links: FlowLink[] = [];

	function addNode(node: Omit<FlowNode, "share">) {
		nodes.push({ ...node, share: total === 0 ? 0 : node.value / total });
		return nodes.length - 1;
	}
	function addLink(source: number, target: number, value: number) {
		links.push({ source, target, value });
	}
	function addCategory(row: CategoryTotal, labelSide: FlowNode["labelSide"]) {
		return addNode({
			name: row.categoryName,
			value: row.total,
			fill: row.color,
			labelSide,
			category: row,
		});
	}

	const hub = addNode({
		name: isOverIncome ? "Spending" : "Income",
		value: total,
		fill: isOverIncome ? "var(--muted-foreground)" : "var(--positive)",
		labelSide: "right",
	});
	for (const row of report.income) {
		addLink(addCategory(row, "right"), hub, row.total);
	}
	if (isOverIncome) {
		const over = { value: spending - income, fill: "var(--negative)" };
		addLink(addNode({ name: "Over income", labelSide: "right", ...over }), hub, over.value);
	}
	if (income > spending) {
		const left = { value: income - spending, fill: "var(--positive)" };
		addLink(hub, addNode({ name: "Left over", labelSide: "left", ...left }), left.value);
	}

	const groups = GROUPS.map((group) => {
		const rows = report.categories.filter((row) => row.group === group.key);
		return { ...group, rows, value: sumTotals(rows) };
	})
		.filter((group) => group.value > 0)
		.sort((a, b) => b.value - a.value);
	for (const group of groups) {
		const groupNode = addNode({
			name: BUDGET_GROUP_LABELS[group.key],
			value: group.value,
			fill: group.fill,
			labelSide: "left",
		});
		addLink(hub, groupNode, group.value);
		for (const row of group.rows) {
			addLink(groupNode, addCategory(row, "left"), row.total);
		}
	}

	return { nodes, links, rows: Math.max(report.categories.length, report.income.length + 1) };
}

/** "4%", or "<1%" for a share that would round to nothing. */
export function shareLabel(share: number) {
	const percent = Math.round(share * 100);
	return percent === 0 && share > 0 ? "<1%" : `${percent}%`;
}
