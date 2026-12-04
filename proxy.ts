import { NextResponse, type NextRequest } from "next/server";

function accessSegment() {
  const raw = process.env.SUPERVISE_ACCESS_PATH?.trim().replace(/^\/+|\/+$/g, "");

  if (!raw || !/^[a-z0-9][a-z0-9_-]{7,63}$/i.test(raw)) {
    return null;
  }

  return raw;
}

export function proxy(request: NextRequest) {
  if (!accessSegment()) {
    return NextResponse.next();
  }

  const { pathname } = request.nextUrl;

  if (pathname === "/supervise" || pathname.startsWith("/supervise/")) {
    return new NextResponse(null, { status: 404 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
