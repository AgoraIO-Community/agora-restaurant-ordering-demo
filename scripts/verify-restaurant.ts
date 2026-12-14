import assert from 'node:assert/strict';
import { Agent, AgoraClient } from 'agora-agents';
import { NextRequest } from 'next/server';
import { GET } from '../app/api/restaurant/state/route';
import { POST } from '../app/api/restaurant/tools/route';
import { createRestaurantSession } from '../lib/restaurant/store';
import { approveDemoPayment } from '../lib/restaurant/business';
import type { RestaurantState } from '../lib/restaurant/types';

type Session = Awaited<ReturnType<typeof createRestaurantSession>>;

async function invoke(token: string, tool: string, args: Record<string, unknown>) {
  return POST(new Request('http://localhost/api/restaurant/tools', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token },
    body: JSON.stringify({ tool, args }),
  }));
}

async function call(session: Session, tool: string, args: Record<string, unknown> = {}) {
  if (tool === 'placeOrder') {
    const state = await snapshotFor(session.readToken);
    if (state.quote?.id === args.quoteId) await approveDemoPayment(session.readToken,{quoteId:args.quoteId,revision:state.quote?.revision,idempotencyKey:'test-'+args.quoteId}).catch(()=>{});
  }
  const response = await invoke(session.toolToken, tool, args);
  assert.equal(response.status, 200);
  return response.json();
}

const item = { itemId: 'garden', size: 'large', quantity: 1, removeToppings: ['onions'] };

async function snapshotFor(readToken: string): Promise<RestaurantState> {
  const response = await GET(new Request('http://localhost/api/restaurant/state', {
    headers: { Authorization: 'Bearer ' + readToken },
  }));
  assert.equal(response.status, 200);
  return response.json();
}

async function verifyRejectedOrExpiredRequests() {
  const session = await createRestaurantSession();
  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', dateStyle: 'short',
  }).format(new Date(Date.now() + 2 * 86_400_000));
  const args = { date, time: '17:00', partySize: 2 };
  const booking = await call(session, 'findTables', args);
  assert.ok(booking.proposal);
  assert.equal((await call(session, 'findTables', { ...args, date: 'invalid' })).code, 'invalid_date');
  assert.equal((await snapshotFor(session.readToken)).tableProposal, undefined, 'Invalid search must clear the old proposal');
  assert.equal((await call(session, 'reserveTable', { proposalId: booking.proposal.id })).code, 'stale_proposal');

  await call(session, 'updateCart', { revision: 0, items: [item] });
  const quoted = await call(session, 'quoteOrder', { fulfillment: 'pickup' });
  const originalNow = Date.now;
  Date.now = () => quoted.quote.expiresAt;
  try {
    assert.equal((await call(session, 'placeOrder', { quoteId: quoted.quote.id })).code, 'stale_quote');
    assert.equal((await snapshotFor(session.readToken)).quote, undefined, 'Expired quotes must disappear from the state API');
  } finally {
    Date.now = originalNow;
  }

  const largeCart = await call(session, 'updateCart', {
    revision: quoted.revision, items: Array.from({ length: 12 }, () => ({ ...item, quantity: 20 })),
  });
  assert.equal(largeCart.ok, true);
  assert.equal((await call(session, 'quoteOrder', { fulfillment: 'pickup' })).code, 'order_too_large');
}

async function verifyDineIn() {
  const originalNow = Date.now;
  Date.now = () => Date.parse('2026-11-26T17:00:00Z'); // Noon in Boston.
  try {
    const session = await createRestaurantSession();
    await call(session, 'updateCart', { revision: 0, items: [item] });
    const noSeat = await call(session, 'quoteOrder', { fulfillment: 'dine-in' });
    assert.equal(noSeat.code, 'seating_required');

    const options = await call(session, 'findTables', { date: '2026-11-26', time: 'now', partySize: 4 });
    assert.equal(options.proposal.immediate, true);
    const { reservation } = await call(session, 'reserveTable', { proposalId: options.proposal.id });
    const { quote } = await call(session, 'quoteOrder', {
      fulfillment: 'dine-in', reservationNumber: reservation.number,
    });
    assert.equal(quote.reservationNumber, reservation.number);
    assert.equal(quote.items[0].itemId, item.itemId);
    assert.equal(quote.deliveryFeeCents, 0);
    assert.equal(quote.estimatedAt, undefined);
    const { order } = await call(session, 'placeOrder', { quoteId: quote.id });
    assert.equal(order.quote.fulfillment, 'dine-in');
    assert.equal(order.quote.reservationNumber, reservation.number);

    const seated = await createRestaurantSession();
    await call(seated, 'updateCart', { revision: 0, items: [item] });
    const honoredSeat = await call(seated, 'quoteOrder', { fulfillment: 'dine-in', alreadySeated: true });
    assert.equal(honoredSeat.quote.fulfillment, 'dine-in');
  } finally {
    Date.now = originalNow;
  }
}

