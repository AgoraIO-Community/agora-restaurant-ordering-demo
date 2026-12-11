# Takeout ordering with voice, tools and simulated payment

## 1. What you build

Three fictional restaurant experiences: pizza, burger counter and fast-casual Mexican. Each has a catalog, modifiers, configured voice and daily special. Agent tools and browser controls share server state. The demo ends at a confirmed order number.

## 2. Prerequisites and configuration

Use Node.js 24 and pnpm 9.15.9. Copy `env.local.example` to `.env.local`; configure Agora App ID/certificate, RTM Customer ID/Secret and three supported MiniMax voice IDs. Set `RESTAURANT_TOOL_ORIGIN` to the public HTTPS app origin (ngrok locally). Use Redis for Vercel/multiple instances; one local process can use memory, lost on restart. No payment provider account is needed.

## 3. Run locally

Run `pnpm install --frozen-lockfile`, `pnpm dev`, then visit the local page. Select a restaurant before explicitly starting the microphone. Do not run all workspace demos simultaneously.

## 4. Walkthrough

Ask for today's special, open an item and customize it by voice or click. Review the quote, confirm and click **Pay (simulated)**. Every valid payment approves. The server creates one order and RTM updates the final order number. No money, food order or kitchen action occurs.

## 5. Tool and UI flow

`getMenu`, `showMenuView`, `updateCart`, `quoteOrder` and `placeOrder` execute server logic and return structured results to the model. RTM notifies the browser after committed changes; initial/reconnect/explicit recovery fetches are allowed, no interval polling. Browser selections send server-generated context through the SDK, so the model can read current state.

## 6. Customize adapters

`lib/restaurant/catalog.ts` owns profiles, prices, modifiers and seven-day specials. Its server-local date resolver supplies prompt context and pricing. `lib/restaurant/business.ts` validates selections, quotes, payment and order replay. `POST /api/demo-payments` is the replaceable payment adapter boundary; browser-provided prices or paid flags never authorize orders. A real provider replacement must verify provider state server-side instead of preserving the stub's automatic approval.

## 7. Demo boundary

Delivery/table features remain secondary fictional examples. Real payment/POS, kitchen, notifications and post-order management are outside this recipe.

## 8. Verify

Run `pnpm run verify`. New `verify:takeout` covers all profiles, modifiers, daily prices, midnight quote expiry, payment ownership and concurrent duplicate prevention. Check actual voice, each configured voice, RTM delivery, mixed click/speech, responsive UI and final-session cleanup separately. Passing mocked tests is not proof of live Agora connectivity.
