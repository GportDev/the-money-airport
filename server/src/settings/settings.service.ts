import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { DATABASE } from "../db/db.module";
import { userSettings } from "../db/schema/user-settings";
import { type DashboardWidget, normalizeWidgets } from "./dashboard-widgets";

export type DebtStrategy = "avalanche" | "snowball" | "custom";

export type UserSettingsDto = {
	currency: string;
	dashboardWidgets: DashboardWidget[];
	budgetCopyForward: boolean;
	safetyBuffer: number;
	/** Safety buffers for Operating cash in other currencies, native cents by ISO code. */
	safetyBuffers: Record<string, number>;
	/** Base cents per remittance to another currency. */
	remittanceFixedFee: number;
	/** Percent of each remittance, in basis points (110 = 1.1%). */
	remittanceFeeBps: number;
	paybackDay: number | null;
	debtStrategy: DebtStrategy;
};

export type UserSettingsPatch = {
	currency?: string;
	dashboardWidgets?: { id: string; visible: boolean; order: number }[];
	budgetCopyForward?: boolean;
	safetyBuffer?: number;
	/** Merged into the stored buffers; one currency at a time is enough. */
	safetyBuffers?: Record<string, number>;
	remittanceFixedFee?: number;
	remittanceFeeBps?: number;
	paybackDay?: number | null;
	debtStrategy?: DebtStrategy;
};

@Injectable()
export class SettingsService {
	constructor(@Inject(DATABASE) private readonly db: PostgresJsDatabase) {}

	async get(userId: string): Promise<UserSettingsDto> {
		const row = await this.row(userId);
		return {
			currency: row.currency,
			dashboardWidgets: normalizeWidgets(row.dashboardWidgets),
			budgetCopyForward: row.budgetCopyForward,
			safetyBuffer: row.safetyBuffer,
			safetyBuffers: row.safetyBuffers,
			remittanceFixedFee: row.remittanceFixedFee,
			remittanceFeeBps: row.remittanceFeeBps,
			paybackDay: row.paybackDay,
			// Narrowed on write by the controller's enum.
			debtStrategy: row.debtStrategy as DebtStrategy,
		};
	}

	/** The household's settings with the login's own Dashboard widget layout. */
	async getFor(ownerId: string, loginId: string): Promise<UserSettingsDto> {
		const household = await this.get(ownerId);
		if (ownerId === loginId) return household;
		const { dashboardWidgets } = await this.get(loginId);
		return { ...household, dashboardWidgets };
	}

	/** The widget layout is saved for the login alone; everything else belongs to the household. */
	async updateFor(ownerId: string, loginId: string, patch: UserSettingsPatch) {
		const { dashboardWidgets, ...household } = patch;
		if (dashboardWidgets) await this.update(loginId, { dashboardWidgets });
		if (Object.keys(household).length > 0) await this.update(ownerId, household);
		return this.getFor(ownerId, loginId);
	}

	async update(userId: string, patch: UserSettingsPatch): Promise<UserSettingsDto> {
		const existing = await this.row(userId);
		await this.db
			.update(userSettings)
			.set({
				...(patch.currency ? { currency: patch.currency } : {}),
				...(patch.dashboardWidgets
					? { dashboardWidgets: normalizeWidgets(patch.dashboardWidgets) }
					: {}),
				...(patch.budgetCopyForward === undefined
					? {}
					: { budgetCopyForward: patch.budgetCopyForward }),
				...(patch.safetyBuffer === undefined ? {} : { safetyBuffer: patch.safetyBuffer }),
				...(patch.safetyBuffers
					? { safetyBuffers: { ...existing.safetyBuffers, ...patch.safetyBuffers } }
					: {}),
				...(patch.remittanceFixedFee === undefined
					? {}
					: { remittanceFixedFee: patch.remittanceFixedFee }),
				...(patch.remittanceFeeBps === undefined
					? {}
					: { remittanceFeeBps: patch.remittanceFeeBps }),
				...(patch.paybackDay === undefined ? {} : { paybackDay: patch.paybackDay }),
				...(patch.debtStrategy ? { debtStrategy: patch.debtStrategy } : {}),
				updatedAt: new Date(),
			})
			.where(eq(userSettings.userId, userId));
		return this.get(userId);
	}

	private async row(userId: string) {
		const [existing] = await this.db
			.select()
			.from(userSettings)
			.where(eq(userSettings.userId, userId))
			.limit(1);
		if (existing) {
			return existing;
		}
		await this.db.insert(userSettings).values({ userId }).onConflictDoNothing();
		const [created] = await this.db
			.select()
			.from(userSettings)
			.where(eq(userSettings.userId, userId))
			.limit(1);
		if (!created) {
			throw new Error("Could not create user settings");
		}
		return created;
	}
}
