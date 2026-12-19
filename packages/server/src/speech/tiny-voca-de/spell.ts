/**
 * German text normalizer (port of tiny-voca-de v0.2.0 `spell_de.py`, Apache-2.0, marselnenaj).
 * Writes out numbers, dates, clock times, ordinals, money, units, abbreviations and letter codes
 * before eSpeak NG phonemization so Node/TypeScript matches the training frontend byte-for-byte.
 */

const ONES = [
  'null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn',
  'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn',
];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
const LARGE: [number, string, string][] = [
  [10 ** 9, 'Milliarde', 'Milliarden'],
  [10 ** 6, 'Million', 'Millionen'],
];

const MONTHS = [
  'Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember',
];
const MONTH_SHORT: Record<string, number> = {
  Jan: 1, Feb: 2, Mär: 3, Apr: 4, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Sept: 9, Okt: 10, Nov: 11, Dez: 12,
  Jänner: 1, Jän: 1,
  ...Object.fromEntries(MONTHS.map((name, i) => [name, i + 1])),
};

const ABBREVIATIONS: [string, string][] = [
  ['z. B.', 'zum Beispiel'], ['z.B.', 'zum Beispiel'], ['d. h.', 'das heißt'], ['d.h.', 'das heißt'],
  ['u. a.', 'unter anderem'], ['u.a.', 'unter anderem'], ['v. a.', 'vor allem'], ['v.a.', 'vor allem'],
  ['o. Ä.', 'oder Ähnliches'], ['o.Ä.', 'oder Ähnliches'], ['u. U.', 'unter Umständen'], ['u.U.', 'unter Umständen'],
  ['bzw.', 'beziehungsweise'], ['usw.', 'und so weiter'], ['etc.', 'et cetera'], ['ca.', 'circa'],
  ['evtl.', 'eventuell'], ['ggf.', 'gegebenenfalls'], ['inkl.', 'inklusive'], ['exkl.', 'exklusive'],
  ['zzgl.', 'zuzüglich'], ['vgl.', 'vergleiche'], ['bspw.', 'beispielsweise'], ['sog.', 'sogenannte'],
  ['Nr.', 'Nummer'], ['Str.', 'Straße'], ['str.', 'straße'], ['Tel.', 'Telefon'], ['Pl.', 'Platz'],
  ['Dr.', 'Doktor'], ['Prof.', 'Professor'], ['Ing.', 'Ingenieur'], ['Mag.', 'Magister'], ['Dipl.', 'Diplom'],
  ['Hr.', 'Herr'], ['Fr.', 'Frau'], ['St.', 'Sankt'], ['Bgm.', 'Bürgermeister'], ['Hbf.', 'Hauptbahnhof'],
  ['Bhf.', 'Bahnhof'], ['Mio.', 'Millionen'], ['Mrd.', 'Milliarden'], ['Tsd.', 'Tausend'], ['max.', 'maximal'],
  ['min.', 'minimal'], ['u.', 'und'],
];

const CODES: Record<string, string> = {
  Hbf: 'Hauptbahnhof', Bhf: 'Bahnhof', ÖBB: 'Ö B B', AKH: 'A K H', ORF: 'O R F', SBB: 'S B B',
  DB: 'D B', ICE: 'I C E', WLAN: 'W LAN', PKW: 'P K W', Pkw: 'P K W', LKW: 'L K W', Lkw: 'L K W',
  USB: 'U S B', PDF: 'P D F', EU: 'E U', USA: 'U S A', ÖAMTC: 'Ö A M T C', ARBÖ: 'A R B Ö',
};

