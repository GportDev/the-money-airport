import {
	createContext,
	type RefObject,
	useContext,
	useEffect,
	useLayoutEffect,
	useState,
} from "react";

/** The page content area scrolls, not the window; virtual lists measure against it. */
export const ScrollContainerContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function useScrollContainer() {
	const ref = useContext(ScrollContainerContext);
	if (!ref) {
		throw new Error("useScrollContainer must be used inside PageLayout");
	}
	return ref;
}

/** The scroll container's element, re-rendering once it exists. */
export function useScrollElement() {
	const ref = useScrollContainer();
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	useLayoutEffect(() => setElement(ref.current), [ref]);
	// A list mounted together with its container (a drawer opened on cached data) runs its layout
	// effects before React attaches the container's ref; by now it is attached.
	useEffect(() => setElement(ref.current), [ref]);
	return element;
}
