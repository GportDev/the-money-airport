import { Badge } from "@/components/ui/badge";
import { lineStatusLabel } from "@/lib/plan-lines";
import type { PlanLineMonth, PlanLineStatus } from "@/types";

const TONES: Record<PlanLineStatus, "positive" | "negative" | "neutral" | "accent"> = {
	paid: "positive",
	late: "negative",
	upcoming: "neutral",
	spending: "accent",
};

export function PlanLineStatusBadge({ line, currency }: { line: PlanLineMonth; currency: string }) {
	return <Badge tone={TONES[line.status]}>{lineStatusLabel(line, currency)}</Badge>;
}
