import { storage } from "wxt/utils/storage";
import type { KnownOrder } from "./stores/store-reader";
import type { StoreId, SyncProblem } from "./types";

/** A store account connected in this Chrome. The server knows it by the same id. */
export type LocalAccount = {
	id: string;
	store: StoreId;
	label: string;
	accountKey: string | null;
	/** The oldest date read so far. Null until the first sync ends. */
	syncedFrom: string | null;
	lastSyncedOn: string | null;
	lastTriedAt: number | null;
	problem: SyncProblem | null;
	knownOrders: KnownOrder[];
};

const accounts = storage.defineItem<LocalAccount[]>("local:accounts", { fallback: [] });

export const accountsStore = {
	list: () => accounts.getValue(),
	async find(id: string) {
		return (await accounts.getValue()).find((account) => account.id === id) ?? null;
	},
	async save(account: LocalAccount) {
		const others = (await accounts.getValue()).filter((item) => item.id !== account.id);
		await accounts.setValue([...others, account]);
	},
	async update(id: string, change: Partial<LocalAccount>) {
		const list = await accounts.getValue();
		await accounts.setValue(
			list.map((account) => (account.id === id ? { ...account, ...change } : account)),
		);
	},
	async remove(id: string) {
		await accounts.setValue((await accounts.getValue()).filter((account) => account.id !== id));
	},
	onChange: (listener: () => void) => accounts.watch(listener),
};
