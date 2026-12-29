import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import Redis from 'ioredis';
import { createRestaurantSession, sessionForToken, revokeRestaurantTools } from '../lib/restaurant/store';
import { runRestaurantTool, approveDemoPayment } from '../lib/restaurant/business';
import { POST as paymentRoute } from '../app/api/demo-payments/route';
import { POST as commandsRoute } from '../app/api/restaurant/commands/route';
import { POST as toolsRoute } from '../app/api/restaurant/tools/route';
import { GET as stateRoute } from '../app/api/restaurant/state/route';
import { restaurantConfigErrors } from '../lib/restaurant/config.mjs';
import { ApplicationContext } from '../lib/restaurant/application-context';

async function verifyCartRecovery(keys: string[]) {
  const { toolToken, readToken } = await createRestaurantSession('stack-burger');
  keys.push('restaurant:v2:session:' + toolToken.slice(0,32));
  const voice = async (tool: string, args: Record<string, unknown>) => {
    const response = await toolsRoute(new Request('http://localhost/api/restaurant/tools', {
      method: 'POST', headers: { Authorization: 'Bearer ' + toolToken },
      body: JSON.stringify({ tool, args }),
    }));
    return response.json();
  };
  const classic = { itemId: 'classic', size: 'single', quantity: 1, modifiers: { cheese: [] } };
  const garden = { itemId: 'garden-patty', size: 'single', quantity: 1 };
  const fries = { itemId: 'fries', size: 'regular', quantity: 1 };
  const duplicate = await voice('updateCart', { revision: 0, items: [classic, classic] });
  assert.equal(duplicate.code, 'duplicate_item');
  assert.equal((await voice('getMenu', {})).revision, 0);
  const original = { revision: 1, items: [classic] };
  const failed = await voice('updateCart', original);
  assert.equal(failed.code, 'cart_changed');
  assert.equal(failed.recovery.revision, 1);
  assert.deepEqual(failed.recovery.cart, []);
  const id = failed.recovery.id;
  for (let attempt = 0; attempt < 2; attempt++) {
    await voice('getMenu', {});
    assert.equal((await voice('updateCart', original)).recovery.id, id);
  }
  const wrong = await voice('updateCart', { revision: 0, items: [garden, garden] });
  assert.equal(wrong.code, 'cart_changed');
  assert.equal((await voice('quoteOrder', { fulfillment: 'pickup' })).code, 'cart_changed');
  assert.equal((await voice('resolveCartChange', { revision: 0, id: 'wrong', action: 'retry' })).ok, false);
  const restored = await voice('resolveCartChange', { revision: String(failed.recovery.revision), id, action: 'retry' });
  assert.deepEqual(restored.cart.map((item: { itemId: string }) => item.itemId), ['classic']);
  assert.deepEqual(restored.cart[0].modifiers.meal, []);
  const added = await voice('updateCart', { revision: String(restored.revision), items: [classic, fries] });
  assert.ok(added.ok);

  // The browser changes fries while voice removes the burger.
  const browser = (revision: number, items: unknown[]) =>
    runRestaurantTool(readToken, 'updateCart', { revision, items }, 'read');
  await browser(added.revision, [classic, { ...fries, quantity: 2 }]);
  const remove = await voice('updateCart', { revision: added.revision, items: [fries] });
  const merged = await voice('resolveCartChange', { revision: remove.recovery.revision, id: remove.recovery.id, action: 'retry' });
  assert.equal(merged.cart.length, 1);
  assert.equal(merged.cart[0].itemId, 'fries');
  assert.equal(merged.cart[0].quantity, 2);

  // Both parties change the same item. A stale retry cannot override the browser.
  await browser(merged.revision, [{ ...fries, quantity: 3 }]);
  const conflict = await voice('updateCart', { revision: merged.revision, items: [fries] });
  const resolve = { revision: conflict.recovery.revision, id: conflict.recovery.id };
  const blocked = await voice('resolveCartChange', { ...resolve, action: 'retry' });
  assert.equal(blocked.code, 'cart_changed');
  assert.equal(blocked.recovery.cart[0].quantity, 3);
  const discarded = await voice('resolveCartChange', { ...resolve, action: 'discard' });
  assert.ok(discarded.ok);
  const replaced = await voice('updateCart', { revision: discarded.revision, items: [garden] });
  assert.ok(replaced.ok);
  assert.equal((await voice('resolveCartChange', { ...resolve, action: 'retry' })).ok, false);
  const separate = await voice('updateCart', {
    revision: replaced.revision, items: [{ ...classic, quantity: 2 }, { ...classic, modifiers: { cheese: 'cheddar' } }],
  });
  assert.equal(separate.cart[0].quantity, 2);
  assert.deepEqual(separate.cart[1].modifiers.cheese, ['cheddar']);
}

