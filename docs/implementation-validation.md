# Takeout implementation validation

This feature adds three restaurant profiles, restaurant-local daily specials, RTM-driven state updates, shared voice/click commands and automatically approved simulated browser payments. The demonstration ends at its server-generated order number. No real food order or payment provider is involved.

## Completed checks

- Repository non-build verification: doctor, template, lint, TypeScript, API/token contracts, startup boundary, feedback, signal, inspection, scenario and existing restaurant checks.
- New Takeout regressions: all three profiles, required modifiers, daily specials, midnight quote expiry, payment ownership, concurrent duplicate protection and RTM publication failure preserving committed state.
- Production compilation: `pnpm exec next build --webpack` passed after final UI changes. The default Turbopack build was blocked locally by sandbox port-binding permissions; it is not recorded as passing.
- Desktop/mobile landing and profile-specials screenshots inspected in `.github/screenshots/`. Fixed mobile overlap and contrast. These screenshots do not demonstrate an active voice checkout.

## Before release

Configure actual Agora App ID/certificate, RTM Customer ID/Secret, public HTTPS tool origin and supported voice IDs for all profiles. Use Redis for hosted/multiple-instance validation.

Still verify live voice-to-tool-to-RTM behavior, each configured voice, browser click context reaching the model, final spoken confirmation and clean session shutdown, and Redis-backed concurrency. Local automated tests used mocked integrations and process-local state. No real Agora calls, live RTM publishing or external payment actions were performed during this implementation validation.

## PR review revision — December 11, 2026

Addressed the six findings on PR #2: scalar menu modifiers are normalized and validated; same-site standalone requests use the browser Host rather than only the internal bind address; valid simulated payment and order creation commit atomically; old Redis sessions restart cleanly under versioned keys; application context is separated from customer captions by per-call provenance; and doctor/startup share configuration validation.

New verification on Node 24.24.0:

- Lint and TypeScript passed.
- Doctor (synthetic complete configuration), template, API/startup, conversation-only, feedback, signal, inspection, scenario, existing restaurant and Takeout checks passed.
- `verify:takeout-review` passed with both process-local CAS and isolated Redis CAS. It exercises scalar/array modifier equivalence and invalid choices, payment/re-quote/cart-edit interleavings, repeated checkout, midnight replay, origin rejection, legacy schema restart, revoked sessions, partial/segmented/normalized application-context echoes and ordinary user speech, and doctor failures without secret disclosure.
- Webpack production build passed after the fixes.
- Built standalone HTTP smoke passed with `HOSTNAME=0.0.0.0`, browser Origin `http://localhost:5392`, no browser-origin override and isolated Redis. Menu/cart/quote requests and simulated payment returned successfully; payment created one linked order, retries returned that same order, completed-session re-quote and foreign-origin requests were rejected. The temporary server was stopped.

The existing default build command remains Turbopack; this revision records the webpack build only. No new live Agora call, microphone/browser session or RTM delivery was performed. Automated caption tests model preserved opaque context IDs and segmented echoes; the SDK's actual live text echo must still be checked, including no metadata flash and correct user/agent attribution. The application registry is display provenance, not a security boundary. Live Mesa Bowl voice ordering, each profile, click context delivery and final spoken confirmation/shutdown still need retesting on this revision. The reviewer's earlier Pizza/Burger live passes concern the previous head, not these changes.
