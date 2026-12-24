import { randomBytes } from 'node:crypto';
import { SCENARIO_KNOWLEDGE as restaurant } from '../scenario-knowledge';
import { restaurantRouteProvider } from './routes';
import { updateRestaurantSession, type CartEdits, type Scope } from './store';
import { restaurantCatalog, restaurantProfile, dailySpecials } from './catalog';
import { notifyRestaurantChange } from './events';
import type { CartLine, RestaurantState, TableOption, TableProposal } from './types';

interface TableSearchResult {
  availability: 'exact_time' | 'options' | 'no_availability';
  options: TableOption[];
  proposal?: TableProposal;
  timeZone: string;
}

interface CartRecovery {
  revision: number;
  cart: CartLine[];
  id?: string;
  items?: CartLine[];
  needsConfirmation?: boolean;
}

export class RestaurantProblem extends Error {
  constructor(readonly code: string, message: string, readonly recovery?: TableSearchResult | CartRecovery) { super(message); }
}

const tables = [
  { id: '2A', seats: 2 }, { id: '2B', seats: 2 }, { id: '4A', seats: 4 }, { id: '6A', seats: 6 },
];
const seatings = ['11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00'];
const localFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: restaurant.timeZone,
  dateStyle: 'short',
  timeStyle: 'short',
});
const bostonOffset = new Intl.DateTimeFormat('en-US', {
  timeZone: restaurant.timeZone,
  timeZoneName: 'longOffset',
});
const bostonDateTime = new Intl.DateTimeFormat('en-US', {
  timeZone: restaurant.timeZone,
  dateStyle: 'medium',
  timeStyle: 'short',
});
const quoteLifetime = 3 * 60 * 1000;
const deliveryRadiusMiles = 3;

type Args = Record<string, unknown>;

function formatCents(cents: number) {
  return '$' + (cents / 100).toFixed(2);
}

function text(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > 150) {
    throw new RestaurantProblem('invalid_input', 'Provide a valid ' + field + '.');
  }
  return value.trim();
}

function quantity(value: unknown, field: string, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > max) {
    throw new RestaurantProblem('invalid_input', field + ' must be a whole number between 1 and ' + max + '.');
  }
  return value;
}

function options(value: unknown, allowed: readonly string[], label: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(choice => typeof choice === 'string' && allowed.includes(choice))) {
    throw new RestaurantProblem('invalid_modifier', 'Available ' + label + ': ' + (allowed.join(', ') || 'none') + '.');
  }
  return [...new Set<string>(value)];
}

function cartLine(value: unknown, restaurantId: string, now = Date.now()): CartLine {
  const profile = restaurantProfile(restaurantId);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new RestaurantProblem('invalid_input', 'Provide each item, size and quantity.');
  }
  const item = value as Args;
  const spec = profile.menu.find(entry => entry.id === item.itemId);
  if (!spec) throw new RestaurantProblem('unknown_item', 'Use a menu item ID from getMenu.');
  if ('soldOut' in spec && spec.soldOut) {
    throw new RestaurantProblem('sold_out', spec.name + ' is sold out. Look up available alternatives.');
  }
  const size = text(item.size, 'size');
  const unitCents = (spec.prices as Record<string, number>)[size];
  if (typeof unitCents !== 'number') {
    throw new RestaurantProblem('invalid_size', spec.name + ' sizes: ' + Object.keys(spec.prices).join(', ') + '.');
  }
  const removeToppings = options(item.removeToppings, spec.toppings, 'toppings to remove');
  const extraToppings = options(item.extraToppings, spec.toppings.length ? [...new Set(profile.menu.flatMap(i => i.toppings))] : [], 'extra toppings');
  const inputModifiers = item.modifiers ?? {};
  if (!inputModifiers || typeof inputModifiers !== 'object' || Array.isArray(inputModifiers)) throw new RestaurantProblem('invalid_modifier', 'Provide modifier groups.');
  const rawModifiers = inputModifiers as Record<string, unknown>;
  if (Object.keys(rawModifiers).some(key => !spec.modifierGroups.some(g => g.id === key))) throw new RestaurantProblem('invalid_modifier', 'Unknown modifier group.');
  const modifiers: Record<string, string[]> = {};
  let modifierCents = 0;
  for (const group of spec.modifierGroups) {
    const raw = rawModifiers[group.id];
    const selected = options(typeof raw === 'string' ? [raw] : raw, group.options.filter(o => o.available !== false).map(o => o.id), group.name);
    if (selected.length < group.min || selected.length > group.max) throw new RestaurantProblem('required_modifier', `Choose ${group.min} to ${group.max} options for ${group.name}.`);
    modifiers[group.id] = selected;
    modifierCents += selected.reduce((sum, id) => sum + group.options.find(o => o.id === id)!.priceCents, 0);
  }
  if (modifiers.meal?.includes('make-meal') && (!modifiers.side?.length || !modifiers.drink?.length)) throw new RestaurantProblem('required_modifier','Choose a side and drink for the meal.');
  if (!modifiers.meal?.includes('make-meal') && (modifiers.side?.length || modifiers.drink?.length)) throw new RestaurantProblem('invalid_modifier','Choose Make it a meal before selecting a meal side or drink.');
  const special = dailySpecials(restaurantId, now).specials.find(s => s.itemId === spec.id && s.size === size);
  return {
    itemId: spec.id, name: spec.name, size, quantity: quantity(item.quantity, 'Quantity', 20),
    removeToppings, extraToppings, modifiers, unitCents: unitCents + extraToppings.length * 200 + modifierCents - (special?.discountCents ?? 0),
  };
}

