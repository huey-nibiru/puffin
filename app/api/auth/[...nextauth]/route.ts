import { NextRequest, NextResponse } from "next/server";
import { handlers } from "@/lib/auth";
import { shopCookieName, workspaceCookieName } from "@/lib/shop-session";

function clearDeskCookies(response: Response): Response {
	const next = new NextResponse(response.body, response);
	const expired = { path: "/", maxAge: 0 };
	next.cookies.set(workspaceCookieName(), "", expired);
	next.cookies.set(shopCookieName(), "", expired);
	return next;
}

function isSignOut(request: NextRequest): boolean {
	return new URL(request.url).pathname.endsWith("/signout");
}

export async function GET(request: NextRequest) {
	const response = await handlers.GET(request);
	return isSignOut(request) ? clearDeskCookies(response) : response;
}

export async function POST(request: NextRequest) {
	const response = await handlers.POST(request);
	return isSignOut(request) ? clearDeskCookies(response) : response;
}
