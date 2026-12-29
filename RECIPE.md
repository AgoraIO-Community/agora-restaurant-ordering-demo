# Takeout ordering with voice, tools and simulated payment

## 1. What you build

Three fictional restaurant experiences: pizza, burger counter and fast-casual Mexican. Each has a catalog, modifiers, configured voice and daily special. Agent tools and browser controls share server state. The demo ends at a confirmed order number.

Open the demo directly to suggest a use case from **Feedback** in the header. The embedded preview hides the header. If you end a call before completing an order, you can still rate the call in either view.

## 2. Prerequisites and configuration

Use Node.js 24 and pnpm 9.15.9. Copy `env.local.example` to `.env.local`; configure Agora App ID/certificate, RTM Customer ID/Secret. The example provides three public MiniMax voice IDs: Friendly Guy for North Pier Pizza, Upbeat Woman for Stack Burger and Calm Woman for Mesa Bowl. You can replace these with other supported voices. These selections are based on the [MiniMax catalog](https://platform.minimax.io/docs/faq/system-voice-id) and have not yet been tested in live demo calls. Set `RESTAURANT_TOOL_ORIGIN` to the public HTTPS app origin (ngrok locally). Use Redis for Vercel/multiple instances; one local process can use memory, lost on restart. No payment provider account is needed.

## 3. Run locally

Run `pnpm install --frozen-lockfile`, `pnpm dev`, then visit the local page. Select a restaurant before explicitly starting the microphone. Do not run all workspace demos simultaneously.

## 4. Walkthrough

After the greeting, read the **Try saying** example below the captions. Use the refresh button to see another suggestion. Only your spoken reply goes to the agent. Suggestions disappear as your speech is transcribed and during payment.

Ask for today's special, open an item and customize it by voice or click. Review the quote, confirm and click **Pay (simulated)**. Every valid payment atomically approves and creates its order. The server returns one order and RTM updates the final order number. No money, food order or kitchen action occurs.

## 5. Tool and UI flow

`getMenu`, `showMenuView`, `updateCart`, `quoteOrder` and `placeOrder` execute server logic and return structured results to the model. RTM notifies the browser after committed changes; initial/reconnect/explicit recovery fetches are allowed, no interval polling. Browser selections send server-generated context through the SDK, so the model can read current state.

`updateCart` replaces the complete cart by default. A targeted voice add or line change can set `preserveUnrelated: true` to retain current lines with different item IDs. The assistant reads the exact `formattedTotals` values from `quoteOrder` and does not recompute subtotal, tax or total from conversation text.

## 6. Customize adapters

`lib/restaurant/catalog.ts` owns profiles, prices, modifiers and seven-day specials. Its server-local date resolver supplies prompt context and pricing. `lib/restaurant/business.ts` validates selections, quotes, payment and order replay. `POST /api/demo-payments` is the replaceable payment adapter boundary; browser-provided prices or paid flags never authorize orders. The local stub records payment and order in the same transaction, so a voice re-quote cannot orphan a payment. This atomic local operation is specific to the simulation; a real external provider requires a verified payment reconciliation workflow. A real provider replacement must verify provider state server-side instead of preserving the stub's automatic approval.

## 7. Demo boundary

Delivery/table features remain secondary fictional examples. Real payment/POS, kitchen, notifications and post-order management are outside this recipe.

## 8. Verify

Run `pnpm run verify`. New `verify:takeout` covers all profiles, modifiers, daily prices, midnight quote expiry, payment ownership and concurrent duplicate prevention. Check actual voice, each configured voice, RTM delivery, mixed click/speech, responsive UI and final-session cleanup separately. Passing mocked tests is not proof of live Agora connectivity.

## Setup and rollout checks

Check concurrent calls with distinct `agent_uid` values. A browser action should reach only that call. On `cart_changed`, use `resolveCartChange` with the saved edit ID and latest revision. If the edits overlap, ask the caller before discarding the saved change. Submit identical items on one line with the requested quantity. A pending voice edit pauses checkout. After retry or discard, call `quoteOrder` again and confirm the new total before payment. For a targeted add or line change, preserve unrelated cart lines and read `formattedTotals` from the fresh quote.

Run doctor with the effective environment; shell settings override `.env.local`. It checks all three profile voices, HTTPS tool origin and RTM credentials before startup. Set RESTAURANT_BROWSER_ORIGIN for split hosting/proxies; HTTP localhost is allowed only for local browser testing. Old Redis schema sessions expire on upgrade and users start again.

Run `pnpm run verify:takeout-review` for the six review regressions. Set REDIS_URL to an isolated test database to exercise Redis CAS; the test deletes only its own created session keys. Retest actual Mesa Bowl speech, caption provenance and standalone browser checkout separately.

## Start with Agora CLI

With Node.js 24, pnpm 9.15.9 and the authenticated Agora CLI, choose an existing project with RTC, Signaling and Conversational AI enabled. Replace `PROJECT_NAME` with its name.

```sh
agora init my-app --recipe agora-restaurant-ordering-demo --project "PROJECT_NAME"
cd my-app
pnpm install --frozen-lockfile
```

Keep the CLI-generated `.env.local`. Set the public HTTPS `RESTAURANT_TOOL_ORIGIN` and server-side `AGORA_CUSTOMER_ID` and `AGORA_CUSTOMER_SECRET` for voice tools and live UI updates. Keep the three configured `RESTAURANT_*_VOICE_ID` values in the template. Ask for a table before dining in, or request a delivery quote to Copley Square. Routes, reservations and payments are simulated. Run `pnpm run dev` and open http://localhost:3000.

For an embedded preview, append `?embed=true` and delegate microphone access with `allow="microphone"` on an HTTPS iframe. Start voice explicitly. End the session before leaving. If microphone permissions or storage are blocked, open the demo in a new tab.
