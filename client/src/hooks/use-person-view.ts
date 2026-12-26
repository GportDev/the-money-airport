import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { useHousehold } from "@/hooks/use-household";
import type { HouseholdPerson } from "@/types/household";

const PARAM = "person";
export const SHARED = "shared";

/** What `?person=` picks, or undefined for Everyone. */
function pickedPerson(people: HouseholdPerson[], param: string) {
	if (people.length < 2) return undefined;
	return param === SHARED || people.some((person) => person.id === param) ? param : undefined;
}

/**
 * Whose Transactions a page shows, kept in the URL. A person who is not in the household falls
 * back to Everyone and leaves the URL.
 */
export function usePersonView() {
	const [searchParams, setSearchParams] = useSearchParams();
	const people = useHousehold().data?.people;
	const param = searchParams.get(PARAM) ?? undefined;
	// Until the people load, the param is trusted, so a reload never flashes everyone's numbers.
	const person = people && param ? pickedPerson(people, param) : param;
	const isUnknown = param !== undefined && person === undefined;

	useEffect(() => {
		if (!isUnknown) return;
		setSearchParams(
			(current) => {
				current.delete(PARAM);
				return current;
			},
			{ replace: true },
		);
	}, [isUnknown, setSearchParams]);

	function pick(next: string | undefined) {
		setSearchParams(
			(current) => {
				if (next) current.set(PARAM, next);
				else current.delete(PARAM);
				return current;
			},
			{ replace: true },
		);
	}

	const name = people?.find((row) => row.id === person)?.name ?? "Shared";
	return { person, name, pick, showEveryone: () => pick(undefined) };
}

export type PersonView = ReturnType<typeof usePersonView>;
