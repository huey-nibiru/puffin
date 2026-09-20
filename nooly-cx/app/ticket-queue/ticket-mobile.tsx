"use client";

import {
	createContext,
	useContext,
	useEffect,
	useMemo,
	useState,
	type ReactNode,
} from "react";

type TicketMobileContextValue = {
	detailsOpen: boolean;
	openDetails: () => void;
	closeDetails: () => void;
};

const TicketMobileContext = createContext<TicketMobileContextValue | null>(
	null,
);

export function TicketMobileProvider({ children }: { children: ReactNode }) {
	const [detailsOpen, setDetailsOpen] = useState(false);

	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			if (event.key === "Escape") setDetailsOpen(false);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	const value = useMemo(
		() => ({
			detailsOpen,
			openDetails: () => setDetailsOpen(true),
			closeDetails: () => setDetailsOpen(false),
		}),
		[detailsOpen],
	);

	return (
		<TicketMobileContext.Provider value={value}>
			{children}
		</TicketMobileContext.Provider>
	);
}

export function useTicketMobile() {
	const context = useContext(TicketMobileContext);
	if (!context) {
		return {
			detailsOpen: false,
			openDetails: () => {},
			closeDetails: () => {},
		};
	}
	return context;
}
