import { Badge } from "@/components/ui/badge";
import { CHARGE_STATUSES } from "@/lib/retail";
import type { ChargeStatus } from "@/types";

export function ChargeStatusBadge({ status }: { status: ChargeStatus }) {
	const { label, tone } = CHARGE_STATUSES[status];
	return <Badge tone={tone}>{label}</Badge>;
}