async function verifyFlexibleTableSearch() {
  const originalNow = Date.now;
  Date.now = () => Date.parse('2026-12-03T17:00:00Z');
  try {
    const session = await createRestaurantSession();
    const date = '2026-12-04';
    const exact = await call(session, 'findTables', { date, time: '18:30', partySize: 4 });
    assert.equal(exact.availability, 'exact_time');
    assert.equal(exact.proposal.startsAt, date + 'T18:30');
    const nearby = await call(session, 'findTables', { date, time: '17:30', partySize: 4 });
    assert.equal(nearby.availability, 'options');
    assert.equal(nearby.proposal, undefined);
    assert.equal(nearby.options[0].startsAt, date + 'T17:00');
    const flexible = await call(session, 'findTables', { partySize: 4 });
    assert.equal(flexible.availability, 'options');
    assert.ok(flexible.options.length > 0);
    assert.ok(flexible.options.every((slot: { partySize: number }) => slot.partySize === 4));
    await call(session, 'findTables', { date, time: '17:30', partySize: 4 });
    const selected = { startsAt: date + 'T18:30', partySize: 4 };
    const recovery = await call(session, 'reserveTable', { proposalId: exact.proposal.id, ...selected });
    assert.equal(recovery.code, 'stale_proposal');
    assert.equal(recovery.recovery.proposal.startsAt, selected.startsAt);
    assert.notEqual(recovery.recovery.proposal.id, exact.proposal.id);
    let state = await snapshotFor(session.readToken);
    assert.equal(state.tableProposal?.id, recovery.recovery.proposal.id);
    assert.equal(state.reservations.length, 0);

    const updatedSelection = { startsAt: date + 'T17:00', partySize: 4 };
    const changed = await call(session, 'reserveTable', { proposalId: recovery.recovery.proposal.id, ...updatedSelection });
    assert.equal(changed.code, 'stale_proposal');
    assert.equal(changed.recovery.proposal.startsAt, updatedSelection.startsAt);
    state = await snapshotFor(session.readToken);
    assert.equal(state.reservations.length, 0);
    const restored = await call(session, 'reserveTable', { proposalId: changed.recovery.proposal.id, ...selected });
    assert.equal(restored.code, 'stale_proposal');
    assert.equal(restored.recovery.proposal.startsAt, selected.startsAt);
    const { reservation } = await call(session, 'reserveTable', { proposalId: restored.recovery.proposal.id, ...selected });
    assert.match(reservation.number, /^NPT-/);
    assert.equal(reservation.slot.startsAt, selected.startsAt);
    assert.equal((await snapshotFor(session.readToken)).reservations[0].number, reservation.number);
  } finally {
    Date.now = originalNow;
  }
}

