# Takeout implementation validation

This feature adds three restaurant profiles, restaurant-local daily specials, RTM-driven state updates, shared voice/click commands and automatically approved simulated browser payments. The demonstration ends at its server-generated order number. No real food order or payment provider is involved.

## Release checks for 0.1.12

- Local Chrome sessions with synthesized microphone input, live Agora agents, REST-backed RTM notifications and Redis completed one order per restaurant individually and in three overlapping calls. The tested orders were a medium Garden Pizza, a single Classic Burger without cheese or a meal, and a regular Build a Bowl with chicken, white rice and black beans. Each had one simulated payment, a matching order number in the agent captions and an automatic stop.
- In a separate three-call test, each browser selected a different menu category. Only the intended agent responded. The calls used distinct RTC channels, sessions and agent UIDs.
- After the UI update, Mesa Bowl completed a mixed click and voice order. The menu now includes 16 generated WebP assets. Desktop and mobile browser previews loaded the updated restaurant cards.
- In a later live Burger call, the test relay deliberately sent an older cart revision during a change from one to two burgers. The page hid Pay and the old payment returned HTTP 400 with `cart_changed`. The saved edit was retried, the new total was confirmed, and one payment created one two-burger order. Process-local and isolated Redis tests also exercised cancellation and duplicate payment retries.
- The live checks above used local builds at the indicated stages. Production acceptance requires checking the deployed version with real tool callbacks.

## Initial implementation checks

- Repository non-build verification: doctor, template, lint, TypeScript, API/token contracts, startup boundary, feedback, signal, inspection, scenario and existing restaurant checks.
- New Takeout regressions: all three profiles, required modifiers, daily specials, midnight quote expiry, payment ownership, concurrent duplicate protection and RTM publication failure preserving committed state.
- Production compilation: `pnpm exec next build --webpack` passed after final UI changes. The default Turbopack build was blocked locally by sandbox port-binding permissions; it is not recorded as passing.
- Desktop/mobile landing and profile-specials screenshots inspected in `.github/screenshots/`. Fixed mobile overlap and contrast. These screenshots do not demonstrate an active voice checkout.

## Original validation scope

Configure actual Agora App ID/certificate, RTM Customer ID/Secret, public HTTPS tool origin and supported voice IDs for all profiles. Use Redis for hosted/multiple-instance validation.

The initial automated tests used mocked integrations and process-local state. The live checks and Redis results are recorded above.

## PR review revision — December 11, 2026

Addressed the six findings on PR #2: scalar menu modifiers are normalized and validated; same-site standalone requests use the browser Host rather than only the internal bind address; valid simulated payment and order creation commit atomically; old Redis sessions restart cleanly under versioned keys; application context is separated from customer captions by per-call provenance; and doctor/startup share configuration validation.

New verification on Node 24.24.0:

- Lint and TypeScript passed.
- Doctor (synthetic complete configuration), template, API/startup, conversation-only, feedback, signal, inspection, scenario, existing restaurant and Takeout checks passed.
- `verify:takeout-review` passed with both process-local CAS and isolated Redis CAS. It exercises scalar/array modifier equivalence and invalid choices, payment/re-quote/cart-edit interleavings, repeated checkout, midnight replay, origin rejection, legacy schema restart, revoked sessions, partial/segmented/normalized application-context echoes and ordinary user speech, and doctor failures without secret disclosure.
- Webpack production build passed after the fixes.
- Built standalone HTTP smoke passed with `HOSTNAME=0.0.0.0`, browser Origin `http://localhost:5392`, no browser-origin override and isolated Redis. Menu/cart/quote requests and simulated payment returned successfully; payment created one linked order, retries returned that same order, completed-session re-quote and foreign-origin requests were rejected. The temporary server was stopped.

The December 11 revision used webpack and automated caption tests that modeled opaque context IDs and segmented echoes. The application registry tracks caption provenance. The later local builds used the default Turbopack build.
