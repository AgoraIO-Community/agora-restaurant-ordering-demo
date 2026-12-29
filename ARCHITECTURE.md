# Restaurant architecture

The existing Next.js/Agora RTC+RTM lifecycle is retained. `invite-agent` validates the profile and RTM configuration, creates separate tool/read capabilities, injects server-resolved date/specials and selects a configured MiniMax voice. Tool credentials stay server-side. Hosted sessions use Redis compare-and-set; local memory is a single-process development adapter.

## Feedback

The ordering screen uses the header feedback drawer on direct visits. In embed mode, the shared CSS hides the header and the generic pre-call request link. `LandingPage` renders `PostCallFeedback` after a call without a completed order. A completed order retains its confirmation screen.

## State authority

Catalog, cart, quote, payment and confirmed order are server-authoritative. Voice tools and authenticated browser commands use shared handlers. Mutations require session authorization; browser routes require the configured browser Origin. Quote prices are calculated from catalog/modifiers/current special and expire at three minutes or local midnight, whichever comes first.

A browser payment request approves a valid quote and creates its order in one atomic session update, without money or card data. The stored payment is bound to both quote and order number. Repeated payment requests or `placeOrder` for that quote return the same order; a completed session cannot be re-quoted. A race lost to a cart change or re-quote rejects before recording any approval. Stop revokes mutation access while read access remains within the one-hour session retention for final display. Mutation capabilities expire after 12 minutes (the UI call limit is ten minutes), and stop revokes them earlier. Session expiry removes its demo order/payment deduplication records; no cross-session order lookup is promised. No kitchen or status workflow exists.

## Delivery and model context

`RestaurantCaptions` uses the completed agent turn and the workspace’s existing menu, view and order snapshot to select local **Try saying** examples. Cycling through them changes only the visible text. Suggestions are excluded from the transcript and RTM context.

If the SDK still reports speaking after playback, the UI waits for 1.6 seconds of quiet on the agent audio track after detecting speech. The inspector continues to show the SDK state. New speech hides the suggestion.

After commit, the server publishes `restaurant.state_changed` with session ID, revision and restaurant ID using Agora REST RTM. UI ignores stale events and fetches the authorized snapshot on changes/reconnect. No timer polling. Failed publishing does not roll back order creation; explicit recovery remains available.

Browser edits render their server response and send a factual SDK `sendText(TEXT, APPEND)` message so the model reads updated state. Custom browser RTM payloads do not automatically become model history. Generated menu UI is a validated view descriptor rendered with fixed components.

## End of demo

The order number is the terminal view. Brief agent confirmation finishes before stop; a bounded fallback avoids leaving an idle session running. Start again creates a new session so late RTM events cannot affect its cart. Never erase operation evidence before deduplication retention ends.

## Review fixes and deployment boundaries

`invite-agent` reserves a numeric UID for each call and returns it as `agent_uid`. The agent token, RTC events, captions and RTM user messages use that UID. The reservation expires after the tool lifetime. Use shared Redis for multiple server instances.

The session stores the previous cart and one pending voice edit outside the browser snapshot. On a stale revision, `resolveCartChange` retries the saved lines against the current cart under the same compare-and-set operation. Independent item changes merge. Conflicting changes to one item or an unknown base require clarification. Recording a conflict invalidates the quote and advances the RTM revision. Browser snapshots expose only `cartChangePending` for the edit. Quote creation and payment are blocked inside the session transaction until retry or discard. Both paths require a fresh quote.

`updateCart` keeps full-cart replacement semantics at a matching revision. Voice calls can set `preserveUnrelated` for a targeted add or line change, which replaces the requested item IDs and retains current lines with other item IDs. Explicit removals continue to send the complete desired cart. `quoteOrder` returns numeric cents for the server quote and matching `formattedTotals` strings for the assistant to read verbatim.

Session keys and serialized records use schema version 2. Older sessions return an expired-session response and require a restart; rolling old/new builds do not mutate one another’s records. This intentionally avoids partially migrating live calls.

For browser mutation authorization, an explicit RESTAURANT_BROWSER_ORIGIN is canonical. Otherwise direct access compares the request protocol plus Host (including standalone HOSTNAME=0.0.0.0) and allows the configured public tool origin. Arbitrary forwarded headers never authorize an origin. Split frontend/backend hosting must configure the public browser origin.

Browser actions still use Agora TEXT/APPEND to inform the model. A per-call application-context registry creates opaque message IDs before sending, then excludes matching echoed user turns from customer captions/history. Pending exact envelope prefixes are buffered until they identify a registered action or diverge into real speech. Ordinary customer phrases are never suppressed by content keywords. This is application display provenance, not server authorization. SDK 2.10 has no caller-supplied text UUID; live validation must confirm its echoed marker is retained.

Doctor and agent startup share configuration presence/format validation for tool origin, Agora RTM credentials, profile voice IDs and conditional hosted Redis/browser-origin settings. Successful validation does not prove provider credentials or voice IDs are valid.
