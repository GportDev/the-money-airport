import { api } from "@/api/client";
import type { Household, HouseholdPerson } from "@/types/household";

export function getHousehold() {
	return api<Household>("/household");
}

export function addPerson(name: string) {
	return api<HouseholdPerson>("/household/people", {
		method: "POST",
		body: JSON.stringify({ name }),
	});
}

export function renamePerson(id: string, name: string) {
	return api<HouseholdPerson>(`/household/people/${id}`, {
		method: "PATCH",
		body: JSON.stringify({ name }),
	});
}

export function deletePerson(id: string) {
	return api<{ success: true }>(`/household/people/${id}`, { method: "DELETE" });
}
