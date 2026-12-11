import { NextResponse } from 'next/server';
import { runRestaurantTool, RestaurantProblem } from '@/lib/restaurant/business';
import { browserRequest,browserError } from '@/lib/restaurant/browser-api';
import { sessionForToken } from '@/lib/restaurant/store';
export async function POST(request: Request) {
  try {
    const {token,args:body} = await browserRequest(request);
    if (!['getMenu','showMenuView','updateCart','quoteOrder','placeOrder'].includes(body.tool) || !body.args || typeof body.args !== 'object' || Array.isArray(body.args)) throw new RestaurantProblem('invalid_input','Unsupported browser action.');
    const result = await runRestaurantTool(token,body.tool,body.args,'read');
    const state = (await sessionForToken(token,'read'))!.data;
    const agentMessage = body.tool === 'placeOrder'
      ? `The server confirmed demo order ${state.orders.at(-1)?.number}. Read current state with getMenu, give one brief order-number confirmation and finish. No real payment or food order occurred.`
      : `The customer used the page to perform ${body.tool}. Server state revision is ${state.revision}. Read getMenu for the committed selection/cart before responding. Selection is not confirmation; payment is completed only through the browser.`;
    return NextResponse.json({ok:true,...result,state,agentMessage},{headers:{'Cache-Control':'no-store'}});
  } catch(error) { return browserError(error); }
}
