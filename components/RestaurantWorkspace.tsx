'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { RTMClient } from 'agora-rtm';
import type { CartLine, RestaurantState } from '@/lib/restaurant/types';
import { DEFAULT_AGENT_UID } from '@/lib/agora';

import type { MenuItem, restaurantCatalog } from '@/lib/restaurant/catalog';
export type RestaurantCatalog = ReturnType<typeof restaurantCatalog>;
type WorkspaceState = RestaurantState & {
  sessionId: string; restaurantId: string; view?: { kind: string; categoryId?: string; itemId?: string };
};
const money = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

export function RestaurantMenuPreview({ restaurantId }: { restaurantId: string }) {
  const [catalog, setCatalog] = useState<RestaurantCatalog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setCatalog(null);
    setError('');
    fetch('/api/restaurant/catalog?restaurantId=' + encodeURIComponent(restaurantId), { signal: controller.signal })
      .then(async response => { if (!response.ok) throw new Error(); return response.json() as Promise<RestaurantCatalog>; })
      .then(setCatalog).catch(() => { if (!controller.signal.aborted) setError('Menu unavailable. Try selecting this restaurant again.'); });
    return () => controller.abort();
  }, [restaurantId]);
  return <div className="takeout-preview" aria-live="polite">
    {error ? <p role="alert">{error}</p> : catalog ? <>
      <p className="takeout-eyebrow">{catalog.weekday} · {catalog.localDate} · Boston time</p>
      <h3>Today’s specials</h3>
      <div className="takeout-specials">{catalog.specials.map(special => <div key={special.id}><span>{special.name}</span><strong>{money(special.priceCents)}</strong></div>)}</div>
      <p className="takeout-muted">{catalog.menu.length} menu items · {catalog.hours}</p>
    </> : <p className="takeout-muted">Loading today’s menu…</p>}
  </div>;
}