async function findRoute(value: unknown, mode: 'drive' | 'walk') {
  const route = await restaurantRouteProvider.lookup(text(value, 'Boston location'), mode);
  if (!route) {
    throw new RestaurantProblem('unknown_location', 'For a simulated route, use ' + restaurant.routeExamples.join(', ') + '.');
  }
  return route;
}

function kitchenTiming(now: number, pizzas: number) {
  const local = localFormatter.format(new Date(now));
  const minutes = Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));
  const basicPrep = Math.max(8, Math.ceil(pizzas / 2) * 9);
  if (basicPrep + 4 > (22 - 11) * 60) {
    throw new RestaurantProblem('order_too_large', 'The kitchen cannot finish this order in one day. Ask the caller to reduce the quantity.');
  }
  const prepMinutes = basicPrep + (minutes >= 17 * 60 && minutes < 20 * 60 ? 10 : 4);
  if (minutes >= 11 * 60 && minutes + prepMinutes <= 22 * 60) {
    return { startsAt: now, prepMinutes };
  }

  const morning = new Date(local.slice(0, 10) + 'T16:00:00Z');
  if (minutes >= 11 * 60) morning.setUTCDate(morning.getUTCDate() + 1);
  const offset = bostonOffset.formatToParts(morning).find(part => part.type === 'timeZoneName')?.value;
  const startsAt = Date.parse(morning.toISOString().slice(0, 10) + 'T11:00:00' + offset?.replace('GMT', ''));
  return { startsAt, prepMinutes: basicPrep + 4 };
}