async function verifyCartPreservationAndQuoteArithmetic(keys: string[]) {
  const { toolToken } = await createRestaurantSession('north-pier');
  keys.push('restaurant:v2:session:' + toolToken.slice(0, 32));
  const voice = async (tool: string, args: Record<string, unknown>) => {
    const response = await toolsRoute(new Request('http://localhost/api/restaurant/tools', {
      method: 'POST', headers: { Authorization: 'Bearer ' + toolToken },
      body: JSON.stringify({ tool, args }),
    }));
    return response.json();
  };
  const pepperoni = { itemId: 'pepperoni', size: 'large', quantity: 1 };
  const soda = { itemId: 'soda', size: 'regular', quantity: 1 };

  const first = await voice('updateCart', { revision: 0, items: [pepperoni] });
  const targeted = await voice('updateCart', {
    revision: first.revision, items: [soda], preserveUnrelated: true,
  });
  assert.deepEqual(targeted.cart.map((item: { itemId: string }) => item.itemId), ['pepperoni', 'soda']);

  const quoted = await voice('quoteOrder', { fulfillment: 'pickup' });
  assert.deepEqual(quoted.quote.items.map((item: { itemId: string }) => item.itemId), ['pepperoni', 'soda']);
  assert.equal(quoted.quote.subtotalCents, 2300);
  assert.equal(quoted.quote.taxCents, 161);
  assert.equal(quoted.quote.totalCents, 2461);
  assert.deepEqual(quoted.formattedTotals, {
    subtotal: '$23.00', tax: '$1.61', deliveryFee: '$0.00', total: '$24.61',
  });

  const replaced = await voice('updateCart', { revision: quoted.revision, items: [soda] });
  assert.deepEqual(replaced.cart.map((item: { itemId: string }) => item.itemId), ['soda']);
  assert.equal((await voice('getMenu', {})).quote, undefined, 'Cart edits invalidate the quote.');
}

