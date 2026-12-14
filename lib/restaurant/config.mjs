/** Validate setup without logging values or contacting providers.
 * @param {Record<string, string | undefined>} env
 */
export function restaurantConfigErrors(env = process.env) {
  const required = ['NEXT_PUBLIC_AGORA_APP_ID', 'NEXT_AGORA_APP_CERTIFICATE',
    'RESTAURANT_TOOL_ORIGIN', 'AGORA_CUSTOMER_ID', 'AGORA_CUSTOMER_SECRET',
    'RESTAURANT_PIZZA_VOICE_ID', 'RESTAURANT_BURGER_VOICE_ID', 'RESTAURANT_MEXICAN_VOICE_ID'];
  const errors = required.filter(key => !env[key]?.trim()).map(key => 'Missing ' + key);
  const checkOrigin = (key, allowLocalHttp = false) => {
    if (!env[key]?.trim()) return;
    try {
      const value = new URL(env[key].trim());
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(value.hostname);
      if (value.username || value.password || value.search || value.hash || value.pathname !== '/' ||
          !(value.protocol === 'https:' || (allowLocalHttp && local && value.protocol === 'http:')) ||
          (!allowLocalHttp && (local || value.hostname === '0.0.0.0'))) throw new Error();
    } catch { errors.push(key + ' must be a public HTTPS origin' + (allowLocalHttp ? ' (HTTP localhost is allowed for local browser testing)' : '')); }
  };
  checkOrigin('RESTAURANT_TOOL_ORIGIN');
  checkOrigin('RESTAURANT_BROWSER_ORIGIN', true);
  checkOrigin('DEMO_STATEFUL_API_ORIGIN');
  if (env.DEMO_STATEFUL_API_ORIGIN && !env.RESTAURANT_BROWSER_ORIGIN) errors.push('Missing RESTAURANT_BROWSER_ORIGIN for separate frontend/backend hosting');
  if (env.VERCEL_ENV && !env.REDIS_URL?.trim()) errors.push('Missing REDIS_URL for Vercel shared state');
  if (env.REDIS_URL?.trim()) {
    try { if (!['redis:', 'rediss:'].includes(new URL(env.REDIS_URL).protocol)) throw new Error(); }
    catch { errors.push('REDIS_URL must use redis:// or rediss://'); }
  }
  return errors;
}

/** @param {Record<string, string | undefined>} env */
export function requireRestaurantConfig(env = process.env) {
  const errors = restaurantConfigErrors(env);
  if (errors.length) throw new Error(errors.join('; '));
}