async function quoteOrder(state: RestaurantState, args: Args) {
  const fulfillment = args.fulfillment;
  if (fulfillment !== 'pickup' && fulfillment !== 'delivery' && fulfillment !== 'dine-in') {
    throw new RestaurantProblem('invalid_input', 'Ask whether the order is for dine-in, pickup, or delivery.');
  }

  if (state.orders.length) throw new RestaurantProblem('demo_complete', 'This order is complete. Start a new demo to order again.');
  if (!state.cart.length) throw new RestaurantProblem('empty_cart', 'Add the requested items first.');
  state.quote = undefined;
  state.revision += 1;
  const route = fulfillment === 'delivery' ? await findRoute(args.location, 'drive') : undefined;
  if (route && route.miles > deliveryRadiusMiles) {
    throw new RestaurantProblem('outside_delivery_area', 'This location is outside our demo delivery area. Offer pickup.');
  }

  const now = Date.now();
  state.cart = state.cart.map(line => cartLine(line, state.restaurantId, now));
  const specials = dailySpecials(state.restaurantId, now);
  const pizzas = state.cart.reduce((total, item) => total + (item.size === 'regular' ? 0 : item.quantity), 0);
  const reservation = fulfillment === 'dine-in' && typeof args.reservationNumber === 'string'
    ? state.reservations.find(entry => entry.number === args.reservationNumber)
    : undefined;
  if (fulfillment === 'dine-in' && (args.reservationNumber ? !reservation : args.alreadySeated !== true)) {
    throw new RestaurantProblem('seating_required', 'Confirm the caller already has a table or reserve one before quoting a dine-in order.');
  }
  const { startsAt, prepMinutes } = kitchenTiming(now, pizzas);
  const estimatedAt = startsAt + (prepMinutes + (route ? 5 + route.minutes : 0)) * 60_000;
  const estimateMinutes = Math.ceil((estimatedAt - now) / 60_000);
  const subtotalCents = state.cart.reduce((total, item) => total + item.quantity * item.unitCents, 0);
  const taxCents = Math.round(subtotalCents * 0.07);
  const deliveryFeeCents = route ? 399 : 0;
  state.quote = {
    id: randomBytes(12).toString('hex'),
    items: state.cart, fulfillment,
    subtotalCents, taxCents, deliveryFeeCents, totalCents: subtotalCents + taxCents + deliveryFeeCents,
    ...(fulfillment === 'dine-in' ? {} : {
      prepMinutes, estimateMinutes, estimatedAt: new Date(estimatedAt).toISOString(),
      estimatedTimeLabel: bostonDateTime.format(new Date(estimatedAt)) + ' Boston time',
      ...(startsAt > now ? {
        scheduledPrepAt: new Date(startsAt).toISOString(),
        scheduledPrepTimeLabel: bostonDateTime.format(new Date(startsAt)) + ' Boston time',
      } : {}),
    }),
    ...(reservation ? {
      reservationNumber: reservation.number,
      seatingTime: reservation.slot.startsAt,
      immediateSeating: reservation.slot.immediate,
    } : {}),
    specialsVersion: specials.specialsVersion, revision: state.revision, expiresAt: Math.min(now + quoteLifetime, specials.validUntil), ...(route ? { route } : {}),
  };
  state.view = { kind: 'quote' };
  return {
    quote: state.quote,
    revision: state.revision,
    currency: restaurant.currency,
    timeZone: restaurant.timeZone,
    formattedTotals: {
      subtotal: formatCents(subtotalCents),
      tax: formatCents(taxCents),
      deliveryFee: formatCents(deliveryFeeCents),
      total: formatCents(state.quote.totalCents),
    },
  };
}

function hasTable(state: RestaurantState, slot: TableOption) {
  const available = [...tables];
  for (const booking of state.reservations) {
    if (booking.slot.startsAt !== slot.startsAt) continue;
    const index = available.findIndex(table => table.seats >= booking.slot.partySize);
    if (index >= 0) available.splice(index, 1);
  }
  return available.some(table => table.seats >= slot.partySize);
}