const UNITS: Record<string, string> = {
  'km/h': 'Kilometer pro Stunde', km: 'Kilometer', m: 'Meter', cm: 'Zentimeter', mm: 'Millimeter',
  kg: 'Kilogramm', g: 'Gramm', l: 'Liter', ml: 'Milliliter', h: 'Stunden', min: 'Minuten',
  s: 'Sekunden', ms: 'Millisekunden', px: 'Pixel', MB: 'Megabyte', GB: 'Gigabyte', KB: 'Kilobyte',
  TB: 'Terabyte', kHz: 'Kilohertz', Hz: 'Hertz', kW: 'Kilowatt', W: 'Watt', '°C': 'Grad Celsius',
  '°': 'Grad', '%': 'Prozent', '€': 'Euro', $: 'Dollar', '£': 'Pfund',
};
const UNIT_VALUES = new Set(Object.values(UNITS));
const SINGULAR: Record<string, string> = {
  Stunden: 'Stunde', Minuten: 'Minute', Sekunden: 'Sekunde', Millisekunden: 'Millisekunde',
};
const SYMBOLS: [string, string][] = [
  ['&', ' und '], ['+', ' plus '], ['§', ' Paragraf '], ['#', ' Nummer '], ['@', ' at '], ['=', ' gleich '],
];

const GENDER: Record<string, 'f' | 'm' | 'n'> = {};
for (const w of [
  'Ausfahrt', 'Straße', 'Gasse', 'Abzweigung', 'Kreuzung', 'Ampel', 'Haltestelle', 'Station',
  'Spur', 'Reihe', 'Klasse', 'Stunde', 'Minute', 'Sekunde', 'Woche', 'Etage', 'Linie',
  'Brücke', 'Allee', 'Zeile', 'Seite', 'Runde', 'Stelle', 'Person', 'Nacht', 'Tür',
  'Million', 'Milliarde', 'Möglichkeit', 'Frage',
]) GENDER[w] = 'f';
for (const w of [
  'Bezirk', 'Stock', 'Platz', 'Kreisverkehr', 'Tag', 'Ausgang', 'Eingang', 'Weg', 'Ring',
  'Gürtel', 'Kilometer', 'Meter', 'Monat', 'Versuch', 'Euro', 'Schritt', 'Termin', 'Punkt',
  'Teil', 'Bahnsteig', 'Wagen',
]) GENDER[w] = 'm';
for (const w of [
  'Stockwerk', 'Mal', 'Jahr', 'Haus', 'Gleis', 'Kapitel', 'Obergeschoss', 'Untergeschoss',
  'Tor', 'Level', 'Prozent', 'Jahrhundert', 'Viertel',
]) GENDER[w] = 'n';

const STRONG: Record<'f' | 'm' | 'n', string> = { m: 'er', f: 'e', n: 'es' };
const ORDINAL_EN = new Set([
  'im', 'am', 'zum', 'zur', 'vom', 'beim', 'dem', 'den', 'des', 'einem', 'einen', 'eines', 'einer', 'jedem',
  'jeden', 'diesem', 'diesen', 'ihrem', 'ihren', 'seinem', 'seinen', 'unserem', 'unseren',
]);
const ORDINAL_E = new Set([
  'die', 'das', 'ins', 'ans', 'aufs', 'jede', 'jedes', 'diese', 'dieses', 'ihre', 'seine', 'unsere',
]);
const INDEF_ARTICLES = new Set(['ein', 'kein', 'mein', 'dein', 'sein', 'ihr', 'unser', 'euer']);
const STARTERS = new Set([
  'Der', 'Die', 'Das', 'Den', 'Dem', 'Ein', 'Eine', 'Dann', 'Danach', 'Ich', 'Du', 'Er', 'Sie', 'Es', 'Wir',
  'Ihr', 'Und', 'Aber', 'Oder', 'Also', 'Jetzt', 'Bitte', 'Hier', 'Dort', 'Da', 'Nun', 'So', 'Wenn', 'Weil',
  'Nach', 'Im', 'Am', 'In', 'An', 'Auf', 'Bei', 'Mit', 'Von', 'Zu', 'Biegen', 'Fahren', 'Halten', 'Nehmen',
  'Bleiben', 'Gehen', 'Weiter', 'Links', 'Rechts', 'Geradeaus', 'Achtung', 'Sonst', 'Noch', 'Ja', 'Nein',
]);
const PREPOSITIONS = new Set([
  'in', 'an', 'auf', 'aus', 'bei', 'mit', 'nach', 'von', 'zu', 'vor', 'hinter', 'über', 'unter',
  'neben', 'zwischen', 'wegen', 'während', 'trotz', 'seit', 'ab', 'bis', 'gegenüber',
]);

