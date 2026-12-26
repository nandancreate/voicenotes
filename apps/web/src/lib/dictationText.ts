const FILLERS = new Set(['um', 'umm', 'uh', 'hmm', 'huh']);

// Words whose doubling is meaningful and must be kept ("had had").
const KEPT_DOUBLES = new Set(['had']);

type Token =
  | { kind: 'word'; value: string }
  | { kind: 'other'; value: string };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(/[A-Za-z']+|[^A-Za-z']+/g)) {
    const value = match[0];
    tokens.push({
      kind: /[A-Za-z']/.test(value[0] ?? '') ? 'word' : 'other',
      value,
    });
  }
  return tokens;
}

/** Removes standalone filler words (English dictation only). */
export function stripFillers(text: string): string {
  const tokens = tokenize(text);
  const kept: Token[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token) continue;
    if (token.kind === 'word' && FILLERS.has(token.value.toLowerCase())) {
      // Drop the filler. Keep its trailing punctuation (", ", ". ") unless
      // the text before it already ends with punctuation, so
      // "process, uh, next" does not gain a doubled comma.
      const next = tokens[i + 1];
      if (next?.kind === 'other' && !next.value.includes('\n')) {
        const before = kept.map((t) => t.value).join('');
        const beforeEndsWithPunctuation = /[,.;:!?]\s*$/.test(before);
        if (!beforeEndsWithPunctuation && /^[,\.;:!?]/.test(next.value)) {
          kept.push(next);
        }
        i += 1;
      }
      continue;
    }
    kept.push(token);
  }
  return tidySpaces(kept.map((t) => t.value).join(''));
}

function tidySpaces(text: string): string {
  return text
    .replace(/[^\S\n]+([,.;:!?])/g, '$1')
    .replace(/[^\S\n]{2,}/g, ' ')
    .replace(/^[,.;:!?]+\s*/, '')
    .replace(/^[^\S\n]+/, '')
    .replace(/[^\S\n]+$/, '');
}

/** Collapses accidentally doubled words ("the the"), keeping "had had". */
export function collapseDoubledWords(text: string): string {
  const tokens = tokenize(text);
  const kept: Token[] = [];
  let previousWord: string | null = null;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (!token) continue;
    if (token.kind === 'other') {
      kept.push(token);
      continue;
    }
    const lower = token.value.toLowerCase();
    const previous = kept[kept.length - 1];
    if (
      previousWord === lower &&
      !KEPT_DOUBLES.has(lower) &&
      previous?.kind === 'other' &&
      /^[\s,]*$/.test(previous.value) &&
      !previous.value.includes('\n')
    ) {
      kept.pop();
      continue;
    }
    kept.push(token);
    previousWord = lower;
  }
  return tidySpaces(kept.map((t) => t.value).join(''));
}

/** "new line" -> newline, "new point" -> newline + bullet. */
export function formatSpokenCommands(text: string): string {
  return text
    .replace(/[^\S\n]*\bnew[^\S\n]+line\b[^\S\n]?/gi, '\n')
    .replace(/[^\S\n]*\bnew[^\S\n]+point\b[^\S\n]?/gi, '\n• ');
}

export function isEnglishLang(lang: string): boolean {
  return lang.toLowerCase().startsWith('en');
}

/**
 * Instant filter applied to final recognised text (never to typed text):
 * fillers and doubled words are English-only; spoken formatting commands
 * apply in every listed language.
 */
export function processFinalText(text: string, lang: string): string {
  const filtered = isEnglishLang(lang)
    ? collapseDoubledWords(stripFillers(text))
    : text;
  return formatSpokenCommands(filtered);
}

/** Appends a processed dictation segment to the note body. */
export function appendDictatedText(body: string, segment: string): string {
  if (segment === '') return body;
  if (body === '') return segment.replace(/^\n+/, '');
  if (segment.startsWith('\n')) {
    return body.endsWith('\n') ? body + segment.slice(1) : body + segment;
  }
  return /\s$/.test(body) ? body + segment : `${body} ${segment}`;
}
