import { SetMetadata } from "@nestjs/common";

export const IS_OWNER_ONLY = "isOwnerOnly";

/** Refuses Members: only the User whose books these are may call the route. */
export const OwnerOnly = () => SetMetadata(IS_OWNER_ONLY, true);
