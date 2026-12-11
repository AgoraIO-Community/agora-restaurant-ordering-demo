# Restaurant architecture

The existing Next.js/Agora RTC+RTM lifecycle is retained. `invite-agent` validates the profile and RTM configuration, creates separate tool/read capabilities, injects server-resolved date/specials and selects a configured MiniMax voice. Tool credentials stay server-side. Hosted sessions use Redis compare-and-set; local memory is a single-process development adapter.

## State authority

Catalog, cart, quote, payment and confirmed order are server-authoritative. Voice tools and authenticated browser commands use shared handlers. Mutations require session authorization; browser routes require the configured browser Origin. Quote prices are calculated from catalog/modifiers/current special and expire at three minutes or local midnight, whichever comes first.

A browser payment request approves a valid quote without money or card data. Its stored payment is bound to that quote. `placeOrder` atomically checks approval, returns the same number for repeats, and prevents another order in the completed session. Stop revokes mutation access while read access remains within the one-hour session retention for final display. Mutation capabilities expire after 12 minutes (the UI call limit is ten minutes), and stop revokes them earlier. Session expiry removes its demo order/payment deduplication records; no cross-session order lookup is promised. No kitchen or status workflow exists.

## Delivery and model context

After commit, the server publishes `restaurant.state_changed` with session ID, revision and restaurant ID using Agora REST RTM. UI ignores stale events and fetches the authorized snapshot on changes/reconnect. No timer polling. Failed publishing does not roll back order creation; explicit recovery remains available.

Browser edits render their server response and send a factual SDK `sendText(TEXT, APPEND)` message so the model reads updated state. Custom browser RTM payloads do not automatically become model history. Generated menu UI is a validated view descriptor rendered with fixed components.

## End of demo

The order number is the terminal view. Brief agent confirmation finishes before stop; a bounded fallback avoids leaving an idle session running. Start again creates a new session so late RTM events cannot affect its cart. Never erase operation evidence before deduplication retention ends.
