import { api } from "@/api/client";
import type { Household, HouseholdPerson, InvitePreview, NewInvite } from "@/types/household";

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

export function invitePerson(id: string, email: string) {
	return api<NewInvite>(`/household/people/${id}/invite`, {
		method: "POST",
		body: JSON.stringify({ email }),
	});
}

export function cancelInvite(id: string) {
	return api<{ success: true }>(`/household/people/${id}/invite`, { method: "DELETE" });
}

export function removeAccess(id: string) {
	return api<HouseholdPerson>(`/household/people/${id}/access`, { method: "DELETE" });
}

export function leaveHousehold() {
	return api<{ success: true }>("/household/leave", { method: "POST" });
}

export function previewInvite(token: string) {
	return api<InvitePreview>("/household/invites/preview", {
		method: "POST",
		body: JSON.stringify({ token }),
	});
}

export function acceptInvite(token: string) {
	return api<{ ownerName: string }>("/household/invites/accept", {
		method: "POST",
		body: JSON.stringify({ token }),
	});
}
