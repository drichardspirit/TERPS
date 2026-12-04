import { parseEnvironment } from "@longtail/schemas";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  AUTH_COOKIE_NAME,
  getAuthRepository,
  isLocalAuthEnabled,
  resolveAuthSession,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const environment = parseEnvironment(process.env);
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    const session = await resolveAuthSession(token, getAuthRepository(), new Date(), environment);
    return NextResponse.json({
      authenticated: session !== null,
      session,
      localAuthAvailable: isLocalAuthEnabled(environment),
    });
  } catch {
    return NextResponse.json({ error: "Unable to load session" }, { status: 503 });
  }
}
