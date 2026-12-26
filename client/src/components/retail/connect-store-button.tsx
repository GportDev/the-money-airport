import { Plus } from "lucide-react";
import type * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useOpenExtensionConnect } from "@/hooks/use-retail-extension";

type Props = Pick<React.ComponentProps<typeof Button>, "variant" | "size">;

/** The extension asks for the store and Chrome's permission in its own tab. */
export function ConnectStoreButton(props: Props) {
	const connect = useOpenExtensionConnect();
	return (
		<Button
			disabled={connect.isPending}
			onClick={() => connect.mutate(undefined, { onError: (error) => toast.error(error.message) })}
			{...props}
		>
			<Plus aria-hidden className="size-3.5" />
			Connect a store
		</Button>
	);
}
