import { useMemo } from "react";
import { ResponsiveContainer, Sankey } from "recharts";
import { FlowLinkShape } from "@/components/reports/flow-link-shape";
import { FlowNodeShape } from "@/components/reports/flow-node-shape";
import { buildSpendingFlow } from "@/lib/spending-flow";
import type { CategoryTotal, SpendingByCategoryReport } from "@/types";

const NODE_WIDTH = 14;
/** Room for a one-line label beside a node too thin to hold it. */
const NODE_GAP = 24;
const BANDS_HEIGHT = 300;

type Props = {
	report: SpendingByCategoryReport;
	onSelect: (category: CategoryTotal) => void;
};

/** Money from income Categories through budget groups to expense Categories, as a Sankey. */
export function SpendingFlowChart({ report, onSelect }: Props) {
	const flow = useMemo(() => buildSpendingFlow(report), [report]);
	const currency = report.baseCurrency;

	function categoryOfLink(index: number) {
		const link = flow.links[index];
		if (!link) return undefined;
		return flow.nodes[link.target]?.category ?? flow.nodes[link.source]?.category;
	}

	return (
		<figure aria-label="Spending by category chart" className="overflow-x-auto">
			{/* Inline style: the height follows how many Categories have to fit. */}
			<div className="min-w-[52rem]" style={{ height: BANDS_HEIGHT + flow.rows * NODE_GAP }}>
				<ResponsiveContainer width="100%" height="100%">
					<Sankey
						data={flow}
						nodeWidth={NODE_WIDTH}
						nodePadding={NODE_GAP}
						align="left"
						verticalAlign="top"
						sort={false}
						margin={{ top: 12, right: 0, bottom: 12, left: 0 }}
						node={({ x, y, width, height, index }) => {
							const node = flow.nodes[index];
							return node ? (
								<FlowNodeShape {...{ x, y, width, height, node, currency, onSelect }} />
							) : null;
						}}
						link={(props) => (
							<FlowLinkShape
								{...props}
								from={flow.nodes[flow.links[props.index]?.source ?? -1]?.fill ?? ""}
								to={flow.nodes[flow.links[props.index]?.target ?? -1]?.fill ?? ""}
								isClickable={categoryOfLink(props.index) !== undefined}
							/>
						)}
						onClick={(item, type) => {
							const category = type === "link" ? categoryOfLink(item.index) : undefined;
							if (category) onSelect(category);
						}}
					/>
				</ResponsiveContainer>
			</div>
		</figure>
	);
}
