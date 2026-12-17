import assert from 'node:assert/strict';
import { restaurantCatalog, RESTAURANTS } from '../lib/restaurant/catalog';
import { speechSuggestions } from '../lib/restaurant/suggestions';
import { createRestaurantSession, sessionForToken } from '../lib/restaurant/store';
import { runRestaurantTool, approveDemoPayment } from '../lib/restaurant/business';
import { getScenarioPrompt } from '../lib/agent-config';
import { POST as pay } from '../app/api/demo-payments/route';
import { POST as command } from '../app/api/restaurant/commands/route';

async function main() {
  delete process.env.REDIS_URL;
  delete process.env.AGORA_CUSTOMER_ID;
  delete process.env.AGORA_CUSTOMER_SECRET;
  for (const profile of RESTAURANTS) {
    for (let day=0;day<7;day++) {
      const now = Date.UTC(2026,11,6+day,17);
      const catalog = restaurantCatalog(profile.id,now);
      const special = catalog.specials[0];
      assert.equal(special.priceCents, profile.menu.find(i=>i.id===special.itemId)!.prices[special.size]-special.discountCents);
      assert.ok(catalog.validUntil>now && catalog.validUntil<=now+25*60*60*1000);
    }
    const prompt = getScenarioPrompt(undefined,true,profile.id);
    assert.ok(prompt.includes(profile.business));
    assert.ok(prompt.includes(restaurantCatalog(profile.id).localDate));
    const session = await createRestaurantSession(profile.id);
    const stateBeforeOrdering = (await sessionForToken(session.readToken, 'read'))!.data;
    const initial = { menu: profile.menu, state: stateBeforeOrdering, view: stateBeforeOrdering.view };
    const opening = speechSuggestions('What would you like today?', initial);
    for (const item of profile.menu.filter(entry => entry.soldOut)) {
      assert.ok(opening.every(reply => !reply.toLowerCase().includes(item.name.toLowerCase())));
    }
    if (profile.id === 'stack-burger') {
      assert.deepEqual(speechSuggestions('Would you like a single or a double?', initial), ['Single, please.', 'Double, please.']);
    }
    if (profile.id === 'mesa-bowl') {
      assert.equal(speechSuggestions('Chicken it is. White or brown rice?', initial)[0], 'White rice, please.');
      assert.equal(speechSuggestions('Would you like a regular size?', initial)[0], 'Regular, please.');
    }
    const input = profile.id==='north-pier' ? {itemId:'garden',size:'large',quantity:1} : profile.id==='stack-burger' ? {itemId:'classic',size:'single',quantity:1,modifiers:{meal:['make-meal'],side:['fries'],drink:['soda']}} : {itemId:'bowl',size:'regular',quantity:1,modifiers:{protein:['chicken'],rice:['brown-rice'],beans:['no-beans'],extras:['guacamole']}};
    if (profile.id==='mesa-bowl') await assert.rejects(runRestaurantTool(session.toolToken,'updateCart',{revision:0,items:[{itemId:'bowl',size:'regular',quantity:1}]}),/Choose/);
    if (profile.id==='stack-burger') await assert.rejects(runRestaurantTool(session.toolToken,'updateCart',{revision:0,items:[{...input,modifiers:{meal:['make-meal']}}]}),/side and drink/);
    await runRestaurantTool(session.toolToken,'updateCart',{revision:0,items:[input]});
    const bag = (await sessionForToken(session.readToken, 'read'))!.data;
    const upsell = 'Would you like to add a drink? We have a special today!';
    const replies = speechSuggestions(upsell, { menu: profile.menu, state: bag, view: bag.view });
    assert.equal(replies[0], 'No thanks, that’s all. I’ll pick it up.');
    await runRestaurantTool(session.toolToken,'quoteOrder',{fulfillment:'pickup'});
    const quoted = (await sessionForToken(session.readToken,'read'))!.data;
    const quote = quoted.quote!;
    const context = { menu: profile.menu, state: quoted, view: quoted.view };
    const question = 'Your order is for pickup. Would you like to confirm?';
    assert.equal(speechSuggestions(question, context)[0], 'Yes, that looks right.');
    assert.equal(speechSuggestions(question, context, quote.expiresAt)[0], 'Could I get an updated total?');
    assert.deepEqual(speechSuggestions(question, { ...context, view: { kind: 'payment' } }), []);
    await assert.rejects(runRestaurantTool(session.toolToken,'placeOrder',{quoteId:quote.id}),/payment/);
    const other = await createRestaurantSession(profile.id);
    await assert.rejects(approveDemoPayment(other.readToken,{quoteId:quote.id,revision:quote.revision,idempotencyKey:'stolen'}),/current quote/);
    const body = {quoteId:quote.id,revision:quote.revision,idempotencyKey:'one'};
    const payments = await Promise.all([approveDemoPayment(session.readToken,body),approveDemoPayment(session.readToken,body)]);
    assert.equal(payments[0].payment.id,payments[1].payment.id);
    const orders = await Promise.all([runRestaurantTool(session.toolToken,'placeOrder',{quoteId:quote.id}),runRestaurantTool(session.readToken,'placeOrder',{quoteId:quote.id},'read')]);
    assert.deepEqual(orders[0],orders[1]);
    const state = (await sessionForToken(session.readToken,'read'))!.data;
    assert.equal(state.orders.length,1); assert.equal(state.payments.length,1); assert.equal(state.view.kind,'order');
    await assert.rejects(runRestaurantTool(session.toolToken,'updateCart',{revision:state.revision,items:[input]}),/new demo/);
  }
  const session=await createRestaurantSession();
  const request = (origin:string,body:unknown) => new Request('http://localhost/api/demo-payments',{method:'POST',headers:{Origin:origin,Authorization:'Bearer '+session.readToken},body:JSON.stringify(body)});
  assert.equal((await pay(request('https://evil.example',{}))).status,403);
  assert.equal((await command(new Request('http://localhost/api/restaurant/commands',{method:'POST',headers:{Origin:'http://localhost',Authorization:'Bearer '+session.readToken},body:JSON.stringify({tool:'approveDemoPayment',args:{}})}))).status,400);
  const realNow=Date.now;
  Date.now=()=>Date.parse('2026-12-10T04:59:00Z');
  try {
    const s=await createRestaurantSession();
    await runRestaurantTool(s.toolToken,'updateCart',{revision:0,items:[{itemId:'garden',size:'medium',quantity:1}]});
    await runRestaurantTool(s.toolToken,'quoteOrder',{fulfillment:'pickup'});
    const quote=(await sessionForToken(s.readToken,'read'))!.data.quote!;
    assert.equal(quote.expiresAt,Date.parse('2026-12-10T05:00:00Z'));
    Date.now=()=>Date.parse('2026-12-10T05:00:01Z');
    await assert.rejects(approveDemoPayment(s.readToken,{quoteId:quote.id,revision:quote.revision,idempotencyKey:'midnight'}),/current quote/);
  } finally {Date.now=realNow;}
  const originalFetch=globalThis.fetch;
  const publications: {channel_name:string;payload:string}[]=[];
  process.env.NEXT_PUBLIC_AGORA_APP_ID='0123456789abcdef0123456789abcdef';
  process.env.AGORA_CUSTOMER_ID='test'; process.env.AGORA_CUSTOMER_SECRET='test';
  globalThis.fetch=(async (_input,init)=>{publications.push(JSON.parse(String(init?.body)));return new Response(JSON.stringify({result:'success'}));}) as typeof fetch;
  try {
    const scoped=await createRestaurantSession('stack-burger','scoped-channel');
    await runRestaurantTool(scoped.toolToken,'updateCart',{revision:0,items:[{itemId:'classic',size:'single',quantity:1}]});
    assert.equal(publications[0].channel_name,'scoped-channel');
    const event=JSON.parse(publications[0].payload);
    assert.equal(event.type,'restaurant.state_changed');assert.equal(event.revision,1);assert.equal(event.restaurantId,'stack-burger');
    assert.ok(!publications[0].payload.includes(scoped.toolToken));
    globalThis.fetch=(async ()=>{throw new Error('offline');}) as typeof fetch;
    await runRestaurantTool(scoped.toolToken,'quoteOrder',{fulfillment:'pickup'});
    assert.ok((await sessionForToken(scoped.readToken,'read'))!.data.quote,'RTM failure must not roll back committed state');
  } finally {globalThis.fetch=originalFetch;delete process.env.AGORA_CUSTOMER_ID;delete process.env.AGORA_CUSTOMER_SECRET;}
  console.log('Three-profile ordering, daily specials, required modifiers, payment ownership, concurrent duplicate protection and midnight expiry passed.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
