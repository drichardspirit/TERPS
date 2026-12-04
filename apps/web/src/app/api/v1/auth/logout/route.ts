import { parseEnvironment } from "@longtail/schemas";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE_NAME, getAuthRepository, revokeAuthSession } from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: "Request rejected" }, { status: 403 });
  }
  try {
    const environment = parseEnvironment(process.env);
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    await revokeAuthSession(token, getAuthRepository());
    cookieStore.set(AUTH_COOKIE_NAME, "", {
      httpOnly: true,
      secure: environment.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return NextResponse.json({ authenticated: false });
  } catch {
    return NextResponse.json({ error: "Unable to end session" }, { status: 503 });
  }
}