export function RestaurantWorkspace({ token, restaurantId, rtmClient, onOrderComplete, onSwitchRestaurant, prepareApplicationContext }: {
  prepareApplicationContext: (message: string) => string;
  token?: string | null; restaurantId: string; rtmClient: RTMClient; onOrderComplete: (number: string) => void; onSwitchRestaurant: () => void;
}) {
  const [catalog, setCatalog] = useState<RestaurantCatalog | null>(null);
  const [state, setState] = useState<WorkspaceState | null>(null);
  const [error, setError] = useState('');
  const [contextError, setContextError] = useState('');
  const [pending, setPending] = useState(false);
  const [suggestedView, setSuggestedView] = useState<{ kind: string; categoryId?: string; itemId?: string } | null>(null);
  const detailDirty = useRef(false);
  const [view, setView] = useState<{ kind: string; categoryId?: string; itemId?: string }>({ kind: 'categories' });
  const [fulfillment, setFulfillment] = useState<'pickup' | 'delivery'>('pickup');
  const [location, setLocation] = useState('Copley Square');
  const [connected, setConnected] = useState(true);
  const current = useRef<WorkspaceState | null>(null);
  const activeToken = useRef(token);
  useEffect(() => { activeToken.current = token; return () => { activeToken.current = null; }; }, [token]);
  const onComplete = useRef(onOrderComplete);
  useEffect(() => { onComplete.current = onOrderComplete; }, [onOrderComplete]);
  const notifiedOrder = useRef('');
  const retryMessage = useRef('');
  const paymentKey = useRef<{ quote: string; key: string } | null>(null);
  const acceptState = useCallback((next: WorkspaceState) => {
    if (next.restaurantId !== restaurantId || (current.current && current.current.sessionId !== next.sessionId)) return;
    if (current.current && next.revision < current.current.revision) return;
    const previousView = current.current?.view;
    current.current = next;
    setState(next);
    if (next.view && JSON.stringify(next.view) !== JSON.stringify(previousView)) {
      if (detailDirty.current && next.view.kind !== 'order') setSuggestedView(next.view);
      else setView(next.view);
    }
    const order = next.orders.at(-1);
    if (order && order.number !== notifiedOrder.current) {
      notifiedOrder.current = order.number;
      onComplete.current(order.number);
    }
  }, [restaurantId]);
  const refresh = useCallback(async () => {
    if (!token) return;
    const [response, menuResponse] = await Promise.all([
      fetch('/api/restaurant/state', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' }),
      fetch('/api/restaurant/catalog?restaurantId=' + encodeURIComponent(restaurantId), { cache: 'no-store' }),
    ]);
    const next = await response.json();
    if (activeToken.current !== token) return;
    if (!response.ok) throw new Error(response.status === 401 ? 'This ordering session has expired. Start again.' : 'Unable to refresh your order.');
    acceptState(next);
    if (menuResponse.ok) {
      const nextCatalog = await menuResponse.json() as RestaurantCatalog;
      if (activeToken.current === token) setCatalog(previous => previous && previous.localDate > nextCatalog.localDate ? previous : nextCatalog);
    }
  }, [token, acceptState, restaurantId]);
  useEffect(() => {
    let disposed = false;
    const recover = () => { void refresh().catch(error => { if (!disposed) setError(error.message); }); };
    const message = (event: { message: string | Uint8Array }) => {
      try {
        const data = JSON.parse(typeof event.message === 'string' ? event.message : new TextDecoder().decode(event.message));
        if (data.type !== 'restaurant.state_changed' && data.object !== 'restaurant.state_changed') return;
        if (current.current && data.sessionId !== current.current.sessionId) return;
        if (current.current && data.revision <= current.current.revision) return;
        recover();
      } catch { /* Other Agora messages are handled by the toolkit. */ }
    };
    const status = (event: { currentState: string }) => {
      const value = event.currentState;
      if (value === 'CONNECTED') { setConnected(true); recover(); }
      else if (value !== 'CONNECTED') setConnected(false);
    };
    rtmClient.addEventListener('message', message);
    rtmClient.addEventListener('linkState', status);
    recover(); // Subscribe first, then close the initial-state gap. No polling timer.
    return () => {
      disposed = true;
      rtmClient.removeEventListener('message', message);
      rtmClient.removeEventListener('linkState', status);
    };
  }, [rtmClient, refresh]);
  const sendContext = async (message: string) => {
    if (!message || activeToken.current !== token) return;
    try {
      const { AgoraVoiceAI, ChatMessageType, ChatMessagePriority } = await import('agora-agent-client-toolkit');
      await AgoraVoiceAI.getInstance().sendText(String(DEFAULT_AGENT_UID), {
        messageType: ChatMessageType.TEXT, priority: ChatMessagePriority.APPEND,
        responseInterruptable: true, text: prepareApplicationContext(message),
      });
      retryMessage.current = '';
      setContextError('');
    } catch {
      retryMessage.current = message;
      setContextError('Your change is saved, but the assistant did not receive it. Retry the update or mention it aloud.');
    }
  };
  const request = async (path: string, body: unknown) => {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    const result = await response.json();
    if (!response.ok || result.ok === false) throw new Error(result.message ?? 'That request could not be completed. Please retry.');
    if (activeToken.current !== token) throw new Error('The call has ended.');
    if (result.state) acceptState(result.state);
    else await refresh();
    return result;
  };
  const command = async (tool: string, args: Record<string, unknown>) => {
    if (pending || !token) return false;
    setPending(true); setError('');
    try {
      const result = await request('/api/restaurant/commands', { tool, args });
      if (result.agentMessage) await sendContext(result.agentMessage);
      return true;
    } catch (error) { setError(error instanceof Error ? error.message : 'Please try again.'); await refresh().catch(() => {}); return false; }
    finally { setPending(false); }
  };
  const navigate = (next: typeof view) => {
    detailDirty.current = false;
    setSuggestedView(null);
    setView(next);
    if (token && state) void command('showMenuView', { ...next, revision: state.revision });
  };
  const pay = async () => {
    if (!state?.quote || pending) return;
    const quote = state.quote;
    if (paymentKey.current?.quote !== quote.id) paymentKey.current = { quote: quote.id, key: crypto.randomUUID() };
    setPending(true); setError('');
    try {
      const result = await request('/api/demo-payments', { quoteId: quote.id, revision: quote.revision, idempotencyKey: paymentKey.current.key });
      if (result.agentMessage) await sendContext(result.agentMessage);
    } catch (error) { setError(error instanceof Error ? error.message : 'Unable to confirm. Retry the same payment.'); await refresh().catch(() => {}); }
    finally { setPending(false); }
  };
  const order = state?.orders.at(-1);
  if (!token) return <div className="takeout-panel"><h3>Ordering is unavailable</h3><p>The tool server is not configured for this session. End the call and check the recipe setup.</p></div>;
  if (order) return <div className="takeout-complete" role="status"><span className="takeout-eyebrow">Demo complete</span><h2>Order #{order.number}</h2><p>Simulated payment approved. No charge or real food order.</p></div>;
  if (!catalog || !state) return <div className="takeout-panel"><p>{error || 'Loading your restaurant…'}</p><button type="button" onClick={() => void refresh().catch(error => setError(error.message))}>Retry</button></div>;
  const items = catalog.menu;
  const categories = [...new Set(items.map(item => item.category))];
  const selected = items.find(item => item.id === view.itemId);
  return <div className="takeout-workspace" aria-busy={pending}>
    <div className="takeout-toolbar"><div><span className="takeout-eyebrow">{catalog.business}</span><span className="takeout-muted">{catalog.weekday} specials · Pickup first</span></div><div className="takeout-toolbar-actions"><button type="button" disabled={pending} onClick={() => { if (window.confirm('End this call and discard your unconfirmed bag to choose another restaurant?')) onSwitchRestaurant(); }}>Switch restaurant</button><button type="button" disabled={pending} onClick={() => navigate({ kind: 'cart' })}>Bag · {state.cart.reduce((count, item) => count + item.quantity, 0)}</button></div></div>
    {!connected && <p role="status" className="takeout-alert">Updates disconnected. Reconnecting… <button type="button" onClick={() => void refresh().catch(error => setError(error.message))}>Refresh now</button></p>}
    {suggestedView && <p className="takeout-alert" role="status">The assistant has another view ready. Your choices are kept here. <button type="button" onClick={() => { detailDirty.current = false; setView(suggestedView); setSuggestedView(null); }}>Open assistant view</button></p>}
    {error && <p role="alert" className="takeout-alert">{error}</p>}
    {contextError && <p role="status" className="takeout-alert">{contextError} <button type="button" onClick={() => void sendContext(retryMessage.current)}>Retry assistant update</button></p>}
    <div className="takeout-content">
      {view.kind !== 'categories' && <button type="button" className="takeout-back" disabled={pending} onClick={() => navigate({ kind: 'categories' })}>← Menu</button>}
      {view.kind === 'categories' && <>
        <h3>What sounds good?</h3><p className="takeout-muted">Speak naturally, or explore the menu.</p>
        <div className="takeout-specials"><h4>Today’s specials</h4>{catalog.specials.map(special => <button type="button" key={special.id} disabled={pending} onClick={() => navigate({ kind: 'item_detail', itemId: special.itemId })}><span>{special.name}</span><strong>{money(special.priceCents)}</strong></button>)}</div>
        <div className="takeout-category-grid">{categories.map(category => <button type="button" key={category} disabled={pending} onClick={() => navigate({ kind: 'items', categoryId: category })}><span>{category}</span><small>{items.filter(item => item.category === category).length} choices →</small></button>)}</div>
      </>}
      {view.kind === 'items' && <><h3>{view.categoryId ?? 'Menu'}</h3><div className="takeout-item-grid">{items.filter(item => !view.categoryId || item.category === view.categoryId).map(item => <button type="button" key={item.id} disabled={pending || item.soldOut} onClick={() => navigate({ kind: 'item_detail', itemId: item.id })}><span className="takeout-food-mark" aria-hidden="true">{item.category === 'Drinks' ? '🥤' : item.category === 'Sides' ? '🍟' : restaurantId === 'north-pier' ? '🍕' : restaurantId === 'stack-burger' ? '🍔' : '🥣'}</span><strong>{item.name}</strong><span>{item.description}</span><small>{item.soldOut ? 'Sold out today' : 'From ' + money(Math.min(...Object.values(item.prices)))}</small></button>)}</div></>}
      {view.kind === 'item_detail' && selected && <ItemDetail key={selected.id} item={selected} extraToppings={selected.toppings.length ? [...new Set(items.flatMap(item => item.toppings))] : []} special={catalog.specials.find(special => special.itemId === selected.id)} pending={pending} onDirty={() => { detailDirty.current = true; }} onAdd={line => { detailDirty.current = false; return command('updateCart', { revision: state.revision, items: [...state.cart, line] }); }} />}
      {(view.kind === 'cart' || view.kind === 'quote' || view.kind === 'payment') && <>
        <h3>{view.kind === 'payment' ? 'Demo checkout' : view.kind === 'quote' ? 'Review your order' : 'Your bag'}</h3>
        {!state.cart.length ? <p>Your bag is empty. Choose something from the menu.</p> : <ul className="takeout-cart-lines">{state.cart.map((line, index) => <li key={index}><div><strong>{line.quantity} × {line.name}</strong><small>{line.size} {line.removeToppings.length ? '· without ' + line.removeToppings.join(', ') : ''}</small><small>{Object.values((line as CartLine & { modifiers?: Record<string, string[]> }).modifiers ?? {}).flat().join(' · ')}</small></div><span>{money(line.unitCents * line.quantity)}</span>{view.kind === 'cart' && <button type="button" disabled={pending} aria-label={'Remove ' + line.name} onClick={() => void command('updateCart', { revision: state.revision, items: state.cart.filter((_, i) => i !== index) })}>Remove</button>}</li>)}</ul>}
        {view.kind === 'cart' && state.cart.length > 0 && <><fieldset className="takeout-options"><legend>How would you like it?</legend>{(['pickup', 'delivery'] as const).map(option => <label key={option}><input type="radio" checked={fulfillment === option} onChange={() => setFulfillment(option)} name="fulfillment" />{option === 'pickup' ? 'Pickup' : 'Sample delivery'}</label>)}</fieldset>{fulfillment === 'delivery' && <label>Demo destination<select value={location} onChange={event => setLocation(event.target.value)}>{['Copley Square', 'Boston Common', 'Fenway Park', 'Logan Airport'].map(value => <option key={value}>{value}</option>)}</select></label>}<button type="button" className="takeout-primary" disabled={pending} onClick={() => void command('quoteOrder', { fulfillment, ...(fulfillment === 'delivery' ? { location } : {}) })}>Review total</button></>}
        {(view.kind === 'quote' || view.kind === 'payment') && (state.quote ? <>
          <dl className="takeout-total"><div><dt>Subtotal</dt><dd>{money(state.quote.subtotalCents)}</dd></div><div><dt>Tax</dt><dd>{money(state.quote.taxCents)}</dd></div>{state.quote.deliveryFeeCents > 0 && <div><dt>Sample delivery</dt><dd>{money(state.quote.deliveryFeeCents)}</dd></div>}<div><dt>Total</dt><dd>{money(state.quote.totalCents)}</dd></div></dl>
          <p className="takeout-muted">{state.quote.fulfillment} · Quote valid until {new Date(state.quote.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
          {view.kind === 'quote' ? <button type="button" className="takeout-primary" disabled={pending} onClick={() => navigate({ kind: 'payment' })}>Continue to demo payment</button> : <><p>Demo payment — no charge. No card details needed.</p><button type="button" className="takeout-primary" disabled={pending} onClick={() => void pay()}>{pending ? 'Confirming…' : 'Pay ' + money(state.quote.totalCents) + ' (simulated)'}</button></>}
        </> : <p role="status">This quote has expired or changed. Return to your bag for a new total.</p>)}
      </>}
    </div>
  </div>;
}

function ItemDetail({ item, extraToppings, special, pending, onDirty, onAdd }: { item: MenuItem; extraToppings: string[]; special?: RestaurantCatalog['specials'][number]; pending: boolean; onDirty: () => void; onAdd: (line: Record<string, unknown>) => Promise<boolean> }) {
  const [size, setSize] = useState(Object.keys(item.prices)[0]);
  const [quantity, setQuantity] = useState(1);
  const [remove, setRemove] = useState<string[]>([]);
  const [extras, setExtras] = useState<string[]>([]);
  const [modifiers, setModifiers] = useState<Record<string, string[]>>({});
  const [added, setAdded] = useState(false);
  const groups = (item.modifierGroups ?? []).filter(group => !['side', 'drink'].includes(group.id) || modifiers.meal?.includes('make-meal')).map(group => ['side', 'drink'].includes(group.id) ? { ...group, min: 1 } : group);
  const complete = groups.every(group => (modifiers[group.id]?.length ?? 0) >= group.min && (modifiers[group.id]?.length ?? 0) <= group.max);
  const toggle = (list: string[], value: string) => list.includes(value) ? list.filter(entry => entry !== value) : [...list, value];
  return <form className="takeout-detail" onChange={onDirty} onSubmit={async event => { event.preventDefault(); const success = await onAdd({ itemId: item.id, size, quantity, removeToppings: remove, extraToppings: extras, modifiers: Object.fromEntries(Object.entries(modifiers).filter(([key]) => !['side', 'drink'].includes(key) || modifiers.meal?.includes('make-meal'))) }); setAdded(success); }}>
    <h3>{item.name}</h3>{special && <p className="takeout-special-note">Today: {money(special.priceCents)} for {special.size}, before extras</p>}<p className="takeout-muted">{item.description}</p>
    <fieldset className="takeout-options"><legend>Size</legend>{Object.entries(item.prices).map(([name, price]) => <label key={name}><input type="radio" name="size" checked={size === name} onChange={() => { setSize(name); setAdded(false); }} />{name} · {money(special?.size === name ? special.priceCents : price)}</label>)}</fieldset>
    {groups.map(group => <fieldset key={group.id} className="takeout-options"><legend>{group.name} {group.min > 0 ? `(choose ${group.min}${group.max !== group.min ? ' to ' + group.max : ''})` : '(optional)'}</legend>{group.options.map(option => <label key={option.id}><input type={group.max === 1 && group.min > 0 ? 'radio' : 'checkbox'} name={group.id} disabled={pending || option.available === false} checked={modifiers[group.id]?.includes(option.id) ?? false} onChange={() => { setModifiers(previous => ({ ...previous, [group.id]: group.max === 1 ? (previous[group.id]?.includes(option.id) && group.min === 0 ? [] : [option.id]) : toggle(previous[group.id] ?? [], option.id) })); setAdded(false); }} />{option.name}{option.priceCents ? ' +' + money(option.priceCents) : ''}{option.available === false ? ' · Sold out' : ''}</label>)}</fieldset>)}
    {item.toppings.length > 0 && <fieldset className="takeout-options"><legend>Remove an ingredient</legend>{item.toppings.map(topping => <label key={topping}><input type="checkbox" checked={remove.includes(topping)} onChange={() => setRemove(toggle(remove, topping))} />No {topping}</label>)}</fieldset>}
    {(extraToppings.length ?? 0) > 0 && <fieldset className="takeout-options"><legend>Extra toppings · $2 each</legend>{extraToppings.map(topping => <label key={topping}><input type="checkbox" checked={extras.includes(topping)} onChange={() => setExtras(toggle(extras, topping))} />{topping}</label>)}</fieldset>}
    <label className="takeout-quantity">Quantity<input type="number" min="1" max="20" value={quantity} onChange={event => setQuantity(Number(event.target.value))} /></label>
    <p className="takeout-muted">Prices and today’s specials are confirmed by the server in your bag.</p>
    <button className="takeout-primary" type="submit" disabled={pending || !complete || item.soldOut || !Number.isInteger(quantity) || quantity < 1 || quantity > 20}>{pending ? 'Adding…' : added ? 'Add another' : 'Add to bag'}</button>
  </form>;
}
