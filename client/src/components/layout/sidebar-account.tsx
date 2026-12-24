import { useSession } from "@/auth/use-session";
import { ProfileMenuContent } from "@/components/layout/profile-menu-content";
import { PlanBadge } from "@/components/settings/plan-badge";
import { ProfileAvatar } from "@/components/settings/profile-avatar";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

/**
 * The User's avatar beside their plan and name; pressing it opens the profile menu. While the sidebar is
 * compact the plan sits over the avatar and the name shows as a tooltip instead.
 */
export function SidebarAccount({ isCompact }: { isCompact: boolean }) {
	const { data } = useSession();
	const name = data?.user.name ?? "";

	return (
		<div className="mt-auto flex flex-col gap-1 border-t border-border p-2">
			{isCompact ? (
				<span className="flex justify-center">
					<PlanBadge />
				</span>
			) : null}
			<DropdownMenu>
				<Tooltip>
					<TooltipTrigger asChild>
						<DropdownMenuTrigger
							aria-label={name ? `Profile, ${name}` : "Profile"}
							className="flex w-full items-center gap-2 overflow-hidden rounded-md py-1.5 pl-1.75 text-left transition-colors hover:bg-muted data-[state=open]:bg-muted"
						>
							<ProfileAvatar name={name} className="size-8 text-xs" />
							{isCompact ? null : (
								<span className="flex w-26 shrink-0 flex-col items-start gap-0.5">
									<PlanBadge />
									<span className="max-w-full truncate text-sm font-medium text-foreground">
										{name}
									</span>
								</span>
							)}
						</DropdownMenuTrigger>
					</TooltipTrigger>
					{isCompact && name ? <TooltipContent side="right">{name}</TooltipContent> : null}
				</Tooltip>
				<ProfileMenuContent />
			</DropdownMenu>
		</div>
	);
}
