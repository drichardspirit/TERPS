import { parseEnvironment } from "@longtail/schemas";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  AUTH_SESSION_TTL_SECONDS,
  createLocalDemoToken,
  isLocalAuthEnabled,
  resolveAuthSession,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const environment = parseEnvironment(process.env);
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Request rejected" }, { status: 403 });
  }
  if (!isLocalAuthEnabled(environment))
    return NextResponse.json({ error: "Not found" }, { status: 404 });

  const token = createLocalDemoToken(environment);
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: environment.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: AUTH_SESSION_TTL_SECONDS,
  });
  return NextResponse.json({
    authenticated: true,
    session: await resolveAuthSession(token, null, new Date(), environment),
    localAuthAvailable: true,
  });
}
