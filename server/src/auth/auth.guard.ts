import {
	CanActivate,
	ExecutionContext,
	ForbiddenException,
	Inject,
	Injectable,
	UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { fromNodeHeaders } from "better-auth/node";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type { Request } from "express";
import { DATABASE } from "../db/db.module";
import { booksOwnerId } from "../household/membership";
import type { Auth } from "./auth";
import { AUTH } from "./auth.constants";
import { IS_OWNER_ONLY } from "./owner-only.decorator";
import { IS_PUBLIC } from "./public.decorator";

@Injectable()
export class AuthGuard implements CanActivate {
	constructor(
		@Inject(AUTH) private readonly auth: Auth,
		@Inject(DATABASE) private readonly db: PostgresJsDatabase,
		private readonly reflector: Reflector,
	) {}

	async canActivate(context: ExecutionContext) {
		if (this.hasMark(context, IS_PUBLIC)) {
			return true;
		}

		const req = context.switchToHttp().getRequest<Request>();
		const session = await this.auth.api.getSession({
			headers: fromNodeHeaders(req.headers),
		});
		if (!session) {
			throw new UnauthorizedException();
		}
		const ownerId = await booksOwnerId(this.db, session.user.id);
		if (ownerId !== session.user.id && this.hasMark(context, IS_OWNER_ONLY)) {
			throw new ForbiddenException("Only the owner of the household can do this");
		}
		req.user = session.user;
		req.booksOwner = { id: ownerId };
		return true;
	}

	private hasMark(context: ExecutionContext, key: string) {
		return this.reflector.getAllAndOverride<boolean>(key, [
			context.getHandler(),
			context.getClass(),
		]);
	}
}
