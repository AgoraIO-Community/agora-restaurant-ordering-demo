/** Per-call provenance for browser-generated TEXT context. SDK 2.10 has no
 * caller-supplied text message ID: embed an opaque ID, register before sending,
 * then associate echoed segments with their user turn. Never filter phrases. */
export class ApplicationContext {
  private messages = new Map<string, string>();
  private markers = new Set<string>();
  private turns = new Set<string>();

  prepare(message: string): string {
    const previous = this.messages.get(message);
    if (previous) return previous;
    const marker = `[application-context ${crypto.randomUUID()}]`;
    const text = `${marker} Application event, not customer speech. Do not read this metadata aloud. ${message}`;
    this.messages.set(message, text);
    this.markers.add(marker);
    return text;
  }

  visible<T extends { uid: string | number; turn_id?: string | number; text?: string; status?: number }>(messages: T[], agentUID: string): T[] {
    const compact = (value: string) => value.replace(/\s/g, '');
    const markers = [...this.markers].map(compact);
    const accumulated = new Map<string, string>();
    for (const entry of messages) {
      if (String(entry.uid) === agentUID || entry.turn_id == null) continue;
      const turn = String(entry.turn_id);
      const text = compact(entry.text ?? '');
      const combined = (accumulated.get(turn) ?? '') + text;
      accumulated.set(turn, combined);
      if (markers.some(marker => text.includes(marker) || combined.includes(marker))) this.turns.add(turn);
    }
    return messages.filter(entry => {
      if (String(entry.uid) === agentUID) return true;
      if (entry.turn_id != null && this.turns.has(String(entry.turn_id))) return false;
      const text = compact(entry.text ?? '');
      if (markers.some(marker => text.includes(marker))) return false;
      // Buffer only an unfinished exact prefix of a registered envelope. If it
      // diverges or completes without the opaque ID, render it as real speech.
      // This prevents metadata flashes while preserving ordinary user phrases.
      return !(entry.status === 0 && text.length > 0 && markers.some(marker => marker.startsWith(text)));
    });
  }
}
