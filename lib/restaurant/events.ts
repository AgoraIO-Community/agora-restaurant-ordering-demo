import { sessionForToken, type Scope } from './store';

export function restaurantRtmEnabled() {
  return Boolean(process.env.AGORA_CUSTOMER_ID && process.env.AGORA_CUSTOMER_SECRET && process.env.NEXT_PUBLIC_AGORA_APP_ID);
}
// Same REST publishing contract as the merged Clinic recipe. State stays committed on delivery failure.
export async function notifyRestaurantChange(token: string, scope: Scope = 'tool') {
  const session = await sessionForToken(token,scope);
  if (!session?.data.channel || !restaurantRtmEnabled()) return false;
  const {channel,sessionId,revision,restaurantId} = session.data;
  try {
    const auth = Buffer.from(process.env.AGORA_CUSTOMER_ID + ':' + process.env.AGORA_CUSTOMER_SECRET).toString('base64');
    const response = await fetch('https://api.agora.io/dev/v2/project/' + encodeURIComponent(process.env.NEXT_PUBLIC_AGORA_APP_ID!) + '/rtm/users/restaurant-server/channel_messages', {
      method:'POST',redirect:'error',headers:{Authorization:'Basic '+auth,'Content-Type':'application/json'},
      body:JSON.stringify({channel_name:channel,payload:JSON.stringify({type:'restaurant.state_changed',eventId:`${sessionId}:${revision}`,sessionId,revision,restaurantId})}),signal:AbortSignal.timeout(2000),
    });
    const body = await response.json().catch(()=>null);
    if (!response.ok || body?.result !== 'success') console.warn('Restaurant RTM delivery failed; snapshot recovery available.');
    return response.ok && body?.result === 'success';
  } catch { console.warn('Restaurant RTM delivery unavailable; snapshot recovery available.'); return false; }
}
