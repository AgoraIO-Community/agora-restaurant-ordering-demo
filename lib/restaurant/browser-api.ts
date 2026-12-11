import { NextResponse } from 'next/server';
import { RestaurantProblem } from './business';
import { bearerToken, sessionForToken } from './store';

export async function browserRequest(request: Request) {
  const origin = request.headers.get('origin');
  if (!origin || origin !== (process.env.RESTAURANT_BROWSER_ORIGIN || new URL(request.url).origin)) throw new RestaurantProblem('forbidden','Use the demo page for this action.');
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