function minuteOfDay(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

function currentSeating(localNow: string) {
  const minute = minuteOfDay(localNow.slice(11));
  if (minute < 11 * 60 || minute >= 22 * 60) return undefined;
  return seatings.findLast(seating => minuteOfDay(seating) <= minute);
}

function findTables(state: RestaurantState, args: Args): TableSearchResult {
  // Supersede the previous search even when the new request fails validation.
  state.tableOptions = [];
  state.tableProposal = undefined;
  const partySize = quantity(args.partySize, 'Party size', 6);
  const time = args.time == null || args.time === '' ? undefined : text(args.time, 'local time');
  const now = localFormatter.format(new Date(Date.now())).replace(' ', 'T');
  const today = now.slice(0, 10);
  const date = args.date == null || args.date === ''
    ? (time === 'now' ? today : undefined)
    : text(args.date, 'local date');
  const firstDay = new Date((date ?? today) + 'T12:00:00Z');
  const lastDay = new Date(today + 'T12:00:00Z');
  lastDay.setUTCDate(lastDay.getUTCDate() + 28);
  if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(+firstDay) ||
    firstDay.toISOString().slice(0, 10) !== date || date < today || firstDay > lastDay)) {
    throw new RestaurantProblem('invalid_date', 'Choose a Boston date within the next 28 days.');
  }
  if (time && time !== 'now' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new RestaurantProblem('invalid_time', 'Provide a local time as HH:mm.');
  }

  const immediate = time === 'now' && date === today;
  const current = immediate ? currentSeating(now) : undefined;
  const byPreference = time && time !== 'now' ? [...seatings].sort((a, b) =>
    Math.abs(minuteOfDay(a) - minuteOfDay(time)) - Math.abs(minuteOfDay(b) - minuteOfDay(time))) : seatings;
  const slots: TableOption[] = [];
  const endDay = date ? firstDay : lastDay;
  const day = new Date(firstDay);
  while (day <= endDay && slots.length < 3) {
    const localDate = day.toISOString().slice(0, 10);
    for (const seating of byPreference) {
      const slot = { startsAt: localDate + 'T' + seating, partySize };
      if (slot.startsAt > now && hasTable(state, slot)) slots.push(slot);
    }
    day.setUTCDate(day.getUTCDate() + 1);
  }
  const walkIn = current ? { startsAt: today + 'T' + current, partySize } : undefined;
  const requested = walkIn && hasTable(state, walkIn) ? walkIn
    : date && time ? slots.find(slot => slot.startsAt === date + 'T' + time) : undefined;
  state.tableOptions = slots.slice(0, 3);
  state.tableProposal = requested
    ? { ...requested, id: randomBytes(12).toString('hex'), ...(requested === walkIn ? { immediate: true } : {}) }
    : undefined;
  const availability = requested ? 'exact_time' : slots.length ? 'options' : 'no_availability';
  return { availability, options: state.tableOptions, proposal: state.tableProposal, timeZone: restaurant.timeZone };
}

function reserveTable(state: RestaurantState, args: Args) {
  const proposalId = text(args.proposalId, 'table proposal ID');
  const hasSelection = args.startsAt !== undefined || args.partySize !== undefined;
  let selection: TableOption | undefined;
  if (hasSelection) {
    const startsAt = text(args.startsAt, 'Boston seating date and time');
    const partySize = quantity(args.partySize, 'Party size', 6);
    if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(startsAt)) {
      throw new RestaurantProblem('invalid_time', 'Provide the selected Boston date and time as YYYY-MM-DDTHH:mm.');
    }
    selection = { startsAt, partySize };
  }

  const repeat = state.reservations.find(reservation => reservation.slot.id === proposalId);
  if (repeat && (!selection || (repeat.slot.startsAt === selection.startsAt && repeat.slot.partySize === selection.partySize))) {
    return { reservation: repeat };
  }
  const slot = state.tableProposal;
  const now = localFormatter.format(new Date(Date.now())).replace(' ', 'T');
  const currentSlot = now.slice(0, 10) + 'T' + currentSeating(now);
  const validSlot = slot && (slot.immediate ? slot.startsAt === currentSlot : slot.startsAt > now);
  const matchesSelection = !selection || (slot?.startsAt === selection.startsAt && slot.partySize === selection.partySize);
  if (!slot || slot.id !== proposalId || !validSlot || !matchesSelection) {
    const recovery = selection && findTables(state, {
      date: selection.startsAt.slice(0, 10),
      time: slot?.immediate && slot.startsAt === selection.startsAt ? 'now' : selection.startsAt.slice(11),
      partySize: selection.partySize,
    });
    throw new RestaurantProblem('stale_proposal',
      'Read back the refreshed proposal and ask for confirmation. If no proposal is available, offer the returned alternatives.',
      recovery);
  }

  if (!hasTable(state, slot)) throw new RestaurantProblem('table_unavailable', 'That seating just filled. Look up alternatives for the selected date and party size.');
  const reservation = { number: 'NPT-' + randomBytes(5).toString('hex').toUpperCase(), slot, confirmedAt: Date.now() };
  state.reservations.push(reservation);
  state.tableOptions = [];
  state.tableProposal = undefined;
  return { reservation };
}

function itemOptions(line: CartLine) {
  return JSON.stringify([
    line.itemId, line.size, [...line.removeToppings].sort(), [...line.extraToppings].sort(),
    Object.entries(line.modifiers ?? {}).map(([group, choices]) => [group, [...choices].sort()]),
  ]);
}