const W = '[\\wÄÖÜäöüß]';
const NOT_IN_WORD_BEFORE = `(?<!${W})`;
const NOT_IN_WORD_AFTER = `(?!${W})`;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isUpperStart(s: string): boolean {
  if (!s) return false;
  const c = s[0]!;
  return c !== c.toLowerCase() && c === c.toUpperCase();
}

const ABBR_RES = ABBREVIATIONS.map(([short, long]) => ({
  re: new RegExp(`${NOT_IN_WORD_BEFORE}(?<!\\d)(?<!\\d )${escapeRe(short)}${NOT_IN_WORD_AFTER}`, 'g'),
  long,
}));

const CODE_RES = Object.entries(CODES)
  .sort((a, b) => b[0].length - a[0].length)
  .map(([code, said]) => ({
    re: new RegExp(`${NOT_IN_WORD_BEFORE}${escapeRe(code)}${NOT_IN_WORD_AFTER}`, 'g'),
    said,
  }));

const MONTH_PATTERN = Object.keys(MONTH_SHORT).sort((a, b) => b.length - a.length).map(escapeRe).join('|');
const MONTH_DATE_RE = new RegExp(`((?:^|\\s)\\S+\\s)?(\\d{1,2})\\.\\s?(${MONTH_PATTERN})${NOT_IN_WORD_AFTER}`, 'g');
const NUMERIC_DATE_RE = /((?:^|\s)\S+\s)?(?<!\d)(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2}(?!\d))?/g;
const CLOCK_RE = /\b(\d{1,2}):(\d{2})(?:\s?Uhr\b)?/g;
const THOUSANDS_RE = /\b(\d{1,3}(?:\.\d{3})+)(?![\d,])/g;
const MONEY_RE = /\b(\d+),(\d{2}|-)\s?(€|\$|£)/g;

