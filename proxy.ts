import { NextResponse, type NextRequest } from "next/server";

// Rychlá (optimistická) kontrola: bez přihlašovací cookie se do administrace nedostane nikdo.
// Skutečné ověření relace a role dělá databázová vrstva (lib/auth/dal.ts) při každém čtení i zápisu.
const SESSION_COOKIE = "katafe_admin_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isLogin = pathname === "/admin/login";
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (!hasCookie && !isLogin) {
    return NextResponse.redirect(new URL("/admin/login", request.url));
  }
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
