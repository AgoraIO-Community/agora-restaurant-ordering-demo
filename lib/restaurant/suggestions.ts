import type { MenuItem } from './catalog';
import type { RestaurantState } from './types';

export interface SuggestionContext {
  menu: MenuItem[];
  state: Pick<RestaurantState, 'cart' | 'quote' | 'orders'> & { cartChangePending?: boolean };
  view: { kind: string; categoryId?: string; itemId?: string };
}

const review = ['Could you read back my order?', 'What’s my total so far?'];
const list = new Intl.ListFormat('en-US');

function orderExample(item: MenuItem) {
  const sizes = Object.keys(item.prices);
  const size = sizes.includes('large') ? 'large' : sizes[0];
  const name = item.name.toLowerCase().replace(/^build a /, '');
  const choices = item.modifierGroups.filter(group => group.min > 0)
    .flatMap(group => group.options.filter(option => option.available !== false)
      .slice(0, group.min).map(option => option.name));
  if (choices.length) return 'Can I get a ' + name + ' with ' + list.format(choices) + '?';
  if (size === 'regular') return 'Can I get the ' + name + '?';
  if (name === 'fries') return 'Can I get ' + size + ' fries?';
  return 'I’d like a ' + size + ' ' + name + ', please.';
}

function menuExamples(items: MenuItem[]) {
  return [...items.map(orderExample), 'What’s today’s special?', 'What would you recommend?'];
}

const modifiers = [
  { id: 'protein', match: /\b(protein|chicken|steak|vegetables)\b/ },
  { id: 'rice', match: /\brice\b/ },
  { id: 'beans', match: /\bbeans\b/ },
  { id: 'extras', match: /\b(extras?|guacamole|queso|salsa)\b/ },
  { id: 'cheese', match: /\b(cheese|cheddar|american)\b/ },
  { id: 'drink', match: /\b(drinks?|beverages?|soda|water)\b/ },
  { id: 'side', match: /\b(sides?|fries)\b/ },
];

function choiceExamples(question: string, items: MenuItem[]) {
  if (/\b(how many|quantity)\b/.test(question)) return ['Just one, please.', 'Two, please.'];
  const item = items.find(entry => question.includes(entry.name.toLowerCase())) ?? items[0];
  const sizes = item ? Object.keys(item.prices) : [];
  if (/\bsize\b/.test(question) || sizes.filter(size => question.includes(size)).length > 1) {
    return sizes.map(size => size[0].toUpperCase() + size.slice(1) + ', please.');
  }
  const groups = items.flatMap(item => item.modifierGroups);
  if (/\b(make .*meal|as a meal|meal or|combo)\b/.test(question) && groups.some(group => group.id === 'meal')) {
    const sides = groups.find(group => group.id === 'side');
    const drinks = groups.find(group => group.id === 'drink');
    const side = sides?.options.find(option => option.available !== false);
    const drink = drinks?.options.find(option => option.available !== false);
    if (side && drink) return ['Yes, with ' + side.name + ' and a ' + drink.name + ', please.', 'Just the burger, thanks.'];
  }
  const field = modifiers.find(({ match }) => match.test(question));
  const group = groups.find(entry => entry.id === field?.id);
  if (group) {
    const replies = group.options.filter(option => option.available !== false)
      .map(({ name }) => name[0].toUpperCase() + name.slice(1) + ', please.');
    if (!group.min && !['side', 'drink'].includes(group.id)) replies.push('No thanks, I’m good.');
    return replies;
  }
  if (field?.id === 'side' || field?.id === 'drink') {
    const choices = items.filter(item => item.category === (field.id === 'side' ? 'Sides' : 'Drinks'));
    return [...choices.map(orderExample), 'No thanks, that’s all.'];
  }
}

/** Read-only examples for the caller. The last question takes priority over earlier recap text. */
export function speechSuggestions(text: string, { menu, state, view }: SuggestionContext, now = Date.now()): string[] {
  if (view.kind === 'payment' || view.kind === 'order' || state.orders.length) return [];
  if (state.cartChangePending) return ['What changed in my bag?', 'Could you read back both options?'];

  const spoken = text.toLowerCase();
  const question = spoken.slice(0, spoken.lastIndexOf('?') + 1).split(/[.!?]+/).map(part => part.trim()).filter(Boolean).at(-1)
    ?? spoken.trim();
  if (!question || /\b(tap|click|press)\b.*\bpay/.test(question)) return [];

  const available = menu.filter(item => !item.soldOut);
  const selected = available.find(item => item.id === view.itemId);
  const items = selected ? [selected, ...available.filter(item => item !== selected)] : available;

  if (view.kind === 'quote') {
    if (!state.quote || state.quote.expiresAt <= now) return ['Could I get an updated total?', ...review];
    const line = state.cart[0];
    const item = available.find(entry => entry.id === line?.itemId);
    const size = item && Object.keys(item.prices).find(option => option !== line.size);
    const edit = size ? ['Actually, make the ' + line.name.toLowerCase() + ' ' + size + '.'] : [];
    return ['Yes, that looks right.', ...edit, ...review];
  }
  if (/\b(address|destination|location|deliver to)\b|where .*deliver/.test(question)) {
    return ['Copley Square, please.', 'Boston Common, please.'];
  }
  if (/\b(pick[ -]?up|delivery|takeout|delivered)\b/.test(question)) {
    return ['Pickup, please.', 'Could you deliver it to Copley Square?'];
  }
  if (state.cart.length && /\b(anything else|add|sides?|drinks?|extras?)\b/.test(question)) {
    return ['No thanks, that’s all. I’ll pick it up.', ...(choiceExamples(question, items) ?? review)];
  }

  const choices = choiceExamples(question, items);
  if (choices?.length) return choices;

  if (view.kind === 'item_detail' && selected) {
    return [orderExample(selected), 'What comes with it?', 'How much is it?'];
  }
  if (view.kind === 'items' && view.categoryId) {
    return menuExamples(available.filter(item => item.category === view.categoryId));
  }
  if (state.cart.length) {
    const extra = available.find(item => item.category === 'Sides' && !state.cart.some(line => line.itemId === item.id));
    return ['That’s all. Can I get the pickup total?', ...(extra ? [orderExample(extra)] : []), ...review];
  }

  const first = available.find(item => item.id === 'pepperoni');
  return menuExamples(first ? [first, ...available.filter(item => item !== first)] : available);
}
