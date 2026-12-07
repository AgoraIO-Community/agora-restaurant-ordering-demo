# Restaurant ordering and reservations

Agora RTC carries audio. RTM carries transcripts and agent events. Next.js signs tokens and manages the agent lifecycle. When `RESTAURANT_TOOL_ORIGIN` is set, the invitation registers functions that call `POST /api/restaurant/tools` using a per-call bearer token.

The business routes keep the cart, latest quote, and confirmation results in a separate session for each call. Order confirmation accepts the current unexpired quote ID. Table confirmation checks availability and records the reservation with an atomic update. Retrying a confirmed ID returns its existing number. The browser uses a separate read token for `GET /api/restaurant/state`.

When the stop endpoint succeeds or Agora reports that the agent is already stopping or stopped, the app revokes the tool token. The browser can still retrieve confirmed orders and reservations with its read token. That token expires one hour after session creation.

The demo routes are behind `RestaurantRouteProvider` in [routes.ts](lib/restaurant/routes.ts). Its async lookup returns travel time, distance and the source. The business logic uses that contract for route answers and delivery quotes. The included provider uses Boston fixtures.

Each call starts with the same fictional tables. Only bookings made during that call consume its seating capacity. Separate calls can reserve the same seating and receive independent receipts.

## Hosting

On Vercel, connect a Redis database to the target environment as `REDIS_URL`. Set `RESTAURANT_TOOL_ORIGIN` to the public HTTPS origin serving the restaurant API. Agent startup, tool callbacks, and browser reads share the session document through Redis. Updates compare the stored document before replacing it and retain its expiration. Local single-process runs can omit Redis to keep sessions in memory.

Check the hosted flow by starting a session from Vercel, completing the business transaction, and verifying that the transcript displays the resulting receipt.
