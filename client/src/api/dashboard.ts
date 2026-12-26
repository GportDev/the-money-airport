import { api } from "@/api/client";
import type { Dashboard, NetWorthRange } from "@/types";

export function getDashboard(netWorthRange: NetWorthRange, person?: string) {
	const query = person ? `&person=${person}` : "";
	return api<Dashboard>(`/dashboard?netWorthRange=${netWorthRange}${query}`);
}
