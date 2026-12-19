import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isMemberEmail, supabaseConfigured, supabaseKey, supabaseUrl } from "@/lib/supabase/env";

// Giriş yapılmamışsa her sayfayı /login'e yönlendirir.
export async function proxy(request: NextRequest) {
  const isLogin = request.nextUrl.pathname.startsWith("/login");

  if (!supabaseConfigured) {
    return isLogin ? NextResponse.next() : NextResponse.redirect(new URL("/login", request.url));
  }

  let response = NextResponse.next({ request });
  const sb = createServerClient(supabaseUrl!, supabaseKey!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet) => {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const {
    data: { user: authUser },
  } = await sb.auth.getUser();
  // Supabase projesindeki diğer uygulamanın kullanıcıları Calculate'e giremez
  const user = authUser && isMemberEmail(authUser.email) ? authUser : null;

  if (!user && !isLogin) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Giriş gerekli" }, { status: 401 });
    }
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (user && isLogin) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