async function main() {
  const realNow = Date.now;
  Date.now = () => Date.parse('2026-11-26T12:05:00Z');
  try {
    const beforeOpening = await createRestaurantSession();
    await call(beforeOpening, 'updateCart', { revision: 0, items: [item] });
    const { quote } = await call(beforeOpening, 'quoteOrder', { fulfillment: 'pickup' });
    assert.equal(quote.estimatedTimeLabel, 'Nov 26, 2026, 11:13 AM Boston time');
    assert.equal(quote.scheduledPrepTimeLabel, 'Nov 26, 2026, 11:00 AM Boston time');
    const { order } = await call(beforeOpening, 'placeOrder', { quoteId: quote.id });
    assert.equal(order.quote.estimatedTimeLabel, quote.estimatedTimeLabel);
    assert.equal((await snapshotFor(beforeOpening.readToken)).orders[0].quote.estimatedTimeLabel, quote.estimatedTimeLabel);
  } finally {
    Date.now = realNow;
  }
  await verifyDineIn();
  await verifyFlexibleTableSearch();
  await verifyRejectedOrExpiredRequests();
  let a = await createRestaurantSession();
  const b = await createRestaurantSession();
  assert.equal((await invoke(a.readToken, 'getMenu', {})).status, 401);
  assert.equal((await GET(new Request('http://localhost', {
    headers: { Authorization: 'Bearer ' + a.toolToken },
  }))).status, 401);
  const menu = await call(a, 'getMenu');
  assert.equal(menu.revision, 0);
  assert.equal((await call(a, 'updateCart', { revision: 0, items: [{ ...item, size: 'constructor' }] })).code, 'invalid_size');
  assert.equal((await call(a, 'updateCart', { revision: 0, items: [{ itemId: 'lemonade', size: 'regular', quantity: 1 }] })).code, 'sold_out');
  assert.equal((await call(a, 'updateCart', { revision: 0, items: [item] })).ok, true);
  const pickup = await call(a, 'quoteOrder', { fulfillment: 'pickup' });
  assert.equal(pickup.quote.totalCents, 2140);
  if (pickup.quote.scheduledPrepAt) {
    assert.equal(Date.parse(pickup.quote.estimatedAt) - Date.parse(pickup.quote.scheduledPrepAt), pickup.quote.prepMinutes * 60_000);
  } else {
    assert.equal(pickup.quote.estimateMinutes, pickup.quote.prepMinutes);
  }
  assert.equal((await call(a, 'updateCart', { revision: pickup.revision, items: [{ ...item, quantity: 6 }] })).ok, true);
  assert.equal((await call(a, 'placeOrder', { quoteId: pickup.quote.id })).code, 'stale_quote');
  const largePickup = await call(a, 'quoteOrder', { fulfillment: 'pickup' });
  assert.ok(largePickup.quote.prepMinutes > pickup.quote.prepMinutes);
  const placedPickup = await call(a, 'placeOrder', { quoteId: largePickup.quote.id });
  assert.ok(placedPickup.order.number.startsWith('DEMO-'));

  a = await createRestaurantSession();
  const revision = (await call(a, 'getMenu')).revision;
  await call(a, 'updateCart', { revision, items: [item] });
  const route = await call(a, 'getStoreRoute', { location: 'Copley Square', mode: 'walk' });
  assert.equal(route.route.source, 'demo');
  const delivery = await call(a, 'quoteOrder', { fulfillment: 'delivery', location: 'Boston Common' });
  if (delivery.quote.scheduledPrepAt) {
    assert.equal(Date.parse(delivery.quote.estimatedAt) - Date.parse(delivery.quote.scheduledPrepAt),
      (delivery.quote.prepMinutes + 5 + 9) * 60_000);
  } else {
    assert.equal(delivery.quote.estimateMinutes, delivery.quote.prepMinutes + 5 + 9);
  }
  assert.equal((await call(a, 'quoteOrder', { fulfillment: 'delivery', location: 'Logan Airport' })).code, 'outside_delivery_area');
  assert.equal((await call(a, 'placeOrder', { quoteId: delivery.quote.id })).code, 'stale_quote');
  const fresh = await call(a, 'quoteOrder', { fulfillment: 'delivery', location: 'Boston Common' });
  const bookings = await Promise.all([1, 2].map(() => call(a, 'placeOrder', { quoteId: fresh.quote.id })));
  assert.equal(bookings[0].order.number, bookings[1].order.number);

  const date = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York', dateStyle: 'short',
  }).format(new Date(Date.now() + 2 * 86_400_000));
  const bookingArgs = { date, time: '18:30', partySize: 6 };
  const first = await call(a, 'findTables', bookingArgs);
  const second = await call(b, 'findTables', bookingArgs);
  const results = await Promise.all([
    call(a, 'reserveTable', { proposalId: first.proposal.id }),
    call(b, 'reserveTable', { proposalId: second.proposal.id }),
  ]);
  assert.ok(results.every(result => result.ok));
  assert.notEqual(results[0].reservation.number, results[1].reservation.number);
  for (const [i, session] of [a, b].entries()) {
    const receipt = await snapshotFor(session.readToken);
    assert.deepEqual(receipt.reservations.map(r => r.number), [results[i].reservation.number]);
    const repeat = await call(session, 'reserveTable', { proposalId: results[i].reservation.slot.id });
    assert.equal(repeat.reservation.number, results[i].reservation.number);
    const sameTime = await call(session, 'findTables', bookingArgs);
    assert.equal(sameTime.proposal, undefined, 'The only six-person table is booked for this call.');
  }
  const newCall = await createRestaurantSession();
  assert.ok((await call(newCall, 'findTables', bookingArgs)).proposal);
  const read = await GET(new Request('http://localhost', { headers: { Authorization: 'Bearer ' + a.readToken } }));
  const snapshot = await read.json() as RestaurantState;
  assert.equal(snapshot.orders.length, 1);
  assert.equal(snapshot.orders[0].quote.fulfillment, 'delivery');
  assert.deepEqual(snapshot.cart, []);
  assert.equal(snapshot.reservations.length, 1);

  process.env.AGORA_CUSTOMER_ID = 'test';
  process.env.AGORA_CUSTOMER_SECRET = 'test';
  process.env.RESTAURANT_PIZZA_VOICE_ID = 'test-voice';
  process.env.RESTAURANT_BURGER_VOICE_ID = 'test-voice';
  process.env.RESTAURANT_MEXICAN_VOICE_ID = 'test-voice';
  process.env.RESTAURANT_TOOL_ORIGIN = 'https://restaurant.example.com';
  process.env.NEXT_PUBLIC_AGORA_APP_ID = '0123456789abcdef0123456789abcdef';
  process.env.NEXT_AGORA_APP_CERTIFICATE = 'fedcba9876543210fedcba9876543210';
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify({result:'success'}),{status:200})) as typeof fetch;
  const start = (await import('../app/api/invite-agent/route')).POST;
  const create = Agent.prototype.createSession;
  let captured: Agent | undefined;
  Agent.prototype.createSession = (function (this: Agent) {
    captured = this;
    return { start: async () => 'test-agent' };
  }) as unknown as typeof Agent.prototype.createSession;
  try {
    const response = await start(new NextRequest('http://localhost/api/invite-agent', {
      method: 'POST', body: JSON.stringify({ channel_name: 'test', requester_id: '123' }),
    }));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(captured?.advancedFeatures?.enable_tools, true);
    const tool = captured?.llm?.tools?.find(definition => definition.function.name === 'getMenu');
    assert.equal(tool?.server.url, 'https://restaurant.example.com/api/restaurant/tools');
    assert.equal(tool?.server.body?.args, '{{args.input}}');
    assert.match(captured?.instructions || '', /atomically approves the simulation and creates the order/);
    const toolToken = tool?.server.headers?.Authorization.slice('Bearer '.length);
    assert.ok(toolToken);
    assert.notEqual(toolToken, result.restaurant_read_token);
    assert.equal((await invoke(toolToken, 'getMenu', {})).status, 200);
    const stop = (await import('../app/api/stop-conversation/route')).POST;
    const originalStop = AgoraClient.prototype.stopAgent;
    const requestStop = () => stop(new Request('http://localhost/api/stop-conversation', {
      method: 'POST', body: JSON.stringify({ agent_id: result.agent_id }),
    }));
    try {
      AgoraClient.prototype.stopAgent = async () => { throw new Error('Temporary stop failure'); };
      assert.equal((await requestStop()).status, 500);
      assert.equal((await invoke(toolToken, 'getMenu', {})).status, 200);
      AgoraClient.prototype.stopAgent = async () => { throw { statusCode: 404 }; };
      assert.equal((await requestStop()).status, 200);
      assert.equal((await invoke(toolToken, 'updateCart', { revision: 0, items: [item] })).status, 401);
    } finally {
      AgoraClient.prototype.stopAgent = originalStop;
    }

    assert.equal((await GET(new Request('http://localhost', {
      headers: { Authorization: 'Bearer ' + result.restaurant_read_token },
    }))).status, 200);
  } finally {
    Agent.prototype.createSession = create;
    globalThis.fetch = originalFetch;
  }
  console.log('Restaurant pickup, delivery, stale quotes, idempotency, table capacity, and Agora tool registration passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
