import type { StoreId } from "../types";
import { amazonReader } from "./amazon/reader";
import { glassReader } from "./glass/reader";
import type { StoreReader } from "./store-reader";

export const STORE_READERS: Record<StoreId, StoreReader> = {
	amazon: amazonReader,
	walmart: glassReader("walmart"),
	sams_club: glassReader("sams_club"),
};
