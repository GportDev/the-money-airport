import { CurrencyBuffers } from "@/components/debt/currency-buffers";
import { PlanControls } from "@/components/debt/plan-controls";
import { RemittanceCostForm } from "@/components/debt/remittance-cost-form";
import { SettingsSection } from "@/components/settings/settings-section";
import type { UserSettings } from "@/types";

type Props = { settings: UserSettings };

/** Settings → Plan: the same controls as the Forecasting Debt tab. */
export function PlanSection({ settings }: Props) {
	return (
		<SettingsSection
			title="Plan"
			description="Payback sends spare Operating cash to debt without going below the Safety buffer."
		>
			<div className="flex flex-col gap-4">
				<PlanControls
					key={`${settings.safetyBuffer}-${settings.debtStrategy}`}
					settings={settings}
				/>
				<CurrencyBuffers settings={settings} />
				<RemittanceCostForm
					key={`${settings.remittanceFixedFee}-${settings.remittanceFeeBps}`}
					settings={settings}
				/>
			</div>
		</SettingsSection>
	);
}
