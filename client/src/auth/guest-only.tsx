import { Navigate, Outlet, useSearchParams } from "react-router";
import { safeNextPath } from "@/auth/safe-next-path";
import { useSessionGate } from "@/auth/use-session";
import { AuthCardSkeleton } from "@/components/auth/auth-card-skeleton";

export function GuestOnly() {
	const { data, loading } = useSessionGate();
	const [searchParams] = useSearchParams();

	if (loading) {
		return <AuthCardSkeleton />;
	}

	if (data) {
		return <Navigate to={safeNextPath(searchParams.get("next"))} replace />;
	}

	return <Outlet />;
}
