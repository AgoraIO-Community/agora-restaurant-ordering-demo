import { NextResponse } from 'next/server';
import { restaurantCatalog } from '@/lib/restaurant/catalog';
export async function GET(request: Request) {
  try { return NextResponse.json(restaurantCatalog(new URL(request.url).searchParams.get('restaurantId') ?? 'north-pier'),{headers:{'Cache-Control':'no-store'}}); }
  catch { return NextResponse.json({error:'Unknown restaurant'},{status:400}); }
}
