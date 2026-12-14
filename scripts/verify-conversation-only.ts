// Regression: ordering cannot silently start as a conversation-only success when tools are missing.
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { POST } from '../app/api/invite-agent/route';
async function main() {
  process.env.NEXT_PUBLIC_AGORA_APP_ID='0123456789abcdef0123456789abcdef';
  process.env.NEXT_AGORA_APP_CERTIFICATE='fedcba9876543210fedcba9876543210';
  delete process.env.RESTAURANT_TOOL_ORIGIN;
  const response=await POST(new NextRequest('http://localhost/api/invite-agent',{method:'POST',body:JSON.stringify({requester_id:'user',channel_name:'test'})}));
  assert.equal(response.status,500);
  assert.match((await response.json()).error,/RESTAURANT_TOOL_ORIGIN/);
  console.log('Ordering startup fails clearly without its tool server; no conversation-only success.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