function checkVoiceQuantities(cart: CartLine[], current: CartLine[]) {
  const seen = new Map<string, number>();
  for (const line of cart) {
    const key = itemOptions(line);
    const previous = seen.get(key);
    // Split lines are legitimate above the per-line limit, or when preserving
    // separate items added through the browser.
    if (previous !== undefined && previous + line.quantity <= 20) {
      const existing = current.filter(item => itemOptions(item) === key);
      const requested = cart.filter(item => itemOptions(item) === key);
      if (requested.length > existing.length) {
        throw new RestaurantProblem('duplicate_item',
          'Repeated ' + line.name + '. Use one line with exactly the quantity the caller requested. Ask if unsure.');
      }
    }
    seen.set(key, line.quantity);
  }
}

function readRevision(value: unknown) {
  const number = typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) ? Number(value) : value;
  return typeof number === 'number' && Number.isSafeInteger(number) && number >= 0 ? number : undefined;
}

// Merge only disjoint menu items. Lines of one item (including different
// sizes and modifiers) stay together because the cart has no stable line IDs.
function mergeCart(pending: NonNullable<CartEdits['pending']>, current: CartLine[]) {
  const { base, items } = pending;
  if (!base) return;
  const ids = new Set([...base, ...items].map(line => line.itemId));
  const changed = new Set<string>();
  for (const id of ids) {
    const group = (cart: CartLine[]) => JSON.stringify(cart.filter(line => line.itemId === id));
    const before = group(base);
    const desired = group(items);
    if (desired === before) continue;
    const latest = group(current);
    if (latest !== before && latest !== desired) return;
    changed.add(id);
  }
  const merged = [
    ...current.filter(line => !changed.has(line.itemId)),
    ...items.filter(line => changed.has(line.itemId)),
  ];
  if (merged.length <= 12) return merged;
}

function cartRecovery(state: RestaurantState, edits: CartEdits): CartRecovery {
  const current = { revision: state.revision, cart: state.cart };
  const pending = edits.pending;
  if (!pending) return current;
  return {
    ...current, id: pending.id, items: pending.items,
    needsConfirmation: !mergeCart(pending, state.cart),
  };
}

function cartConflict(state: RestaurantState, edits: CartEdits) {
  const recovery = cartRecovery(state, edits);
  const message = recovery.needsConfirmation
    ? 'The same item may have changed. Ask the caller which changes to keep before discarding the pending edit.'
    : 'Call resolveCartChange with the returned id, revision and action retry. The requested items are saved.';
  return new RestaurantProblem('cart_changed', message, recovery);
}

function checkoutPaused() {
  return new RestaurantProblem('cart_changed', 'Confirm or cancel your voice change with the assistant before checkout.');
}

function invalidateCheckout(state: RestaurantState) {
  state.quote = undefined;
  if (state.view.kind === 'quote' || state.view.kind === 'payment') state.view = { kind: 'cart' };
  // RTM clients ignore snapshots at a revision they have already seen.
  state.revision += 1;
}

