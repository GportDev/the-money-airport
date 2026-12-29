import { sql } from "drizzle-orm";
import { plaidItem } from "../db/schema/plaid-item";
import { pluggyConnection } from "../db/schema/pluggy-connection";

/** The bank's name, whichever provider links the account. The query has to left join both tables. */
export const institutionName = sql<
	string | null
>`coalesce(${plaidItem.institutionName}, ${pluggyConnection.institutionName})`;
