import { DE_CONSONANTS, DE_FALLBACK, DE_VOWELS } from './data.ts';
import { espeakDeMany, espeakDeWords } from './espeak.ts';
import {
  DE_PARALINGUISTICS,
  DE_PARALINGUISTIC_SET,
  DE_STYLES,
  extractParalinguisticPlaceholders,
  extractStyle,
  fixGermanPronunciation,
} from './expressive.ts';
import { respellAsync } from './respell.ts';
import { spellDe } from './spell.ts';

/**
 * Full German `de-3` frontend for tiny-voca-de v0.2.0 (Apache-2.0, marselnenaj):
 * text normalization, sentence/clause splitting, German phonemization + tokenization (76 symbols),
 * style extraction, and onset lead-in trimming.
 */

const PAD = '<pad>';
const BOS = '<bos>';
const EOS = '<eos>';
const SP = '<sp>';
const UNK = '<unk>';
const SPECIALS = [PAD, BOS, EOS, SP, UNK] as const;
const PUNCTUATION = [',', '.', '?', '!', ';', ':', '"', "'", '(', ')', '—', '…'] as const;
const PUNCTUATION_SET = new Set<string>(PUNCTUATION);

export const DE_SYMBOLS: readonly string[] = [
  ...SPECIALS,
  ...PUNCTUATION,
  ...DE_CONSONANTS,
  ...DE_VOWELS,
  ...DE_PARALINGUISTICS,
];

const SYMBOL_TO_ID = new Map<string, number>(DE_SYMBOLS.map((s, i) => [s, i]));
const PHONE_SET = new Set<string>([...DE_CONSONANTS, ...DE_VOWELS]);
const VOWEL_SET = new Set<string>(DE_VOWELS);

