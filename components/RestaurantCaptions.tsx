'use client';

import { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { speechSuggestions, type SuggestionContext } from '@/lib/restaurant/suggestions';

type CaptionMessage = { uid: number | string; turn_id?: string | number; text?: string; createdAt?: number };

/** Keep every sentence of the current speaker turn, including segmented TEXT transcripts. */
export function RestaurantCaptions({ messages, agentUID, hidden, suggestionContext }: {
  messages: CaptionMessage[];
  agentUID: string;
  hidden?: boolean;
  suggestionContext?: SuggestionContext;
}) {
  const current = useMemo(() => {
    const last = messages.at(-1);
    if (!last) return null;
    const parts: CaptionMessage[] = [];
    for (let index = messages.length - 1; index >= 0; index--) {
      const entry = messages[index];
      if (String(entry.uid) !== String(last.uid)) break;
      if (last.turn_id != null && entry.turn_id != null && entry.turn_id !== last.turn_id) break;
      parts.unshift(entry);
    }
    let text = '';
    for (const part of parts) {
      const next = part.text?.trim() ?? '';
      if (!next || text.endsWith(next)) continue;
      text = next.startsWith(text) ? next : [text, next].filter(Boolean).join(' ');
    }
    return { role: String(last.uid) === agentUID ? 'Agent' : 'You', text, turnId: last.turn_id ?? last.createdAt };
  }, [messages, agentUID]);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); }, [current?.role]);
  if (hidden) return <div id="scenario-transcript" className="takeout-captions" hidden />;
  const suggestions = current?.role === 'Agent' && suggestionContext
    ? speechSuggestions(current.text, suggestionContext)
    : [];
  return <div id="scenario-transcript" className="takeout-captions" data-expanded={expanded}>
    <div className="takeout-caption-label"><strong>{current?.role ?? 'Ready when you are'}</strong>{current && current.text.length > 160 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Compact captions' : 'Expand turn'}</button>}</div>
    <div className="takeout-caption-text" tabIndex={0} aria-label="Current turn captions" aria-live="polite">{current?.text || 'Ask about the menu, or choose an item below.'}</div>
    {suggestions.length > 0 && (
      <TrySaying key={JSON.stringify([current?.turnId, suggestions])} suggestions={suggestions} />
    )}
  </div>;
}

function TrySaying({ suggestions }: { suggestions: string[] }) {
  const [index, setIndex] = useState(0);
  return (
    <div className="takeout-suggestion">
      <span className="takeout-eyebrow">Try saying</span>
      <span aria-live="polite" aria-atomic="true">{suggestions[index]}</span>
      {suggestions.length > 1 && (
        <button type="button" aria-label="Show another suggestion" title="Show another suggestion"
          onClick={() => setIndex(previous => (previous + 1) % suggestions.length)}>
          <RefreshCw size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
