# Agora Takeout ordering recipe

Copy `env.local.example` to `.env.local`. Use Node.js 24 and pnpm 9.15.9. Run `pnpm run verify`; record actual voice/RTM results separately from mocked checks. Preserve the shared token, invite, stop, RTC and RTM lifecycle and UIkit attribution.

Three fictional restaurants are defined in `lib/restaurant/catalog.ts`. The same server clock/timezone specials resolver feeds UI, prompt and quote pricing. `lib/agent-config.ts` defines concise profile-aware instructions. Do not put business writes in transcript handlers.

Use `RESTAURANT_TOOL_ORIGIN` for public HTTPS tool callbacks, `REDIS_URL` for shared hosted state, and `AGORA_CUSTOMER_ID`/`AGORA_CUSTOMER_SECRET` for server RTM publishing. Each profile has an explicit supported voice ID in env.local.example. Browser controls use read-scoped authorization and shared business handlers; tool bearer never reaches the browser. No periodic state polling.

Payment is an always-approved local server stub for valid quotes; approval and order creation commit atomically. No cards, real payment provider, kitchen simulation or post-order management. End at the server order number. Keep atomic idempotency, quote freshness and authorization checks. Update RECIPE, ARCHITECTURE and localized READMEs when behavior changes.

Session schema v2 deliberately rejects old sessions with a restart flow. Keep application-context provenance out of customer captions; do not filter arbitrary spoken phrases. Doctor and invite share lib/restaurant/config.mjs. Run verify:takeout-review for checkout interleavings, standalone Host/Origin behavior, schema rejection and caption/doctor regressions.
