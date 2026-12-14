import { NextResponse } from 'next/server';
import { bearerToken } from '@/lib/restaurant/store';
import { browserSnapshot } from '@/lib/restaurant/browser-api';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  const token = bearerToken(request);
  const data = token && await browserSnapshot(token);
  if (!data) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } });
}