function updateCart(state: RestaurantState, edits: CartEdits, tool: string, args: Args, scope: Scope) {
  if (state.orders.length) throw new RestaurantProblem('demo_complete', 'Start a new demo to order again.');
  const revision = readRevision(args.revision);
  const pending = edits.pending;
  let items = args.items;
  if (tool === 'resolveCartChange') {
    if (scope !== 'tool' || !pending || pending.id !== args.id) {
      throw new RestaurantProblem('invalid_change', 'Read the latest cart with getMenu.');
    }
    if (state.revision !== revision) throw cartConflict(state, edits);
    if (args.action === 'discard') {
      delete edits.pending;
      invalidateCheckout(state);
      return { cart: state.cart, revision: state.revision };
    }
    if (args.action !== 'retry') throw new RestaurantProblem('invalid_input', 'Choose retry or discard.');
    items = mergeCart(pending, state.cart);
    if (!items) throw cartConflict(state, edits);
  } else if (scope === 'tool' && pending) {
    throw cartConflict(state, edits);
  }
  if (!Array.isArray(items) || items.length > 12) {
    throw new RestaurantProblem('invalid_input', 'Provide up to 12 cart lines.');
  }
  const requestedCart = items.map(item => cartLine(item, state.restaurantId));
  const cart = args.preserveUnrelated === true
    ? [
      ...state.cart.filter(line => !requestedCart.some(item => item.itemId === line.itemId)),
      ...requestedCart,
    ]
    : requestedCart;
  if (cart.length > 12) throw new RestaurantProblem('invalid_input', 'Provide up to 12 cart lines.');
  if (scope === 'tool' && tool === 'updateCart') checkVoiceQuantities(cart, state.cart);
  if (state.revision !== revision) {
    if (scope === 'read') {
      throw new RestaurantProblem('cart_changed', 'Refresh the cart before updating.', {
        revision: state.revision, cart: state.cart,
      });
    }
    // Navigation and quoting advance the revision without replacing cart lines.
    let base: CartLine[] | undefined;
    if (state.revision === 0) base = [];
    else if (revision !== undefined && revision < state.revision) {
      if (revision >= (edits.currentSince ?? state.revision)) base = state.cart;
      else if (edits.previous && revision >= edits.previous.since) base = edits.previous.cart;
    }
    edits.pending = { id: randomBytes(8).toString('hex'), base, items: cart };
    invalidateCheckout(state);
    throw cartConflict(state, edits);
  }
  edits.previous = { since: edits.currentSince ?? (state.cart.length ? revision : 0), cart: state.cart };
  edits.currentSince = revision + 1;
  if (scope === 'tool') delete edits.pending;
  state.cart = cart;
  state.view = { kind: 'cart' };
  invalidateCheckout(state);
  return { cart: state.cart, revision: state.revision };
}

async function applyTool(state: RestaurantState, tool: string, args: Args, edits: CartEdits, scope: Scope) {
  const opensCheckout = tool === 'showMenuView' && (args.kind === 'quote' || args.kind === 'payment');
  if (edits.pending && !state.orders.length && (tool === 'quoteOrder' || opensCheckout)) {
    throw scope === 'tool' ? cartConflict(state, edits) : checkoutPaused();
  }
  switch (tool) {
    case 'getMenu':
      return {
        ...restaurantCatalog(state.restaurantId), pricesIn: 'USD cents',
        cart: state.cart, revision: state.revision, order: state.orders.at(-1), quote: edits.pending ? undefined : state.quote,
        payment: state.payments.find(p => p.quoteId === state.quote?.id), view: state.view,
        ...(scope === 'tool' && edits.pending ? { pendingChange: cartRecovery(state, edits) } : {}),
      };
    case 'showMenuView': {
      if (readRevision(args.revision) !== state.revision) throw new RestaurantProblem('view_changed','Read getMenu before changing the current view.');
      const kind = args.kind;
      if (!['categories','items','item_detail','cart','quote','payment','order'].includes(String(kind))) throw new RestaurantProblem('invalid_view','Choose a supported menu view.');
      const profile = restaurantProfile(state.restaurantId);
      const categoryId = typeof args.categoryId === 'string' ? args.categoryId : undefined;
      const itemId = typeof args.itemId === 'string' ? args.itemId : undefined;
      if (categoryId && !profile.menu.some(i => i.category === categoryId)) throw new RestaurantProblem('invalid_view','Unknown category.');
      if (itemId && !profile.menu.some(i => i.id === itemId && (!categoryId || i.category === categoryId))) throw new RestaurantProblem('invalid_view','Unknown item.');
      if (kind === 'item_detail' && !itemId) throw new RestaurantProblem('invalid_view','Select an item first.');
      if ((kind === 'quote' || kind === 'payment') && (!state.quote || state.quote.expiresAt <= Date.now())) throw new RestaurantProblem('stale_quote','Prepare a current quote first.');
      if (kind === 'order' && !state.orders.length) throw new RestaurantProblem('invalid_view','No confirmed order.');
      state.view = {kind:kind as RestaurantState['view']['kind'],categoryId,itemId};
      state.revision += 1;
      return {view:state.view,revision:state.revision};
    }
    case 'getStoreRoute':
      return { route: await findRoute(args.location, args.mode === 'walk' ? 'walk' : 'drive') };
    case 'updateCart':
    case 'resolveCartChange':
      return updateCart(state, edits, tool, args, scope);
    case 'quoteOrder':
      return quoteOrder(state, args);
    case 'placeOrder': {
      const quoteId = text(args.quoteId, 'quote ID');
      const repeat = state.orders.find(order => order.quote.id === quoteId);
      if (repeat) return { order: repeat };
      if (!state.quote || state.quote.id !== quoteId || state.quote.expiresAt <= Date.now()) {
        throw new RestaurantProblem('stale_quote', 'Request and read back a new quote before confirming.');
      }
      if (state.quote.specialsVersion !== dailySpecials(state.restaurantId).specialsVersion) throw new RestaurantProblem('stale_quote','Today’s specials changed. Review a new quote.');
      const payment = state.payments.find(p => p.quoteId === quoteId && p.status === 'approved');
      if (!payment || payment.amountCents !== state.quote.totalCents) throw new RestaurantProblem('payment_required','Complete the simulated payment in the browser first.');
      const order = { number: 'DEMO-' + randomBytes(5).toString('hex').toUpperCase(), quote: state.quote, confirmedAt: Date.now() };
      state.orders.push(order);
      payment.orderNumber = order.number;
      state.view = {kind:'order'};
      state.cart = [];
      state.quote = undefined;
      state.revision += 1;
      return { order };
    }
    case 'findTables':
      if (state.restaurantId !== 'north-pier') throw new RestaurantProblem('unavailable','This counter serves takeout only.');
      return findTables(state, args);
    case 'reserveTable':
      return reserveTable(state, args);
    default:
      throw new RestaurantProblem('unknown_tool', 'This restaurant tool is unavailable.');
  }
}

