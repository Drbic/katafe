import { NextResponse, type NextRequest } from "next/server";
import { isPreviewPassword, PREVIEW_COOKIE } from "@/lib/site-lock";

export async function POST(request: NextRequest) {
  const password = String((await request.formData()).get("heslo") ?? "").trim();
  if (!isPreviewPassword(password)) {
    return NextResponse.redirect(new URL("/ve-vystavbe?heslo=spatne", request.url), 303);
  }
  const response = NextResponse.redirect(new URL("/", request.url), 303);
  response.cookies.set(PREVIEW_COOKIE, password, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
