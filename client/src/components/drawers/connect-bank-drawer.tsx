import { ConnectBankForm } from "@/components/drawers/connect-bank/connect-bank-form";
import { PassportSteps } from "@/components/drawers/connect-bank/passport-steps";
import { ReplaceCredentials } from "@/components/drawers/connect-bank/replace-credentials";
import { QueryError } from "@/components/ui/query-error";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	useSheetClose,
} from "@/components/ui/sheet";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { usePluggyStatus } from "@/hooks/use-pluggy";

type Props = { onClose: () => void };

/** Connect a Brazilian bank through the User's own Pluggy Passport. */
export function ConnectBankDrawer({ onClose }: Props) {
	const { sheet, close } = useSheetClose(onClose);
	const status = usePluggyStatus();
	return (
		<Sheet open={sheet.open} onOpenChange={sheet.onOpenChange}>
			<SheetContent className="overflow-y-auto pb-4">
				<SheetHeader className="pr-12">
					<SheetTitle>Connect a Brazilian bank</SheetTitle>
					<SheetDescription>
						Pluggy reads your accounts for you. It can't move Money.
					</SheetDescription>
				</SheetHeader>
				{status.data ? (
					<>
						{status.data.hasCredentials ? (
							<ReplaceCredentials />
						) : (
							<div className="px-4">
								<PassportSteps />
							</div>
						)}
						<ConnectBankForm
							hasCredentials={status.data.hasCredentials}
							onConnected={() => close()}
						/>
					</>
				) : status.isError ? (
					<QueryError
						message="Could not load your Pluggy connections."
						isRetrying={status.isFetching}
						onRetry={() => void status.refetch()}
					/>
				) : (
					<SkeletonGroup label="Loading Pluggy connections" className="flex flex-col gap-3 px-4">
						<Skeleton className="h-16 w-full" />
						<Skeleton className="h-9 w-full" />
						<Skeleton className="h-9 w-full" />
					</SkeletonGroup>
				)}
			</SheetContent>
		</Sheet>
	);
}
