// Server-side gate for the analytics dashboard.
//
// The dashboard page previously relied on a client-side check only: the
// password was verified against Supabase, but success merely set a
// localStorage flag, and the full page HTML was served to anyone who
// asked for it. This middleware runs on Vercel's edge before the page
// (or its runtime config) is served, so unauthenticated requests never
// receive the dashboard at all.
//
// Required environment variable (set in Vercel project settings):
//   DASHBOARD_PASSWORD  - the dashboard password (same one as before)
// Optional:
//   DASHBOARD_USER      - basic-auth username (default: "dashboard")
//
// If DASHBOARD_PASSWORD is not set the gate fails closed with 503,
// so set the variable before merging/deploying this change.

function timingSafeEqual(a, b) {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(String(a));
  const bBytes = encoder.encode(String(b));
  let diff = aBytes.length ^ bBytes.length;
  const len = Math.max(aBytes.length, bBytes.length);
  for (let i = 0; i < len; i += 1) {
    diff |= (aBytes[i % aBytes.length] || 0) ^ (bBytes[i % bBytes.length] || 0);
  }
  return diff === 0;
}

export default function middleware(request) {
  const password = process.env.DASHBOARD_PASSWORD;
  const username = process.env.DASHBOARD_USER || 'dashboard';

  if (!password) {
    return new Response(
      'הדשבורד מושבת זמנית: חסר משתנה הסביבה DASHBOARD_PASSWORD בהגדרות Vercel.',
      {
        status: 503,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const header = request.headers.get('authorization') || '';
  const [scheme, encoded] = header.split(' ');
  let ok = false;
  if (scheme === 'Basic' && encoded) {
    try {
      const decoded = atob(encoded);
      const sep = decoded.indexOf(':');
      if (sep !== -1) {
        const user = decoded.slice(0, sep);
        const pass = decoded.slice(sep + 1);
        ok = timingSafeEqual(user, username) && timingSafeEqual(pass, password);
      }
    } catch {
      ok = false;
    }
  }

  if (!ok) {
    return new Response('נדרשת הזדהות לדשבורד.', {
      status: 401,
      headers: {
        'WWW-Authenticate': 'Basic realm="Napigation Dashboard", charset="UTF-8"',
        'Content-Type': 'text/plain; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      },
    });
  }

  // Authenticated: continue to the requested page. The noindex header
  // for successful responses is set in vercel.json.
  return undefined;
}

export const config = {
  matcher: ['/dashboard/:path*', '/dashboard', '/api/dashboard-config'],
};
