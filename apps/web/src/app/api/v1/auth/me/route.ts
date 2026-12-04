import { parseEnvironment } from "@longtail/schemas";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, getAuthRepository, resolveAuthSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(): Promise<Response> {
  try {
    const environment = parseEnvironment(process.env);
    const cookieStore = await cookies();
    const session = await resolveAuthSession(
      cookieStore.get(AUTH_COOKIE_NAME)?.value,
      getAuthRepository(),
      new Date(),
      environment,
    );
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    return NextResponse.json({ user: session.user });
  } catch {
    return NextResponse.json({ error: "Unable to verify session" }, { status: 503 });
  }
}
