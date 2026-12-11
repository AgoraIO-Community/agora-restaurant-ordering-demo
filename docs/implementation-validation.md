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
