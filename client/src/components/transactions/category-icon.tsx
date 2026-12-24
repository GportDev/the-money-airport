import { cn } from "@/lib/cn";
import { toEmoji } from "@/lib/emoji-icon";

type Props = {
	icon: string;
	/** Draws a soft chip of this color behind the emoji (Goals). Categories have none. */
	color?: string;
	className?: string;
};

/** The emoji of a Category or Goal. */
export function CategoryIcon({ icon, color, className }: Props) {
	return (
		// The emoji is drawn from data-emoji in CSS so it stays out of the text around it (row
		// names, picker values), the way the old SVG icons did.
		<span
			aria-hidden
			data-emoji={toEmoji(icon)}
			className={cn(
				"inline-flex size-5 shrink-0 items-center justify-center rounded-md text-base leading-none before:content-[attr(data-emoji)]",
				className,
			)}
			// Inline style: the chip tint is the color the User picked.
			style={
				color ? { backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)` } : undefined
			}
		/>
	);
}
