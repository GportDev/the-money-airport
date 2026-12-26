import { ProfileAvatar } from "@/components/settings/profile-avatar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Props = { name: string; onClick: () => void };

/**
 * Who a feed row is marked to. It sits over the row's own button, so a click on it does what the
 * row does. Screen readers get the name from the row's label instead.
 */
export function PersonAvatar({ name, onClick }: Props) {
	return (
		<Tooltip>
			<TooltipTrigger aria-hidden tabIndex={-1} className="shrink-0" onClick={onClick}>
				<ProfileAvatar name={name} className="size-5 text-[10px]" />
			</TooltipTrigger>
			<TooltipContent>{name}</TooltipContent>
		</Tooltip>
	);
}