export async function runRestaurantTool(token: string, tool: string, args: Args, scope: Scope = 'tool') {
  const result = await updateRestaurantSession(token, async (state, edits) => {
    try {
      return await applyTool(state, tool, args, edits, scope);
    } catch (error) {
      // A rejected search can invalidate an old proposal or supply a replacement.
      if (error instanceof RestaurantProblem) return error;
      throw error;
    }
  }, scope);
  if (result === null) throw new RestaurantProblem('unauthorized', 'The voice tool session has expired.');
  await notifyRestaurantChange(token, scope);
  if (result instanceof RestaurantProblem) throw result;
  return result;
}

export async function approveDemoPayment(token: string, args: Args) {
  const result = await updateRestaurantSession(token, (state, edits) => {
    const quoteId = text(args.quoteId, 'quote ID');
    const key = text(args.idempotencyKey, 'idempotency key');
    const sameKey = state.payments.find(p => p.idempotencyKey === key);
    if (sameKey && sameKey.quoteId !== quoteId) return new RestaurantProblem('idempotency_conflict','Use a new payment key for a different quote.');
    const existing = state.payments.find(p => p.quoteId === quoteId);
    if (existing) return {payment:existing, order: state.orders.find(order => order.number === existing.orderNumber)!};
    if (edits.pending) return checkoutPaused();
    const quote = state.quote;
    if (!quote || quote.id !== quoteId || quote.expiresAt <= Date.now() || quote.revision !== args.revision || quote.specialsVersion !== dailySpecials(state.restaurantId).specialsVersion) return new RestaurantProblem('stale_quote','Review a current quote before payment.');
    const payment: import('./types').RestaurantPayment = {id:randomBytes(12).toString('hex'),quoteId,idempotencyKey:key,amountCents:quote.totalCents,currency:'USD',status:'approved' as const};
    // The simulated provider and order store share this atomic session update.
    // A successful payment can never be committed without its order.
    const order = { number: 'DEMO-' + randomBytes(5).toString('hex').toUpperCase(), quote, confirmedAt: Date.now() };
    payment.orderNumber = order.number;
    state.payments.push(payment);
    state.orders.push(order);
    state.cart = [];
    state.quote = undefined;
    state.view = { kind: 'order' };
    state.revision += 1;
    return {payment, order};
  }, 'read');
  if (!result) throw new RestaurantProblem('unauthorized','This session has expired.');
  if (result instanceof RestaurantProblem) throw result;
  await notifyRestaurantChange(token,'read');
  return result;
}
