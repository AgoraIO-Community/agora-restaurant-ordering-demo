import { NextResponse } from 'next/server';
import { RestaurantProblem } from './business';
import { bearerToken, sessionForToken } from './store';

export async function browserSnapshot(token: string) {
  const session = await sessionForToken(token, 'read');
  if (!session) return null;
  const { data, edits } = session;
  if (edits?.pending) {
    const view = data.view.kind === 'quote' || data.view.kind === 'payment' ? { kind: 'cart' } : data.view;
    return { ...data, view, quote: undefined, cartChangePending: true };
  }
  return data.quote && data.quote.expiresAt <= Date.now() ? { ...data, quote: undefined } : data;
}

// Never trust Forwarded/X-Forwarded-* supplied by an arbitrary client. A split
// frontend/proxy can explicitly configure its canonical public browser origin.
export function browserOrigins(request: Request): string[] {
  if (process.env.RESTAURANT_BROWSER_ORIGIN) return [new URL(process.env.RESTAURANT_BROWSER_ORIGIN).origin];
  const url = new URL(request.url);
  const host = request.headers.get('host');
  const origins = [url.origin];
  // Standalone Next constructs request.url from HOSTNAME (often 0.0.0.0).
  // The actual Host header retains localhost/the public direct-access hostname.
  if (host && /^[a-zA-Z0-9.[\]:-]+$/.test(host)) {
    try { origins.push(new URL(url.protocol + '//' + host).origin); } catch { /* Invalid Host is not an allowed origin. */ }
  }
  if (process.env.RESTAURANT_TOOL_ORIGIN) origins.push(new URL(process.env.RESTAURANT_TOOL_ORIGIN).origin);
  return origins;
}

export async function browserRequest(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || !browserOrigins(request).includes(origin)) throw new RestaurantProblem('forbidden','Use the demo page for this action.');
  const token = bearerToken(request);
  if (!token || !await sessionForToken(token,'read')) throw new RestaurantProblem('unauthorized','This session has expired.');
  const args = await request.json().catch(()=>null);
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new RestaurantProblem('invalid_input','Provide a JSON object.');
  return {token,args};
}
export function browserError(error: unknown) {
  if (error instanceof RestaurantProblem) return NextResponse.json({ok:false,code:error.code,message:error.message},{status:error.code === 'unauthorized' ? 401 : error.code === 'forbidden' ? 403 : 400});
  console.error('Restaurant request failed',error instanceof Error ? error.name : 'unknown');
  return NextResponse.json({ok:false,code:'service_error',message:'Could not verify the result. Retry the same request.'},{status:500});
}
