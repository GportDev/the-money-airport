import { type AmazonAccount, amazonPages } from "./helpers/amazon-pages";
import {
	accountsOf,
	connectAndSync,
	expect,
	expectSyncState,
	submitConnect,
	syncNow,
	test,
} from "./helpers/extension";
import { dataOf, daysAgo, getOrder, listOrders, partsOf, pay, RETAIL } from "./helpers/retail";
import { StoreServer } from "./helpers/store-server";

const HOUSE = "111-1111111-1111111";
const CANCELED = "111-2222222-2222222";
const DIGITAL = "D01-3333333-3333333";

function anAccount(): AmazonAccount {
	return {
		customerId: "A1TESTCUSTOMER",
		orders: [
			{
				number: DIGITAL,
				date: daysAgo(3),
				shipments: [
					{ status: "", items: [{ id: "B0DIGITAL1", title: "Sci-fi movie", price: 1499 }] },
				],
			},
			{
				number: CANCELED,
				date: daysAgo(5),
				isCanceled: true,
				shipments: [
					{ status: "Cancelled", items: [{ id: "B0CANCEL01", title: "Garden hose", price: 900 }] },
				],
			},
			{
				number: HOUSE,
				date: daysAgo(8),
				tax: 300,
				shipments: [
					{
						status: "Delivered",
						items: [{ id: "B0COFFEE01", title: "Ground coffee", price: 1000, quantity: 2 }],
					},
					{
						status: "Return complete",
						items: [{ id: "B0LAMP0001", title: "Desk lamp", price: 3000 }],
					},
				],
			},
		],
		payments: [
			{ date: daysAgo(1), amount: 3180, order: HOUSE, card: "1234" },
			{ date: daysAgo(2), amount: -999, order: "111-9999999-9999999", status: "Pending" },
			{ date: daysAgo(3), amount: -1499, order: DIGITAL, card: "1234" },
			{ date: daysAgo(6), amount: -3180, order: HOUSE, card: "1234" },
			{ date: daysAgo(7), amount: -2120, order: HOUSE, card: "1234" },
		],
	};
}

const amazon = new StoreServer(4591, amazonPages(anAccount()));

test.beforeAll(() => amazon.start());
test.afterAll(() => amazon.stop());
test.beforeEach(() => {
	amazon.pages = amazonPages(anAccount());
	amazon.visited.length = 0;
});

test("reads shipments, a canceled order, a digital order, charges, and a refund", async ({
	page,
	extensionId,
}) => {
	const coffee = await pay(page, { cents: 2120, date: daysAgo(6) });
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");

	const house = await getOrder(page, HOUSE);
	expect(house).toMatchObject({ orderedOn: daysAgo(8), total: 5300, tax: 300, paidOtherwise: 0 });
	expect(house.items).toMatchObject([
		{ title: "Ground coffee", quantity: 2, price: 2000 },
		{ title: "Desk lamp", quantity: 1, price: 3000 },
	]);
	const titleOf = (id: string) => house.items.find((item) => item.id === id)?.title;
	expect(
		house.charges
			.map((charge) => ({ ...charge, titles: charge.itemIds.map(titleOf) }))
			.sort((a, b) => a.kind.localeCompare(b.kind) || a.amount - b.amount),
	).toMatchObject([
		{ kind: "charge", amount: 2120, cardLast4: "1234", titles: ["Ground coffee"] },
		{ kind: "charge", amount: 3180, cardLast4: "1234", titles: ["Desk lamp"] },
		{ kind: "refund", amount: 3180, cardLast4: "1234", titles: ["Desk lamp"] },
	]);
	expect(await partsOf(page, coffee)).toEqual([[-2120, "Groceries"]]);

	expect((await getOrder(page, DIGITAL)).items).toMatchObject([{ title: "Sci-fi movie" }]);
	expect(await getOrder(page, CANCELED)).toMatchObject({ total: 0, items: [], charges: [] });
	expect(await listOrders(page)).toHaveLength(3);
});

test("Sync now reads new orders without duplicating the old ones", async ({
	page,
	extensionId,
}) => {
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");
	const account = anAccount();
	account.orders.unshift({
		number: "111-4444444-4444444",
		date: daysAgo(0),
		shipments: [
			{ status: "Arriving", items: [{ id: "B0PACK0001", title: "Backpack", price: 4000 }] },
		],
	});
	amazon.pages = amazonPages(account);
	await syncNow(page, /^4 orders read/);
	expect(await listOrders(page)).toHaveLength(4);
	await expect(page.getByRole("list", { name: "Orders" })).toContainText("Backpack");
});

