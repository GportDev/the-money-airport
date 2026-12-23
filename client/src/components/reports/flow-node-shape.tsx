import type { KeyboardEvent } from "react";
import { toEmoji } from "@/lib/emoji-icon";
import { formatMoney } from "@/lib/format";
import { type FlowNode, shareLabel } from "@/lib/spending-flow";
import type { CategoryTotal } from "@/types";

/** Tall enough for a name over its amount; shorter nodes put both on one line. */
const TWO_LINE_MIN_HEIGHT = 40;
const MIN_HIT_HEIGHT = 22;
const LABEL_GAP = 10;
const LABEL_WIDTH = 200;

type Props = {
	x: number;
	y: number;
	width: number;
	height: number;
	node: FlowNode;
	currency: string;
	onSelect: (category: CategoryTotal) => void;
};

/** A bar in the flow with its label; a Category's bar opens its Transactions. */
export function FlowNodeShape({ x, y, width, height, node, currency, onSelect }: Props) {
	const { category } = node;
	const amount = formatMoney(node.value, currency);
	const share = shareLabel(node.share);
	const isRight = node.labelSide === "right";
	const labelX = isRight ? x + width + LABEL_GAP : x - LABEL_GAP;
	const middle = y + height / 2;
	const hitHeight = Math.max(height, MIN_HIT_HEIGHT);
	const isTwoLine = height >= TWO_LINE_MIN_HEIGHT;
	const name = category ? `${toEmoji(category.icon)} ${node.name}` : node.name;

	const content = (
		<>
			<rect
				x={isRight ? x : x - LABEL_WIDTH}
				y={middle - hitHeight / 2}
				width={LABEL_WIDTH + width}
				height={hitHeight}
				fill="transparent"
			/>
			<rect x={x} y={y} width={width} height={Math.max(height, 1.5)} rx={1} fill={node.fill} />
			<text
				y={middle}
				textAnchor={isRight ? "start" : "end"}
				fontSize={13}
				fill="var(--foreground)"
			>
				<tspan x={labelX} dy={isTwoLine ? "-0.3em" : "0.35em"}>
					{name}
				</tspan>
				<tspan
					{...(isTwoLine ? { x: labelX, dy: "1.4em" } : { dx: 8 })}
					className="amount"
					fontWeight={500}
				>
					{amount} ({share})
				</tspan>
			</text>
		</>
	);
	const label = `${node.name}, ${amount}, ${share}`;
	if (!category) {
		return (
			// biome-ignore lint/a11y/noInteractiveElementToNoninteractiveRole: an SVG <g> is not interactive; the role gives the bar its name.
			<g role="img" aria-label={label}>
				{content}
			</g>
		);
	}

	const selected = category;
	function onKeyDown(event: KeyboardEvent) {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			onSelect(selected);
		}
	}
	return (
		// biome-ignore lint/a11y/useSemanticElements: an HTML <button> cannot sit inside the chart's SVG.
		<g
			role="button"
			tabIndex={0}
			aria-label={label}
			className="cursor-pointer outline-none hover:[&_text]:underline [&:focus-visible_text]:underline"
			onClick={() => onSelect(selected)}
			onKeyDown={onKeyDown}
		>
			{content}
		</g>
	);
}
