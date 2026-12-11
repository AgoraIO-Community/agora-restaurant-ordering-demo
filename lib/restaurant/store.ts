import { createHash, randomBytes } from 'node:crypto';
import Redis from 'ioredis';
import type { RestaurantState } from './types';

export type Scope = 'read' | 'tool';

const SESSION_VERSION = 2;

interface RestaurantSession {
  version: typeof SESSION_VERSION;
  data: RestaurantState;
  readHash: string;
  toolHash?: string;
  toolExpiresAt: number;
  readExpiresAt: number;
}

const toolLifetime = 12 * 60_000;
const readLifetime = 60 * 60_000;
const runtime = globalThis as typeof globalThis & {
  restaurantRedis?: Redis;
  restaurantLocalSessions?: Map<string, { value: string; expiresAt: number }>;
};
const local = runtime.restaurantLocalSessions ??= new Map();

function redis() {
  if (process.env.REDIS_URL) {
    return runtime.restaurantRedis ??= new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 1, connectTimeout: 4000,
    });
  }
  if (process.env.VERCEL_ENV) throw new Error('REDIS_URL is required for hosted restaurant sessions.');
  return undefined;
}

async function get(key: string) {
  const client = redis();
  if (client) return client.get(key);
  const entry = local.get(key);
  if (entry && entry.expiresAt > Date.now()) return entry.value;
  return null;
}

async function put(key: string, value: string, ttl: number) {
  const client = redis();
  if (client) {
    await client.set(key, value, 'PX', ttl);
    return;
  }
  for (const [id, entry] of local) if (entry.expiresAt <= Date.now()) local.delete(id);
  local.set(key, { value, expiresAt: Date.now() + ttl });
}

const compareAndSet = `
  if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
  redis.call('SET', KEYS[1], ARGV[2], 'KEEPTTL')
  return 1
`;

async function replace(key: string, previous: string, next: string) {
  const client = redis();
  if (client) return (await client.eval(compareAndSet, 1, key, previous, next)) === 1;
  const entry = local.get(key);
  if (!entry || entry.value !== previous || entry.expiresAt <= Date.now()) return false;
  entry.value = next;
  return true;
}

function sessionKey(token: string) {
  return 'restaurant:v2:session:' + token.slice(0, 32);
}

function digest(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

function permits(session: RestaurantSession, token: string, scope: Scope) {
  if (scope === 'tool') return session.toolExpiresAt > Date.now() && session.toolHash === digest(token);
  return session.readExpiresAt > Date.now() && session.readHash === digest(token);
}

export async function createRestaurantSession(restaurantId = 'north-pier', channel?: string) {
  const id = randomBytes(16).toString('hex');
  const toolToken = id + randomBytes(16).toString('hex');
  const readToken = id + randomBytes(16).toString('hex');
  const now = Date.now();
  const session: RestaurantSession = {
    version: SESSION_VERSION,
    readHash: digest(readToken), toolHash: digest(toolToken),
    toolExpiresAt: now + toolLifetime, readExpiresAt: now + readLifetime,
    data: { restaurantId, sessionId: id, channel, view: { kind: 'categories' }, payments: [], revision: 0, cart: [], tableOptions: [], orders: [], reservations: [] },
  };
  await put(sessionKey(toolToken), JSON.stringify(session), readLifetime);
  return { toolToken, readToken };
}

// Versioned keys isolate rolling deployments. Old sessions must restart; never
// upgrade authorization or partially initialize old business records on reads.
function decodeSession(stored: string): RestaurantSession | null {
  try {
    const session = JSON.parse(stored) as RestaurantSession;
    if (session.version !== SESSION_VERSION || !session.data ||
        !Array.isArray(session.data.payments) || !Array.isArray(session.data.orders) ||
        !Array.isArray(session.data.cart) || !session.data.view ||
        typeof session.data.restaurantId !== 'string' || typeof session.data.sessionId !== 'string') return null;
    return session;
  } catch { return null; }
}

export async function sessionForToken(token: string, scope: Scope) {
  const stored = await get(sessionKey(token));
  if (!stored) return null;
  const session = decodeSession(stored);
  if (!session) return null;
  return permits(session, token, scope) ? session : null;
}

// The callback only edits this document. Retry on a concurrent change so a stale
// write cannot replace a confirmed reservation, cart revision or revoked token.
async function changeSession<T>(key: string, change: (session: RestaurantSession) => Promise<T> | T) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const previous = await get(key);
    if (!previous) return null;
    const session = decodeSession(previous);
    if (!session) return null;
    const result = await change(session);
    const next = JSON.stringify(session);
    if (next === previous || await replace(key, previous, next)) return result;
  }
  throw new Error('Restaurant session is busy. Retry the request.');
}

export function updateRestaurantSession<T>(token: string, change: (state: RestaurantState) => Promise<T> | T, scope: Scope = 'tool') {
  return changeSession(sessionKey(token), session =>
    permits(session, token, scope) && (scope !== 'read' || (session.toolHash !== undefined && session.toolExpiresAt > Date.now())) ? change(session.data) : null);
}

export async function revokeRestaurantTools(toolToken: string) {
  await changeSession(sessionKey(toolToken), session => {
    if (session.toolHash === digest(toolToken)) delete session.toolHash;
  });
}

export async function bindRestaurantAgent(toolToken: string, agentId: string) {
  await put('restaurant:v2:agent:' + agentId, sessionKey(toolToken), toolLifetime);
}

export async function revokeRestaurantToolsForAgent(agentId: string) {
  const key = await get('restaurant:v2:agent:' + agentId);
  if (key) await changeSession(key, session => { delete session.toolHash; });
}

export function bearerToken(request: Request) {
  return request.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/i)?.[1] ?? '';
}