test("stops at a sign-in page until the User signs in and syncs again", async ({
	page,
	extensionId,
}) => {
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");
	amazon.pages = (path) =>
		path === "/ap/signin"
			? { html: '<form name="signIn"><input id="ap_email"></form>' }
			: { redirect: "/ap/signin" };
	await syncNow(page, "The store asks for a sign-in");
	await expect(page.getByRole("link", { name: "Sign in to Amazon to resume" })).toBeVisible();

	amazon.pages = amazonPages(anAccount());
	await syncNow(page, /^3 orders read/);
	await expectSyncState(page, "My Amazon", "synced");
});

test("stops at the first bot check", async ({ page, extensionId }) => {
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");
	amazon.visited.length = 0;
	amazon.pages = () => ({ html: '<form action="/errors/validateCaptcha"></form>' });
	await syncNow(page, "The store asks to confirm you are a person");
	await expectSyncState(page, "My Amazon", "sign_in");
	expect(amazon.visited.filter((path) => path !== "/favicon.ico")).toHaveLength(1);
});

test("fails on an unknown page shape and saves nothing from it", async ({ page, extensionId }) => {
	const known = amazonPages(anAccount());
	amazon.pages = (path, query) =>
		query.get("orderID") === HOUSE ? { html: "<main>New layout</main>" } : known(path, query);
	const connect = await submitConnect(page.context(), extensionId, "Amazon", "My Amazon");
	await expect(connect.getByRole("status")).toContainText("Connected");
	await expectSyncState(page, "My Amazon", "failed");
	expect(await listOrders(page)).toHaveLength(0);
	expect((await accountsOf(page))[0]?.syncError).toBe("Could not find the order details");
});

test("saves nothing when the browser is signed in to another Amazon account", async ({
	page,
	extensionId,
}) => {
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");
	const other = anAccount();
	other.customerId = "A2OTHERCUSTOMER";
	other.orders = other.orders.map((order) => ({
		...order,
		number: order.number.replace(/\d{7}$/, "7777777"),
	}));
	other.payments = [];
	amazon.pages = amazonPages(other);
	await syncNow(page, "This browser is signed in to another Amazon account");
	expect(await listOrders(page)).toHaveLength(3);
});

test("a sync that stopped halfway misses nothing when it runs again", async ({
	page,
	extensionId,
}) => {
	const account = anAccount();
	account.payments = [];
	account.orders = Array.from({ length: 14 }, (_, index) => ({
		number: `111-5555555-55555${String(index).padStart(2, "0")}`,
		date: daysAgo(index + 1),
		shipments: [
			{ status: "Delivered", items: [{ id: "B0PACK0001", title: `Item ${index}`, price: 1000 }] },
		],
	}));
	const pages = amazonPages(account);
	amazon.pages = (path, query) =>
		query.get("orderID")?.endsWith("12") ? { redirect: "/ap/signin" } : pages(path, query);
	const connect = await submitConnect(page.context(), extensionId, "Amazon", "My Amazon");
	await expect(connect.getByRole("status")).toContainText("Connected");
	await expectSyncState(page, "My Amazon", "sign_in");
	expect(await listOrders(page)).toHaveLength(10);

	amazon.pages = pages;
	await syncNow(page, /^14 orders read/);
	expect(await listOrders(page)).toHaveLength(14);
});

test("asks the User to sign in to Money Airport when there is no session", async ({
	context,
	extensionId,
}) => {
	const connect = await submitConnect(context, extensionId, "Amazon", "My Amazon");
	await expect(connect.getByRole("status")).toContainText("Sign in to Money Airport");
});

test("stops syncing an account disconnected in Money Airport", async ({ page, extensionId }) => {
	await connectAndSync(page, extensionId, "Amazon", "My Amazon");
	const [account] = await accountsOf(page);
	await dataOf(await page.request.delete(`${RETAIL}/accounts/${account?.id}`));
	await connectAndSync(page, extensionId, "Amazon", "Again");
	await syncNow(page, "This store account was disconnected");
	await syncNow(page, /^3 orders read/);
});