const UNIT_PATTERN = Object.keys(UNITS).sort((a, b) => b.length - a.length).map(escapeRe).join('|');
const UNIT_RE = new RegExp(`((?:\\d+,)?\\d+)\\s?(${UNIT_PATTERN})(?![\\wÄÖÜäöüß])`, 'g');
const DECIMAL_RE = /\b(\d+),(\d+)\b/g;
const DECADE_RE = /\b(\d+)er(-?Jahre[\wÄÖÜäöüß]*)?(?![\wÄÖÜäöüß])/g;
const LETTER_NUM_RE = /(?<![\wÄÖÜäöüß])([A-ZÄÖÜ]{1,2})(\d{1,3})\b/g;
const NUM_LETTER_RE = /\b(\d{1,3})([A-Z])\b/g;
const ORDINAL_WORD_RE = /((?:^|[\s(])(?:[^\s\d]+\s){0,2})?\b(\d{1,3})\.(\s?-\s?|\s+)([A-ZÄÖÜ][\wäöüß]*)/g;
const RANGE_RE = /\b([1-9]\d*)\s?[-–]\s?(\d+)\b/g;
const NEGATIVE_RE = /(^|[\s(])[-−](\d)/g;

export function cardinal(n: number): string {
  if (n < 0) return 'minus ' + cardinal(-n);
  for (const [size, one, many] of LARGE) {
    if (n >= size) {
      const count = Math.floor(n / size);
      const rest = n % size;
      const head = count === 1 ? `eine ${one}` : `${cardinal(count)} ${many}`;
      return head + (rest ? ' ' + cardinal(rest) : '');
    }
  }
  if (n < 20) return ONES[n]!;
  if (n < 100) {
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    return (ones ? (ones === 1 ? 'ein' : ONES[ones]!) + 'und' : '') + TENS[tens]!;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return (hundreds === 1 ? 'ein' : ONES[hundreds]!) + 'hundert' + (rest ? cardinal(rest) : '');
  }
  const thousands = Math.floor(n / 1000);
  const rest = n % 1000;
  return (thousands === 1 ? 'ein' : cardinal(thousands)) + 'tausend' + (rest ? cardinal(rest) : '');
}

export function ordinal(n: number, ending = 'e'): string {
  if (n === 0) return 'nullt' + ending;
  let words = cardinal(n);
  if (n % 100 && n % 100 < 20) {
    for (const [tail, stem] of [['eins', 'ers'], ['drei', 'drit'], ['sieben', 'sieb'], ['acht', 'ach']] as const) {
      if (words.endsWith(tail) && !words.endsWith('dreizehn')) {
        return words.slice(0, -tail.length) + stem + 't' + ending;
      }
    }
    return words + 't' + ending;
  }
  if (words.startsWith('eine ') && (words.endsWith('Million') || words.endsWith('Milliarde'))) {
    words = words.slice(5).toLowerCase();
  }
  return words.replace(/ /g, '') + 'st' + ending;
}

export function year(n: number): string {
  if (n >= 1100 && n <= 1999) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    return cardinal(hundreds) + 'hundert' + (rest ? cardinal(rest) : '');
  }
  return cardinal(n);
}

export function digits(text: string): string {
  return [...text].map((d) => ONES[Number(d)]!).join(' ');
}

function ordinalEnding(before: string, noun: string): string {
  const words = before.trim() ? before.trim().split(/\s+/) : [];
  const last = words.length ? words[words.length - 1]!.toLowerCase() : '';
  if (ORDINAL_EN.has(last)) return 'en';
  if (last === 'der') {
    return words.length > 1 && PREPOSITIONS.has(words[words.length - 2]!.toLowerCase()) ? 'en' : 'e';
  }
  if (ORDINAL_E.has(last)) return 'e';
  if (INDEF_ARTICLES.has(last)) {
    const g = GENDER[noun];
    return g !== 'f' ? STRONG[g ?? 'm'] : 'e';
  }
  const g = GENDER[noun];
  return g ? STRONG[g] : 'e';
}

function dateEnding(before: string): string {
  const words = before.trim() ? before.trim().split(/\s+/) : [];
  const last = words.length ? words[words.length - 1]!.toLowerCase().replace(/,+$/, '') : '';
  if (PREPOSITIONS.has(last)) return 'en';
  return ordinalEnding(before, 'Tag');
}

function spellNumber(text: string, following = ''): string {
  if (text.length > 1 && text.startsWith('0')) return digits(text);
  const n = Number(text);
  if (!Number.isSafeInteger(n) || n >= 10 ** 12) return digits(text);
  const trimmed = following.trim();
  const noun = trimmed ? trimmed.split(' ')[0]!.replace(/[.,;:!?]+$/, '') : '';
  if (n === 1 && isUpperStart(noun)) {
    return GENDER[SINGULAR[noun] ?? noun] === 'f' ? 'eine' : 'ein';
  }
  if (n >= 1100 && n <= 1999 && !(isUpperStart(noun) && noun in GENDER) && !UNIT_VALUES.has(noun)) {
    return year(n);
  }
  return cardinal(n);
}

export function spellDe(input: string): string {
  let text = input.replace(/\u00a0/g, ' ').replace(/\u202f/g, ' ');
  text = text.replace(/(?<=[a-zäöüß])str\./g, 'straße');
  for (const { re, long } of ABBR_RES) {
    text = text.replace(re, (m, offset: number, str: string) => {
      return long + (offset + m.length === str.length && m.endsWith('.') ? '.' : '');
    });
  }
  for (const { re, said } of CODE_RES) {
    text = text.replace(re, said);
  }

  // Dates and times.
  text = text.replace(MONTH_DATE_RE, (_m, beforeRaw: string | undefined, dayStr: string, monthKey: string) => {
    const before = beforeRaw ?? '';
    return before + ordinal(Number(dayStr), dateEnding(before)) + ' ' + MONTHS[MONTH_SHORT[monthKey]! - 1]!;
  });
  text = text.replace(NUMERIC_DATE_RE, (m, beforeRaw: string | undefined, dayStr: string, monthStr: string, yearStr: string | undefined) => {
    const day = Number(dayStr);
    const month = Number(monthStr);
    if (!(day >= 1 && day <= 31 && month >= 1 && month <= 12)) return m;
    const before = beforeRaw ?? '';
    const said = before + ordinal(day, dateEnding(before)) + ' ' + MONTHS[month - 1]!;
    return said + (yearStr ? ' ' + year(Number(yearStr)) : '');
  });
  text = text.replace(CLOCK_RE, (m, hStr: string, mStr: string) => {
    const hours = Number(hStr);
    const minutes = Number(mStr);
    if (hours > 24 || minutes > 59) return m;
    return `${cardinal(hours)} Uhr${minutes ? ` ${cardinal(minutes)}` : ''}`;
  });
  text = text.replace(THOUSANDS_RE, (_m, digitsStr: string) => digitsStr.replace(/\./g, ''));

  // Money with cents, units, decimals.
  text = text.replace(MONEY_RE, (_m, whole: string, cents: string, sym: string) => {
    const unit = UNITS[sym]!;
    const said = spellNumber(whole, unit) + ' ' + unit;
    return said + (cents.replace(/^[0-]+|[0-]+$/g, '') ? ' ' + cardinal(Number(cents)) : '');
  });
  text = text.replace(UNIT_RE, (_m, num: string, sym: string) => {
    const word = UNITS[sym]!;
    return num + ' ' + (num === '1' ? (SINGULAR[word] ?? word) : word);
  });
  text = text.replace(DECIMAL_RE, (_m, whole: string, frac: string) => `${cardinal(Number(whole))} Komma ${digits(frac)}`);

  // Decades, line names, letter-number codes.
  text = text.replace(DECADE_RE, (_m, numStr: string, suffix: string | undefined) => {
    const n = Number(numStr);
    return (n >= 100 ? year(n) : cardinal(n)) + 'er' + (suffix ? suffix.replace(/-/g, ' ') : '');
  });
  text = text.replace(LETTER_NUM_RE, (_m, letters: string, num: string) => `${letters} ${spellNumber(num)}`);
  text = text.replace(NUM_LETTER_RE, (_m, num: string, letter: string) => `${spellNumber(num)} ${letter}`);

  // Ordinals before a capitalised word or hyphen.
  text = text.replace(ORDINAL_WORD_RE, (m, beforeRaw: string | undefined, numStr: string, joint: string, noun: string) => {
    const before = beforeRaw ?? '';
    const n = Number(numStr);
    if (STARTERS.has(noun) && !joint.includes('-')) return m;
    if (joint.replace(/^ +| +$/g, '').startsWith('-')) {
      const word = ordinal(n, 'e');
      return before + word[0]!.toUpperCase() + word.slice(1) + '-' + noun;
    }
    return before + ordinal(n, ordinalEnding(before, noun)) + ' ' + noun;
  });

  // Ranges, negative numbers, symbols.
  text = text.replace(RANGE_RE, (_m, a: string, b: string) => `${a} bis ${b}`);
  text = text.replace(NEGATIVE_RE, '$1minus $2');
  for (const [symbol, word] of SYMBOLS) {
    text = text.replaceAll(symbol, word);
  }

  text = text.replace(/\d+/g, (m, offset: number, str: string) => spellNumber(m, str.slice(offset + m.length, offset + m.length + 40)));
  return text.replace(/\s+/g, ' ').trim();
}
