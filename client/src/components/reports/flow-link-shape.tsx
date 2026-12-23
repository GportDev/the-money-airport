import { useId } from "react";
import type { SankeyLinkProps } from "recharts";
import { cn } from "@/lib/cn";

type Props = Pick<
	SankeyLinkProps,
	"sourceX" | "sourceY" | "sourceControlX" | "targetX" | "targetY" | "targetControlX" | "linkWidth"
> & { from: string; to: string; isClickable: boolean };

/** A band between two flow nodes, fading from the source's color into the target's. */
export function FlowLinkShape({ from, to, isClickable, linkWidth, ...path }: Props) {
	const gradientId = useId();
	const { sourceX, sourceY, sourceControlX, targetX, targetY, targetControlX } = path;
	return (
		<>
			{/* In user space: a flat band has no height, and a gradient sized to its box would vanish. */}
			<linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={sourceX} x2={targetX}>
				<stop offset="0%" stopColor={from} />
				<stop offset="100%" stopColor={to} />
			</linearGradient>
			<path
				d={`M${sourceX},${sourceY} C${sourceControlX},${sourceY} ${targetControlX},${targetY} ${targetX},${targetY}`}
				fill="none"
				stroke={`url(#${gradientId})`}
				strokeWidth={Math.max(linkWidth, 1)}
				className={cn(
					"[stroke-opacity:0.2] transition-[stroke-opacity] duration-150 hover:[stroke-opacity:0.35] motion-reduce:transition-none",
					isClickable && "cursor-pointer",
				)}
			/>
		</>
	);
}