async function verifyPendingCheckout(keys: string[], action: 'retry' | 'discard') {
  const { toolToken, readToken } = await createRestaurantSession('stack-burger');
  keys.push('restaurant:v2:session:' + toolToken.slice(0, 32));
  const origin = 'http://localhost:3318';
  const request = (path: string, body: unknown, token = readToken) => new Request(origin + path, {
    method: 'POST', headers: { Origin: origin, Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  const voice = async (tool: string, args: Record<string, unknown>) =>
    (await toolsRoute(request('/api/restaurant/tools', { tool, args }, toolToken))).json();
  const browser = (tool: string, args: Record<string, unknown>) =>
    commandsRoute(request('/api/restaurant/commands', { tool, args }));
  const snapshot = async () => (await stateRoute(new Request(origin + '/api/restaurant/state', {
    headers: { Authorization: 'Bearer ' + readToken },
  }))).json();
  const pay = (quote: { id: string; revision: number }) => paymentRoute(request('/api/demo-payments', {
    quoteId: quote.id, revision: quote.revision, idempotencyKey: 'pay-' + quote.id,
  }));
  const burger = { itemId: 'classic', size: 'single', quantity: 1 };
  await voice('updateCart', { revision: '0', items: [burger] });
  const { quote } = await voice('quoteOrder', { fulfillment: 'pickup' });
  const checkout = await (await browser('showMenuView', { kind: 'payment', revision: quote.revision })).json();
  assert.equal(checkout.state.view.kind, 'payment');
  const change = await voice('updateCart', { revision: quote.revision, items: [{ ...burger, quantity: 2 }] });
  assert.equal(change.code, 'cart_changed');
  const blocked = await pay(quote);
  assert.equal(blocked.status, 400, 'A pending voice edit must prevent checkout of the old quote');
  assert.equal((await blocked.json()).code, 'cart_changed');
  const held = await snapshot();
  assert.equal(held.orders.length, 0);
  assert.equal(held.payments.length, 0);
  assert.equal(held.quote, undefined);
  assert.equal(held.view.kind, 'cart');
  assert.equal(held.cartChangePending, true);
  assert.ok(held.revision > checkout.state.revision);
  assert.ok(!JSON.stringify(held).includes(change.recovery.id));
  for (const response of [
    await browser('quoteOrder', { fulfillment: 'pickup' }),
    await browser('showMenuView', { kind: 'payment', revision: held.revision }),
  ]) {
    assert.equal((await response.json()).code, 'cart_changed');
  }
  const { pendingChange } = await voice('getMenu', {});
  assert.equal(pendingChange.id, change.recovery.id);
  assert.equal(pendingChange.items[0].quantity, 2);
  const resolved = await voice('resolveCartChange', { id: pendingChange.id, revision: held.revision, action });
  assert.ok(resolved.ok);
  const ready = await snapshot();
  assert.ok(ready.revision > held.revision && !ready.cartChangePending);
  assert.equal((await (await pay(quote)).json()).code, 'stale_quote');
  const fresh = await (await browser('quoteOrder', { fulfillment: 'pickup' })).json();
  assert.notEqual(fresh.quote.id, quote.id);
  const [first, repeat] = await Promise.all([pay(fresh.quote), pay(fresh.quote)]);
  assert.equal(first.status, 200);
  const { order } = await first.json();
  assert.equal((await repeat.json()).order.number, order.number);
  assert.equal(order.quote.items[0].quantity, action === 'retry' ? 2 : 1);
  const done = await snapshot();
  assert.equal(done.orders.length, 1);
  assert.equal(done.payments.length, 1);
  assert.equal(done.payments[0].amountCents, order.quote.totalCents);
}

async function main() {
  delete process.env.AGORA_CUSTOMER_ID; delete process.env.AGORA_CUSTOMER_SECRET;
  delete process.env.RESTAURANT_BROWSER_ORIGIN; delete process.env.RESTAURANT_TOOL_ORIGIN;
  const redis = process.env.REDIS_URL ? new Redis(process.env.REDIS_URL) : undefined;
  const keys: string[] = [];
  const bowlInput = { itemId:'bowl',size:'regular',quantity:1, modifiers:{protein:'chicken',rice:'white-rice',beans:'black-beans'} };
  const add = async () => {
    const session = await createRestaurantSession('mesa-bowl');
    keys.push('restaurant:v2:session:' + session.toolToken.slice(0,32));
    await runRestaurantTool(session.toolToken,'updateCart',{revision:0,items:[bowlInput]});
    return session;
  };
  const quote = async (s: Awaited<ReturnType<typeof add>>) => {
    await runRestaurantTool(s.toolToken,'quoteOrder',{fulfillment:'pickup'});
    return (await sessionForToken(s.readToken,'read'))!.data.quote!;
  };
  try {
    await verifyPendingCheckout(keys, 'retry');
    await verifyPendingCheckout(keys, 'discard');
    // The expected $23 subtotal includes North Pier's Thursday $1.50 soda discount.
    const realNow = Date.now;
    try {
      Date.now = () => Date.parse('2026-12-10T17:00:00Z');
      await verifyCartPreservationAndQuoteArithmetic(keys);
    } finally {
      Date.now = realNow;
    }
    await verifyCartRecovery(keys);
    const s = await add();
    const initial=(await sessionForToken(s.readToken,'read'))!.data;
    assert.deepEqual(initial.cart[0].modifiers,{protein:['chicken'],rice:['white-rice'],beans:['black-beans'],extras:[]});
    const arraySession=await add();
    await runRestaurantTool(arraySession.toolToken,'updateCart',{revision:1,items:[{...bowlInput,modifiers:initial.cart[0].modifiers}]});
    assert.deepEqual((await sessionForToken(arraySession.readToken,'read'))!.data.cart,initial.cart);
    for (const protein of ['invalid', {}, ['chicken','steak'], ['chicken',1]]) {
      await assert.rejects(runRestaurantTool(s.toolToken,'updateCart',{revision:1,items:[{...bowlInput,modifiers:{...bowlInput.modifiers,protein}}]}));
    }
    await assert.rejects(runRestaurantTool(s.toolToken,'updateCart',{revision:1,items:[{...bowlInput,modifiers:{...bowlInput.modifiers,unknown:'x'}}]}),/Unknown modifier/);
    const a=await quote(s);
    const payBody={quoteId:a.id,revision:a.revision,idempotencyKey:'review-first'};
    const [paid,repeat]=await Promise.all([approveDemoPayment(s.readToken,payBody),approveDemoPayment(s.readToken,payBody)]);
    assert.equal(paid.order.number,repeat.order.number);
    await assert.rejects(runRestaurantTool(s.toolToken,'quoteOrder',{fulfillment:'pickup'}),/complete/);
    assert.deepEqual(await runRestaurantTool(s.toolToken,'placeOrder',{quoteId:a.id}),{order:paid.order});
    assert.equal((await approveDemoPayment(s.readToken,{...payBody,idempotencyKey:'another-key'})).order.number,paid.order.number);
    const done=(await sessionForToken(s.readToken,'read'))!.data;
    assert.equal(done.orders.length,1); assert.equal(done.payments.length,1); assert.equal(done.payments[0].orderNumber,done.orders[0].number);
    // Competing re-quote either wins before payment (no approval) or sees a
    // completed order. Individual CAS retries cannot orphan a payment.
    const racing=await add(); const q=await quote(racing);
    await Promise.allSettled([approveDemoPayment(racing.readToken,{quoteId:q.id,revision:q.revision,idempotencyKey:'race'}),runRestaurantTool(racing.toolToken,'quoteOrder',{fulfillment:'pickup'})]);
    const raced=(await sessionForToken(racing.readToken,'read'))!.data;
    assert.equal(raced.payments.length,raced.orders.length);
    for(const payment of raced.payments) assert.equal(payment.orderNumber,raced.orders[0].number);
    const edited=await add(); const eq=await quote(edited);
    await Promise.allSettled([approveDemoPayment(edited.readToken,{quoteId:eq.id,revision:eq.revision,idempotencyKey:'edit-race'}),runRestaurantTool(edited.toolToken,'updateCart',{revision:eq.revision,items:[]})]);
    const ed=(await sessionForToken(edited.readToken,'read'))!.data;
    assert.equal(ed.payments.length,ed.orders.length);
    // Day rollover while the active session is valid must not repeat payment.
    try {
      Date.now=()=>Date.parse('2026-12-11T04:59:00Z');
      const midnight=await add();const mq=await quote(midnight);
      const input={quoteId:mq.id,revision:mq.revision,idempotencyKey:'midnight'};
      const result=await approveDemoPayment(midnight.readToken,input);
      Date.now=()=>Date.parse('2026-12-11T05:01:00Z');
      assert.equal((await approveDemoPayment(midnight.readToken,input)).order.number,result.order.number);
      assert.deepEqual(await runRestaurantTool(midnight.toolToken,'placeOrder',{quoteId:mq.id}),{order:result.order});
    } finally { Date.now=realNow; }

    const browser=await add(); const bq=await quote(browser);
    const req=(path:string,origin:string,body:unknown,host='localhost:3000',extra={})=>new Request('http://0.0.0.0:3000'+path,{method:'POST',headers:{Origin:origin,Host:host,Authorization:'Bearer '+browser.readToken,...extra},body:JSON.stringify(body)});
    assert.equal((await commandsRoute(req('/api/restaurant/commands','http://localhost:3000',{tool:'getMenu',args:{}}))).status,200);
    const response=await paymentRoute(req('/api/demo-payments','http://localhost:3000',{quoteId:bq.id,revision:bq.revision,idempotencyKey:'browser'}));
    assert.equal(response.status,200);
    const result=await response.json(); assert.equal(result.payment.orderNumber,result.order.number); assert.match(result.agentMessage,new RegExp(result.order.number));
    assert.equal((await paymentRoute(req('/api/demo-payments','https://evil.example',{},'localhost:3000',{'x-forwarded-host':'evil.example','x-forwarded-proto':'https'}))).status,403);
    assert.equal((await paymentRoute(new Request('http://localhost:3000/api/demo-payments',{method:'POST',headers:{Authorization:'Bearer '+browser.readToken},body:'{}'}))).status,403);
    process.env.RESTAURANT_BROWSER_ORIGIN='https://shop.example.test';
    assert.equal((await commandsRoute(req('/api/restaurant/commands','https://shop.example.test',{tool:'getMenu',args:{}}))).status,200);
    assert.equal((await commandsRoute(req('/api/restaurant/commands','http://localhost:3000',{tool:'getMenu',args:{}}))).status,403);
    delete process.env.RESTAURANT_BROWSER_ORIGIN;

    const legacy=await createRestaurantSession(); const key='restaurant:v2:session:'+legacy.toolToken.slice(0,32);keys.push(key);
    const runtime=globalThis as typeof globalThis & {restaurantLocalSessions:Map<string,{value:string;expiresAt:number}>};
    const raw=redis ? await redis.get(key) : runtime.restaurantLocalSessions.get(key)!.value;
    const old=JSON.parse(raw!);delete old.version;delete old.data.payments;delete old.data.view;delete old.data.restaurantId;
    if(redis) await redis.set(key,JSON.stringify(old),'PX',60000); else runtime.restaurantLocalSessions.get(key)!.value=JSON.stringify(old);
    assert.equal(await sessionForToken(legacy.readToken,'read'),null);
    await assert.rejects(runRestaurantTool(legacy.toolToken,'getMenu',{}),/expired/);
    assert.equal((await stateRoute(new Request('http://localhost/api/restaurant/state',{headers:{Authorization:'Bearer '+legacy.readToken}}))).status,401);
    const revoked=await add();await revokeRestaurantTools(revoked.toolToken);
    await assert.rejects(runRestaurantTool(revoked.toolToken,'getMenu',{}),/expired/);

    const context=new ApplicationContext(); const internal=context.prepare('Read getMenu for the committed cart.');
    assert.equal(context.prepare('Read getMenu for the committed cart.'),internal);
    const human={uid:'0',turn_id:1,text:'Read getMenu for the committed cart.',status:1};
    assert.deepEqual(context.visible([human],'1000'),[human]);
    const prefix={uid:'0',turn_id:2,text:internal.slice(0,8),status:0};
    assert.equal(context.visible([prefix],'1000').length,0);
    assert.equal(context.visible([{...prefix,text:'[application notes from the actual customer]',status:1}],'1000').length,1);
    const cut=20;
    const parts=[{uid:'0',turn_id:3,text:internal.slice(0,cut),status:0},{uid:'0',turn_id:3,text:internal.slice(cut),status:1}];
    assert.equal(context.visible(parts,'1000').length,0);
    assert.equal(context.visible([{uid:'0',turn_id:3,text:'Another internal segment.',status:2}],'1000').length,0);
    assert.equal(context.visible([{uid:'1000',turn_id:3,text:'Your bowl is in the bag.',status:1}],'1000').length,1);
    assert.equal(context.visible([{uid:'0',turn_id:4,text:internal.replace(/ /g,'\n '),status:1}],'1000').length,0);
    assert.equal(context.visible([{uid:'0',turn_id:5,text:'I want two bowls.',status:0}],'1000').length,1);

    const complete={NEXT_PUBLIC_AGORA_APP_ID:'synthetic-app',NEXT_AGORA_APP_CERTIFICATE:'synthetic-cert',RESTAURANT_TOOL_ORIGIN:'https://tools.example.test',AGORA_CUSTOMER_ID:'synthetic-id',AGORA_CUSTOMER_SECRET:'synthetic-secret',RESTAURANT_PIZZA_VOICE_ID:'voice1',RESTAURANT_BURGER_VOICE_ID:'voice2',RESTAURANT_MEXICAN_VOICE_ID:'voice3'};
    assert.deepEqual(restaurantConfigErrors(complete),[]);
    for(const name of Object.keys(complete)) assert.ok(restaurantConfigErrors({...complete,[name]:''}).some(error=>error.includes(name)));
    assert.ok(restaurantConfigErrors({...complete,VERCEL_ENV:'preview'}).some(error=>error.includes('REDIS_URL')));
    assert.ok(restaurantConfigErrors({...complete,RESTAURANT_TOOL_ORIGIN:'http://localhost:3000'}).length);
    assert.deepEqual(restaurantConfigErrors({...complete,RESTAURANT_BROWSER_ORIGIN:'http://localhost:3000'}),[]);
    const dir=await mkdtemp(join(tmpdir(),'takeout-doctor-'));
    try {
      await writeFile(join(dir,'env.local.example'),'');
      await writeFile(join(dir,'.env.local'),'NEXT_PUBLIC_AGORA_APP_ID=local-value\nNEXT_AGORA_APP_CERTIFICATE=local-value\n');
      const doctor=resolve('scripts/doctor.mjs');
      const env={NODE_ENV:'test' as const,PATH:process.env.PATH,npm_config_user_agent:'pnpm/9.15.9',...complete};
      const ok=spawnSync(process.execPath,[doctor],{cwd:dir,env,encoding:'utf8'});
      assert.equal(ok.status,0,ok.stderr);
      const fail=spawnSync(process.execPath,[doctor],{cwd:dir,env:{...env,AGORA_CUSTOMER_SECRET:''},encoding:'utf8'});
      assert.equal(fail.status,1);assert.match(fail.stderr,/AGORA_CUSTOMER_SECRET/);assert.ok(!fail.stderr.includes('synthetic-secret'));
    } finally {await rm(dir,{recursive:true,force:true});}
    console.log(`Takeout review regressions passed (${redis?'Redis CAS':'process-local CAS'}): modifiers, atomic checkout/races, origin policy, legacy rejection, caption provenance and doctor.`);
  } finally {
    if(redis){if(keys.length) await redis.del(...keys);await redis.quit();}
    await (globalThis as typeof globalThis & {restaurantRedis?:Redis}).restaurantRedis?.quit();
  }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
