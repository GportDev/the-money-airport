import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/**
 * The User whose books this request works in: the login itself, or the Owner of the household it
 * joined. Every query on household data takes its `userId` from here.
 */
export const BooksOwner = createParamDecorator((_data: unknown, context: ExecutionContext) => {
	const req = context.switchToHttp().getRequest<Request>();
	return req.booksOwner;
});
