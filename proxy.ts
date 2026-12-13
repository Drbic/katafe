import { NextResponse, type NextRequest } from "next/server";
import { isPreviewPassword, PREVIEW_COOKIE, siteLocked } from "@/lib/site-lock";

// Rychlá (optimistická) kontrola: bez přihlašovací cookie se do administrace nedostane nikdo.
// Skutečné ověření relace a role dělá databázová vrstva (lib/auth/dal.ts) při každém čtení i zápisu.
const SESSION_COOKIE = "katafe_admin_session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isProvoz = pathname === "/provoz" || pathname.startsWith("/provoz/");
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  if (!isAdmin && !isProvoz) return publicSite(request);

  const isLogin = pathname === "/admin/login" || pathname === "/provoz/login";
  const hasCookie = Boolean(request.cookies.get(SESSION_COOKIE)?.value);

  if (!hasCookie && !isLogin) {
    return NextResponse.redirect(new URL(isProvoz ? "/provoz/login" : "/admin/login", request.url));
  }
  const response = NextResponse.next();
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

/** Veřejný web: dokud je zamčený, vidí ho jen ten, kdo zadal heslo pro náhled. */
function publicSite(request: NextRequest) {
  if (!siteLocked() || isPreviewPassword(request.cookies.get(PREVIEW_COOKIE)?.value)) {
    return NextResponse.next();
  }
  const { pathname } = request.nextUrl;
  if (pathname === "/ve-vystavbe/odemknout") return NextResponse.next();

  // Odesílání formulářů (hlavně rezervací) se zamčeným webem neprojde.
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new NextResponse("Web je ve výstavbě.", { status: 503 });
  }
  const response =
    pathname === "/ve-vystavbe"
      ? NextResponse.next()
      : NextResponse.rewrite(new URL("/ve-vystavbe", request.url));
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Cache-Control", "no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|jpeg|webp|svg|ico)$).*)"],
};
