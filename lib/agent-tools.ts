import type { LlmTool } from 'agora-agents';

const string = { type: 'string' };
const integer = { type: 'integer' };
const stringList = { type: 'array', items: string };
const item = {
  type: 'object',
  properties: { itemId: string, size: string, quantity: { ...integer, minimum: 1, maximum: 20 }, removeToppings: stringList, extraToppings: stringList, modifiers: {type:'object',additionalProperties:{anyOf:[stringList,string]}} },
  required: ['itemId', 'size', 'quantity'],
};
type ToolDefinition = [name: string, description: string, properties: Record<string, unknown>, required?: string[]];

const definitions: ToolDefinition[] = [
  ['getMenu', 'Get item IDs, sizes, toppings, prices, inventory, hours and the current cart revision.', {}],
  ['showMenuView', 'Show categories, items, item details, cart, quote, or browser payment. Viewing never adds an item or confirms payment.', {revision:integer,kind:{type:'string',enum:['categories','items','item_detail','cart','quote','payment','order']},categoryId:string,itemId:string}, ['kind','revision']],
  ['updateCart', 'Replace the entire cart with its latest intended lines. Use the latest revision from getMenu or updateCart. When adding or changing one line while keeping the other lines, set preserveUnrelated to true. For an explicit removal or full replacement, leave preserveUnrelated false and send the complete desired cart. For menu modifier groups, use option IDs in arrays, for example modifiers: {protein: [chicken], rice: [white-rice], beans: [black-beans]}. A single option string is also accepted and normalized.', {
    revision: { ...integer, minimum: 0, description: 'Copy the latest revision exactly, including 0.' },
    items: { type: 'array', items: item, description: 'One line per distinct size and customization. Use quantity for multiples. Omit removed items.' },
    preserveUnrelated: { type: 'boolean', description: 'Keep current lines with different item IDs when this is a targeted add or change.' },
  }, ['revision', 'items']],
  ['resolveCartChange', 'Resolve a saved voice edit after cart_changed. Copy id and revision from recovery or getMenu.pendingChange. Retry uses the original items. Discard only after the caller explicitly cancels or replaces that edit.', {
    id: string, revision: integer, action: { type: 'string', enum: ['retry', 'discard'] },
  }, ['id', 'revision', 'action']],
  ['getStoreRoute', 'Get a simulated route to the Boston store from a demo location.', {
    location: string, mode: { type: 'string', enum: ['walk', 'drive'] },
  }, ['location', 'mode']],
  ['quoteOrder', 'Get the total only after the requested cart is saved and the caller chooses dine-in, pickup, or delivery. For delivery, provide a demo location. For dine-in, pass a confirmed reservation number from this call or set alreadySeated when the caller says they already have a table.', {
    fulfillment: { type: 'string', enum: ['pickup', 'delivery', 'dine-in'] }, location: string,
    reservationNumber: string, alreadySeated: { type: 'boolean' },
  }, ['fulfillment']],
  ['placeOrder', 'Retrieve the already confirmed order for a quote after browser simulated checkout. The browser payment request creates the order atomically. Never submit a new payment by voice. If payment_required, show payment view and wait.', {
    quoteId: string,
  }, ['quoteId']],
  ['findTables', 'Find available tables or nearby alternatives. If the caller is flexible about the date, omit it to search upcoming dates. Use returned options when the exact time has no proposal.', {
    date: { type: 'string', description: 'Boston date as YYYY-MM-DD. Omit for flexible dates.' },
    time: { type: 'string', description: 'Boston time as HH:mm, or now for immediate seating. Omit for all times.' },
    partySize: integer,
  }, ['partySize']],
  ['reserveTable', 'Book a table after explicit confirmation in a later turn. Selecting or changing to an alternative first requires findTables for that exact time.', {
    proposalId: { type: 'string', description: 'ID of the exact proposal read back to the caller' },
    startsAt: { type: 'string', description: 'Boston YYYY-MM-DDTHH:mm from the proposal the caller confirmed' },
    partySize: integer,
  }, ['proposalId', 'startsAt', 'partySize']],
];

export function getScenarioTools(origin?: string, token?: string): LlmTool[] {
  if (!origin || !token) return [];
  const url = new URL('/api/restaurant/tools', origin);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('RESTAURANT_TOOL_ORIGIN must be a public HTTPS origin.');
  }
  return definitions.map(([name, description, properties, required]) => ({
    type: 'function',
    function: {
      name, description,
      parameters: {
        type: 'object',
        properties: { input: { type: 'object', properties, ...(required ? { required } : {}) } },
        required: ['input'],
      },
    },
    server: {
      method: 'POST',
      url: url.href,
      headers: { Authorization: 'Bearer ' + token },
      body: { tool: name, args: '{{args.input}}' },
      timeout_ms: 5000,
    },
  }));
}