const QUOTE_MAP: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '‛': "'", '`': "'", '´': "'",
  '“': '"', '”': '"', '„': '"', '‟': '"', '«': '"', '»': '"',
  '–': '—', '―': '—', '[': '(', '{': '(', ']': ')', '}': ')',
};
const QUOTE_RE = /[‘’‚‛`´“”„‟«»–―\[\]{}]/g;
const CHUNK_ABBREVIATIONS = new Set(['mr', 'mrs', 'ms', 'dr', 'prof', 'st', 'jr', 'sr', 'vs', 'etc']);
const LANGUAGE_TAG_RE = /\((?:_?[a-z0-9]_?){2,3}(?:-(?:_?[a-z0-9]_?)+)*\)/g;
const FORMAT_CHAR_RE = /[\p{Cf}()]/gu;
const COMBINING_RE = /\p{Mn}/gu;

export type ParsedWord = [phone: string, stress: number][];
export type Piece =
  | { kind: 'punct'; value: string }
  | { kind: 'para'; value: string }
  | { kind: 'words'; value: ParsedWord[] };

export interface PhonemizedDe {
  symbols: string[];
  ids: number[];
  stress: number[];
  unknown: string[];
  style: string;
  styleId: number;
}

export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(QUOTE_RE, (c) => QUOTE_MAP[c] ?? c)
    .replace(/\.{3,}/g, '…')
    .replace(/-{2,}|\s-\s/g, '—')
    .replace(/\s+/g, ' ')
    .trim();
}

function isAlnum(ch: string): boolean {
  return Boolean(ch) && /[\p{L}\p{N}]/u.test(ch);
}

function isAlpha(ch: string): boolean {
  return Boolean(ch) && /\p{L}/u.test(ch);
}

function isDigit(ch: string): boolean {
  return Boolean(ch) && /\d/.test(ch);
}

export function chunks(text: string): [boolean, string][] {
  const out: [boolean, string][] = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (!PUNCTUATION_SET.has(ch)) continue;
    const prev = i > 0 ? text[i - 1]! : '';
    const next = i + 1 < text.length ? text[i + 1]! : '';
    if (ch === "'" && isAlnum(prev) && isAlnum(next)) continue;
    if ((ch === '.' || ch === ',' || ch === ':') && isDigit(prev) && isDigit(next)) continue;
    if (ch === '.') {
      const m = /([A-Za-z]+)$/.exec(text.slice(0, i));
      if (m && CHUNK_ABBREVIATIONS.has(m[1]!.toLowerCase())) continue;
      if (isAlpha(prev) && isAlpha(next)) continue;
    }
    const piece = text.slice(start, i).trim();
    if (piece) out.push([false, piece]);
    out.push([true, ch]);
    start = i + 1;
  }
  const rest = text.slice(start).trim();
  if (rest) out.push([false, rest]);
  return out;
}

export function parseEspeak(output: string): ParsedWord[] {
  const words: ParsedWord[] = [];
  const stripped = output.replace(LANGUAGE_TAG_RE, '');
  for (const word of stripped.split(/\s+/)) {
    if (!word) continue;
    const units: ParsedWord = [];
    for (const rawUnit of word.split('_')) {
      let stress = 0;
      let unit = rawUnit;
      if (unit.includes('ˈ')) {
        stress = stress || 1;
        unit = unit.replaceAll('ˈ', '');
      }
      if (unit.includes('ˌ')) {
        stress = stress || 2;
        unit = unit.replaceAll('ˌ', '');
      }
      unit = unit.replace(FORMAT_CHAR_RE, '');
      if (unit) units.push([unit, stress]);
    }
    if (units.length) words.push(units);
  }
  return words;
}

export function oneMainStress(words: ParsedWord[]): ParsedWord[] {
  return words.map((word) => {
    let seen = false;
    return word.map(([phone, level]) => {
      const next = level === 1 && seen ? 2 : level;
      seen = seen || level === 1;
      return [phone, next];
    });
  });
}

export function canonical(phone: string): readonly string[] | null {
  if (PHONE_SET.has(phone)) return [phone];
  if (phone in DE_FALLBACK) return DE_FALLBACK[phone]!;
  const stripped = phone.normalize('NFD').replace(COMBINING_RE, '');
  for (const candidate of [stripped, stripped.replaceAll('ː', ''), `${stripped}ː`]) {
    if (candidate === phone) continue;
    if (PHONE_SET.has(candidate)) return [candidate];
    if (candidate in DE_FALLBACK) return DE_FALLBACK[candidate]!;
  }
  return null;
}

export function tokenizePieces(pieces: Piece[]): { symbols: string[]; ids: number[]; stress: number[]; unknown: string[] } {
  const symbols: string[] = [BOS];
  const stress: number[] = [0];
  const unknown: string[] = [];

  for (const piece of pieces) {
    if (piece.kind === 'para') {
      symbols.push(piece.value);
      stress.push(0);
      continue;
    }
    if (piece.kind === 'punct') {
      if (symbols[symbols.length - 1] !== piece.value) {
        symbols.push(piece.value);
        stress.push(0);
      }
      continue;
    }
    for (const word of piece.value) {
      const prev = symbols[symbols.length - 1]!;
      if (PHONE_SET.has(prev) || prev === UNK) {
        symbols.push(SP);
        stress.push(0);
      }
      for (const [phone, level] of word) {
        let mapped = canonical(phone);
        if (!mapped) {
          unknown.push(phone);
          mapped = [UNK];
        }
        const vowelIdx = mapped.findIndex((item) => VOWEL_SET.has(item));
        const carrier = vowelIdx >= 0 ? vowelIdx : 0;
        for (let i = 0; i < mapped.length; i++) {
          symbols.push(mapped[i]!);
          stress.push(i === carrier ? level : 0);
        }
      }
    }
  }
  symbols.push(EOS);
  stress.push(0);

  if (!symbols.some((s) => PHONE_SET.has(s) || s === UNK || DE_PARALINGUISTIC_SET.has(s))) {
    throw new Error('The text has nothing to pronounce.');
  }
  return { symbols, ids: symbols.map((s) => SYMBOL_TO_ID.get(s)!), stress, unknown };
}

async function phonemizeSpan(
  rawText: string,
  ipaMany: (pieces: string[]) => Promise<string[]>,
  ipaWords: (words: string[]) => Promise<string[]>,
): Promise<Piece[]> {
  const given: string[] = [];
  let text = await respellAsync(spellDe(normalizeText(rawText)), ipaWords);
  text = fixGermanPronunciation(text);
  text = text
    .replace(/(?<=[\p{L}])-\[\[/gu, '\ue002[[')
    .replace(/\]\]-(?=[\p{L}])/gu, ']]\ue002');
  text = text.replace(/\[\[([^\]]*)\]\]/g, (_m, inner: string) => {
    const idx = given.length;
    given.push(inner);
    return ` \ue000${idx}\ue001 `;
  });

  const parts = chunks(normalizeText(text));
  const segments: [boolean, string][][] = [];
  for (const [isPunct, piece] of parts) {
    if (isPunct) continue;
    const segs = piece
      .split(/(\ue000\d+\ue001)/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((seg): [boolean, string] => [seg.startsWith('\ue000'), seg]);
    segments.push(segs);
  }

  const toPhonemize: string[] = [];
  for (const piece of segments) {
    for (const [isPlaceholder, seg] of piece) {
      if (!isPlaceholder) toPhonemize.push(seg.replace(/^[\ue002 ]+|[\ue002 ]+$/g, ''));
    }
  }
  const ipas = await ipaMany(toPhonemize);
  let ipaIdx = 0;

  const said: string[] = segments.map((piece) => {
    let out = '';
    for (let i = 0; i < piece.length; i++) {
      const [isPlaceholder, seg] = piece[i]!;
      const ipa = isPlaceholder ? given[Number(seg.slice(1, -1))]! : (ipas[ipaIdx++] ?? '');
      const glue = seg.startsWith('\ue002') || (i > 0 && piece[i - 1]![1].endsWith('\ue002'));
      out = out ? `${out}${glue ? '_' : ' '}${ipa}` : ipa;
    }
    return out;
  });

  let saidIdx = 0;
  return parts.map(([isPunct, piece]): Piece => {
    if (isPunct) return { kind: 'punct', value: piece };
    return { kind: 'words', value: oneMainStress(parseEspeak(said[saidIdx++] ?? '')) };
  });
}

export async function phonemizeDe(
  text: string,
  options?: {
    style?: string;
    availableStyles?: readonly string[];
    ipaMany?: (pieces: string[]) => Promise<string[]>;
    ipaWords?: (words: string[]) => Promise<string[]>;
  },
): Promise<PhonemizedDe> {
  if (!text || !text.trim()) throw new Error('Text must not be empty.');
  const available = options?.availableStyles ?? DE_STYLES;
  const { style, text: cleaned } = extractStyle(text, options?.style ?? 'neutral', available);
  const styleId = Math.max(0, available.indexOf(style));
  const { text: marked, tokens: paras } = extractParalinguisticPlaceholders(cleaned);
  const ipaMany = options?.ipaMany ?? espeakDeMany;
  const ipaWords = options?.ipaWords ?? espeakDeWords;

  const pieces: Piece[] = [];
  if (!paras.length) {
    if (!marked.trim()) throw new Error('The text has nothing to pronounce.');
    pieces.push(...(await phonemizeSpan(marked, ipaMany, ipaWords)));
  } else {
    for (const seg of marked.split(/(\ue003\d+\ue004)/)) {
      if (!seg || !seg.trim()) continue;
      if (seg.startsWith('\ue003') && seg.endsWith('\ue004')) {
        pieces.push({ kind: 'para', value: paras[Number(seg.slice(1, -1))]! });
      } else {
        pieces.push(...(await phonemizeSpan(seg, ipaMany, ipaWords)));
      }
    }
  }
  return { ...tokenizePieces(pieces), style, styleId };
}

// --- German sentence splitting & lead-in trimming (textsplit.py + lead_in.py) ---

const SPACE_RE = /[\s\uFEFF]+/g;
const SENTENCE_END_RE = /(?:(?<=[.!?…])|(?<=[.!?…]["')\]“»]))\s+(?=["'(\[„»]?[A-ZÄÖÜ0-9])/u;
const NOT_AN_END_DE_RE = /(?:(?:^|(?<=[\s(]))(?:ca|bzw|usw|vgl|ggf|evtl|inkl|exkl|zzgl|bspw|sog|nr|str|tel|abs|hr|fr|dr|prof|st|mio|mrd|jh|jan|feb|mär|apr|jun|jul|aug|sep|sept|okt|nov|dez|[a-zäöü])|\d)\.$/i;
const ANSWERS_DE = /^((?:mach(?:e)? ich|machen wir|wird gemacht|geht klar|alles klar|kein problem|erledigt|verstanden|passt|stimmt|fertig|gerne?)),\s+(?=([\wÄÖÜäöüß]+)[^\wÄÖÜäöüß])/i;
const JOINING_DE = new Set([
  'und', 'oder', 'aber', 'sondern', 'denn', 'doch', 'wenn', 'sobald', 'falls', 'dass', 'weil', 'ob', 'wie', 'als',
  'bevor', 'nachdem', 'solange', 'sofern', 'obwohl', 'damit', 'bis', 'wo', 'was', 'nur', 'sowie',
]);

function splitShortReplyDe(part: string): string[] {
  const m = ANSWERS_DE.exec(part);
  if (!m) return [part];
  if (JOINING_DE.has(m[2]!.toLowerCase())) return [part];
  const rest = part.slice(m[0].length);
  return rest.trim() ? [`${m[1]!}.`, rest] : [part];
}

export function sentencesDe(text: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const piece of text.replace(SPACE_RE, ' ').trim().split(SENTENCE_END_RE)) {
    current = current ? `${current} ${piece}` : piece;
    if (!NOT_AN_END_DE_RE.test(current)) {
      parts.push(current);
      current = '';
    }
  }
  if (current) parts.push(current);
  return parts
    .filter((p) => /[\p{L}\p{N}]/u.test(p))
    .flatMap((p) => splitShortReplyDe(p));
}

const KEEP_SECONDS = 0.1;
const FLOOR_DB = -45.0;
const FRAME_SECONDS = 0.005;

export function leadInSamples(wave: Float32Array, rate = 24000): number {
  const frame = Math.max(1, Math.floor(rate * FRAME_SECONDS));
  const count = Math.floor(wave.length / frame);
  if (count === 0) return 0;
  const rms = new Float64Array(count);
  let loudest = 0;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    const base = i * frame;
    for (let j = 0; j < frame; j++) {
      const v = wave[base + j]!;
      sum += v * v;
    }
    const r = Math.sqrt(sum / frame);
    rms[i] = r;
    if (r > loudest) loudest = r;
  }
  if (loudest <= 0) return 0;
  const threshold = loudest * 10 ** (FLOOR_DB / 20);
  let first = -1;
  for (let i = 0; i < count; i++) {
    if (rms[i]! > threshold) {
      first = i;
      break;
    }
  }
  if (first < 0) return 0;
  return Math.max(0, first * frame - Math.floor(rate * KEEP_SECONDS));
}

export function trimLeadIn(wave: Float32Array, rate = 24000): Float32Array {
  const cut = leadInSamples(wave, rate);
  return cut > 0 ? wave.subarray(cut) : wave;
}
