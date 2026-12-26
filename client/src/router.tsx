import { createBrowserRouter, redirect } from "react-router";
import { GuestOnly } from "@/auth/guest-only";
import { RequireSession } from "@/auth/require-session";
import { PageLayout } from "@/components/layout/page-layout";
import { RouteError } from "@/components/route-error";
import { AccountsPage } from "@/pages/accounts";
import { BudgetPage } from "@/pages/budget";
import { CreditCardsPage } from "@/pages/credit-cards";
import { DashboardPage } from "@/pages/dashboard";
import { ForecastPage } from "@/pages/forecast";
import { ForgotPasswordPage } from "@/pages/forgot-password";
import { GoalsPage } from "@/pages/goals";
import { InvestmentsPage } from "@/pages/investments";
import { InvitePage } from "@/pages/invite";
import { LoginPage } from "@/pages/login";
import { NotFoundPage } from "@/pages/not-found";
import { ReportsPage } from "@/pages/reports";
import { SettingsPage } from "@/pages/settings";
import { SignupPage } from "@/pages/signup";
import { TransactionsPage } from "@/pages/transactions";

/** The Recurring page folded into Budget's Recurring filter (CAP-100); old links keep their month. */
function recurringTarget(url: string) {
	const month = new URL(url).searchParams.get("month");
	return month ? `/budget?filter=recurring&month=${month}` : "/budget?filter=recurring";
}

/** The Cash Flow page merged into the Forecast Month; old links keep their month. */
function cashFlowTarget(url: string) {
	const month = new URL(url).searchParams.get("month");
	return month ? `/forecast?tab=month&month=${month}` : "/forecast?tab=month";
}

export const router = createBrowserRouter([
	{
		errorElement: (
			<div className="min-h-svh bg-background p-6 font-sans">
				<RouteError />
			</div>
		),
		children: [
			{
				element: <GuestOnly />,
				children: [
					{ path: "/login", element: <LoginPage /> },
					{ path: "/signup", element: <SignupPage /> },
					{ path: "/forgot-password", element: <ForgotPasswordPage /> },
				],
			},
			// For guests and logged-in Users alike, so it sits outside both guards.
			{ path: "/invite", element: <InvitePage /> },
			{
				element: <RequireSession />,
				children: [
					{
						element: <PageLayout />,
						children: [
							{
								errorElement: <RouteError />,
								children: [
									{ path: "/", element: <DashboardPage /> },
									{
										path: "/cash-flow",
										loader: ({ request }) => redirect(cashFlowTarget(request.url)),
									},
									{ path: "/accounts", element: <AccountsPage /> },
									{ path: "/credit-cards", element: <CreditCardsPage /> },
									{ path: "/transactions", element: <TransactionsPage /> },
									{ path: "/reports", element: <ReportsPage /> },
									{ path: "/budget", element: <BudgetPage /> },
									{
										path: "/recurring",
										loader: ({ request }) => redirect(recurringTarget(request.url)),
									},
									{ path: "/goals", element: <GoalsPage /> },
									{ path: "/investments", element: <InvestmentsPage /> },
									{ path: "/forecast", element: <ForecastPage /> },
									{ path: "/settings", element: <SettingsPage /> },
									{ path: "*", element: <NotFoundPage /> },
								],
							},
						],
					},
				],
			},
		],
	},
]);
