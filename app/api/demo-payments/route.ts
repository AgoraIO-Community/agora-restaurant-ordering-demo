import { NextResponse } from 'next/server';
import { approveDemoPayment } from '@/lib/restaurant/business';
import { browserRequest,browserError } from '@/lib/restaurant/browser-api';
import { sessionForToken } from '@/lib/restaurant/store';
export async function POST(request: Request) {
  try {
    const {token,args} = await browserRequest(request);
    const result = await approveDemoPayment(token,args);
    return NextResponse.json({ok:true,...result,agentMessage:`The server confirmed demo order ${result.order.number}. Read current state with getMenu, give one brief order-number confirmation and finish. No real payment or food order occurred.`,state:(await sessionForToken(token,'read'))!.data},{headers:{'Cache-Control':'no-store'}});
  } catch(error) { return browserError(error); }
}
