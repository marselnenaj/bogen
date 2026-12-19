import { DENGLISCH_LEXICON } from './data.ts';

/**
 * German respeller (port of tiny-voca-de v0.2.0 `respell_de.py`, Apache-2.0, marselnenaj):
 * 1. Conversational sounds (`Hmm`, `Mhm`, `Haha`, `Hey`, ...)
 * 2. Denglisch / English stems with German inflections, ge- participles, and final devoicing
 * 3. German `st`/`sp` compound splitting when eSpeak NG omits `ʃ` at the boundary
 */

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isUpperStart(s: string): boolean {
  if (!s) return false;
  const c = s[0]!;
  return c !== c.toLowerCase() && c === c.toUpperCase();
}

// --- 1. Compounds -----------------------------------------------------------

const SECOND_PARTS = [
  'stadt', 'städt', 'stätte', 'station', 'stationen', 'stelle', 'stellen', 'stellung', 'steig', 'steige', 'steigen', 'stein', 'steine', 'straße', 'straßen',
  'strecke', 'strecken', 'stück', 'stücke', 'stunde', 'stunden', 'stuhl', 'stühle', 'stoff', 'stoffe', 'strom', 'ströme', 'stamm', 'stimme', 'stimmen', 'stimmt',
  'stimmung', 'stand', 'stände', 'stall', 'ställe', 'stern', 'sterne', 'stich', 'stiche', 'stift', 'stifte', 'stock', 'stöcke', 'stopp', 'start', 'starts',
  'stil', 'stile', 'stiel', 'stiefel', 'stube', 'stuben', 'stufe', 'stufen', 'sturm', 'stürme', 'stütze', 'steuer', 'stecker', 'stempel', 'stellung', 'stube',
  'straf', 'strand', 'strände', 'strauß', 'streik', 'streit', 'strich', 'striche', 'strumpf', 'stab', 'stäbe', 'stahl', 'stange', 'stangen', 'staub',
  'speicher', 'speise', 'speisen', 'spiel', 'spiele', 'spielen', 'spieler', 'spitze', 'spitzen', 'spur', 'spuren', 'sport', 'spange', 'spalte',
  'sprache', 'sprachen', 'sprung', 'sprünge', 'spruch', 'sprüche', 'spritze', 'spiegel', 'spinne', 'spende', 'spenden', 'spaß',
].sort((a, b) => b.length - a.length);

const NOT_COMPOUNDS = new Set([
  'fenster', 'schwester', 'schwestern', 'gestern', 'ostern', 'finster', 'finsternis', 'polster', 'polstern', 'muster', 'monster', 'kloster',
  'meister', 'meisterin', 'priester', 'orchester', 'register', 'semester', 'inserat', 'transport', 'transporte', 'transportiert',
  'transportieren', 'respekt', 'prospekt', 'aspekt', 'inspektor', 'inspektion', 'perspektive', 'spektakel', 'kosten', 'osten', 'westen',
  'küste', 'küsten', 'liste', 'listen', 'kiste', 'kisten', 'weste', 'westen', 'geste', 'gesten', 'feste', 'festen', 'pflaster', 'laster', 'lastern',
  'hamster', 'ministerium', 'minister', 'kanister', 'zisterne', 'cisterne', 'laterne', 'western', 'ester', 'hipster',
]);

const NOT_INSIDE = [
  'fenster', 'gestern', 'finster', 'flüster', 'geister', 'meister', 'schwester', 'polster', 'muster',
  'monster', 'kloster', 'ostern', 'sportal', 'stabelle', 'installier', 'estern', 'ister', 'aster',
  'transport', 'kristall',
];

const SECOND_ALT = SECOND_PARTS.join('|');
const COMPOUND_RE = new RegExp(`(?<![\\wÄÖÜäöüß])([A-ZÄÖÜa-zäöüß][a-zäöüß]{2,}?)(${SECOND_ALT})([a-zäöüß]*)(?![\\wÄÖÜäöüß])`, 'g');
const SCH_RE = /ʃ_?[tp]/g;

export function compoundsSync(text: string, ipa: (word: string) => string): string {
  return text.replace(COMPOUND_RE, (word, first: string, second: string, rest: string) => {
    const lower = word.toLowerCase();
    if (NOT_COMPOUNDS.has(lower) || NOT_INSIDE.some((piece) => lower.includes(piece))) return word;
    const expected = 1 + (lower.startsWith('st') || lower.startsWith('sp') ? 1 : 0);
    const matches = ipa(word).match(SCH_RE);
    if ((matches?.length ?? 0) >= expected) return word;
    return `${first}-${second}${rest}`;
  });
}

export async function compoundsAsync(text: string, ipaMany: (words: string[]) => Promise<string[]>): Promise<string> {
  const candidates: string[] = [];
  const seen = new Set<string>();
  for (const m of text.matchAll(COMPOUND_RE)) {
    const word = m[0]!;
    const lower = word.toLowerCase();
    if (NOT_COMPOUNDS.has(lower) || NOT_INSIDE.some((piece) => lower.includes(piece))) continue;
    if (!seen.has(word)) {
      seen.add(word);
      candidates.push(word);
    }
  }
  if (!candidates.length) return text;
  const ipas = await ipaMany(candidates);
  const byWord = new Map(candidates.map((w, i) => [w, ipas[i] ?? '']));
  return compoundsSync(text, (w) => byWord.get(w) ?? '');
}

// --- 2. Denglisch -----------------------------------------------------------

const HAND_DENGLISCH: Record<string, string> = {
  // work, tech
  meeting: 'mieting', ticket: 'tikket', slide: 'slaid', bug: 'bagg', bugfix: 'baggfix',
  release: 'rilies', account: 'äkaunt', weekend: 'wiekend', chat: 'tschätt', workshop: 'wörkschopp',
  pitch: 'pitsch', sprint: '[[s_p_ɾ_ˈɪ_n_t]]', deadline: 'dedlain', cancel: 'känßel', dashboard: 'däschbohrd',
  startup: '[[s_t_ˈɑː_ɾ_t_a_p]]', standup: '[[s_t_ˈɛ_n_d_a_p]]', onboarding: 'onbohrding', review: 'riwju',
  office: 'offis', remote: 'rimoht', workout: 'wörkaut', workflow: 'wörkfloh', headset: 'hedset',
  'follow-up': 'folloh-app', followup: 'folloh-app', design: 'disain', designer: 'disainer',
  'check-in': 'tscheck-in', checkin: 'tscheck-in', check: 'tscheck', button: 'batten',
  teamlead: 'tiemlied', team: 'tiem', 'go-live': 'goh-laif', feature: 'fietscher',
  marketing: 'markketing', layout: 'lehaut', highlight: 'hailait', offline: 'offlain',
  online: 'onlain', roadmap: 'rohdmäpp', fail: 'fehl', source: 'ßohrs', recruiter: 'rikruhter',
  event: 'iwent', developer: 'diwelopper', delivery: 'diliweri', brainstorming: 'brehnßtohrming',
  plugin: 'plaggin', mindset: 'maindset', upload: 'applohd', download: 'daunlohd', screen: '[[s_k_ɾ_ˈiː_n]]',
  screenshot: '[[s_k_ɾ_ˈiː_n_ʃ_ɔ_t]]', backend: 'bäckend', frontend: 'frantend', deploy: 'diploi',
  login: 'loggin', logout: 'loggaut', performance: 'perfohrmens', homepage: 'hohmpehtsch',
  cache: 'käsch', update: 'apdeht', commit: '[[k_ɔ_m_ˈɪ_t]]', code: 'kohd', call: 'kohl',
  feedback: 'fiedbäck', request: 'rikwest', merge: 'mörtsch', debug: 'dibagg', track: 'träck',
  tracking: 'träcking', stream: '[[s_t_ɾ_ˈiː_m]]', livestream: 'laifßtriem', streaming: '[[s_t_ɾ_ˈiː_m_ɪ_ŋ]]',
  scroll: '[[s_k_ɾ_ˈɔ_l]]', post: 'pohst', like: 'laik', google: 'gugel', googel: 'gugel',
  forward: 'fohrwörd', date: 'deht', manage: 'mänätsch', manager: 'mänätscher',
  management: 'mänätschment', branch: 'bräntsch', prompt: 'prompt', tool: 'tuhl', tab: 'täbb',
  router: 'rauter', benchmark: 'bentschmark', case: 'kehs', practice: 'präktis', planning: 'plänning',
  note: 'noht', font: 'font', store: '[[s_t_ˈoː_ɾ]]', story: '[[s_t_ˈɔ_r_iː]]', stories: '[[s_t_ˈɔ_r_iː_s]]', user: 'juhser',
  app: 'äpp', laptop: 'läpptopp', email: 'iemehl', 'e-mail': 'ie-mehl', mail: 'mehl',
  server: 'ßörwer', cloud: 'klaud', website: 'webbsait', link: 'link', 'team-chat': 'tiem-tschätt',
  go: 'goh', down: 'daun', bluetooth: 'bluhtuhs', investor: 'inwestor', influencer: 'influenser', follower: 'folloher', gaming: 'gehming',
  game: 'gehm', changer: 'tschehndscher', smartphone: '[[s_m_ˈɑː_ɾ_t_f_oː_n]]', playlist: 'plehlist',
  headphones: 'hedfohns', support: 'ßapport', service: 'ßörwis', boarding: 'bohrding',
  // everyday
  happy: 'häppi', gym: 'dschimm', chill: 'tschill', song: 'ßong', 'kick-off': 'kick-off',
  jogg: 'dschogg', hype: 'haip', coffee: 'koffi', nice: 'nais', feeling: 'fieling',
  burger: 'börger', comeback: 'kammbäck', food: 'fuhd', key: 'kie', easy: 'iesi', style: '[[s_t_ˈaɪ_l]]',
  lifestyle: 'laifßtail', roadtrip: 'rohdtripp', brunch: 'brantsch', birthday: 'börsdeh',
  babysitter: 'behbisitter', babysitt: 'behbisitt', 'take-away': 'tehk-eweh', smoothie: '[[s_m_ˈuː_s_iː]]',
  open: 'ohpen', 'make-up': 'mehk-app', cookie: 'kukki', cookies: 'kukkis', best: 'best',
  selfie: 'ßelfi', shopping: 'schopping', lounge: 'launsch', backpacking: 'bäckpäcking',
  backpack: 'bäckpäck', spa: '[[s_p_ˈɑː]]', fair: 'fähr', wellness: '[[v_ˈɛ_l_n_ə_s]]', gefixed: 'gefixt',
  timeout: '[[t_ˈaɪ_m_aʊ_t]]', darknet: '[[d_ˈɑː_ɾ_k_n_ɛ_t]]', flatrate: '[[f_l_ˈɛ_t_ɾ_eː_t]]', fitness: '[[f_ˈɪ_t_n_ə_s]]',
  jeans: 'dschiens', deal: 'diel', sale: 'ßehl', 'work-life-balance': 'wörk-laif-bällens',
  work: 'wörk', life: 'laif', balance: 'bällens', wow: 'wau', cool: 'kuhl', sorry: 'ßorri',
  okay: 'ohkeh', party: 'pahrti', job: 'dschopp',
  jobs: 'dschopps', fan: 'fänn', fans: 'fänns', star: '[[s_t_ˈɑː_ɾ]]', stars: '[[s_t_ˈɑː_ɾ_s]]',
  shop: 'schopp', show: 'schoh', shoppen: 'schoppen', home: 'hohm', releases: 'riliesis',
  practices: 'präktisis', lounges: 'launschis', interview: 'interwju', message: 'messitsch',
  night: 'nait', time: 'taim', coach: 'kohtsch', outfit: 'autfit', veggie: 'wetschi', save: 'ßehw',
  social: 'ßohschel',
  // phrase-only English words
  you: 'juh', to: 'tuh', my: 'mai', way: 'weh', enough: 'inaff', thank: 'ßänk', thanks: 'ßänks',
  let: 'lett', "let's": 'letts', use: 'juhs', the: 'de', and: 'änd', of: 'off', for: 'fohr',
  course: 'kohrs', 'of-course': 'off-kohrs', yes: 'jess', no: 'noh', please: 'plies', on: 'onn',
};

const DENGLISCH: Record<string, string> = { ...HAND_DENGLISCH };
for (const [word, said] of Object.entries(DENGLISCH_LEXICON)) {
  if (!(word in DENGLISCH)) DENGLISCH[word] = `[[${said}]]`;
}

const PHRASE_ONLY = new Set([
  'you', 'to', 'my', 'way', 'the', 'and', 'of', 'for', 'no', 'use', 'let', "let's", 'yes', 'please',
  'enough', 'thank', 'thanks', 'course', 'go', 'down', 'best', 'open', 'fair', 'deal', 'show', 'font',
  'prompt', 'note', 'on', 'tool', 'date', 'spa', 'star', 'stars', 'fan', 'fans', 'link', 'case', 'shop',
]);

const GERMAN_WORDS = new Set([
  'daten', 'posten', 'postens', 'noten', 'start', 'starts', 'starten', 'startet', 'starte', 'not',
  'tot', 'tote', 'toten', 'fort', 'ofen', 'links', 'beste', 'besten', 'bester', 'bestes', 'linke',
  'linken', 'fans', 'shows', 'tools', 'fairer', 'faire', 'fairen', 'dealer', 'noter', 'gestartet',
  'anderen', 'ander', 'andere', 'mein', 'use', 'gebot', 'geboten', 'gelinkt', 'post',
  'branche', 'branchen', 'tablett', 'tabletts', 'tablette', 'tabletten', 'beate', 'heroin',
  'raps', 'pythons', 'eventuell', 'eventuelle', 'eventuellen', 'eventueller', 'eventuelles', 'letter', 'lettern', 'rappe', 'rappen',
]);

const ENDINGS = [
  '', 's', 'e', 'en', 'n', 't', 'd', 'et', 'st', 'est', 'te', 'ten', 'er', 'ers', 'ern', 'in', 'innen',
  'ing', 'ings', 'es', 'em', 'ed', 'tes', 'tem', 'ter', 'erin', 'erinnen',
];

const ENDING_PHONEMES: Record<string, string> = {
  '': '', s: 's', e: 'ə', en: 'ə_n', n: 'n', t: 't', d: 't', et: 'ə_t', st: 's_t',
  est: 'ə_s_t', te: 't_ə', ten: 't_ə_n', er: 'ɜ', ers: 'ɜ_s', ern: 'ɜ_n', in: 'ə_r_ɪ_n',
  innen: 'ə_r_ɪ_n_ə_n', ing: 'ɪ_ŋ', ings: 'ɪ_ŋ_s', es: 'ə_s', em: 'ə_m',
  tes: 't_ə_s', tem: 't_ə_m', ter: 't_ɜ', erin: 'ə_r_ɪ_n', erinnen: 'ə_r_ɪ_n_ə_n',
};

const PARTICIPLE_ONLY = new Set(['tes', 'tem', 'ter']);
const WORD_RE = /[A-Za-zÄÖÜäöüß']+(?:-[A-Za-zÄÖÜäöüß']+)*/g;
const STEMS = Object.keys(DENGLISCH).filter((s) => !s.endsWith('-')).sort((a, b) => b.length - a.length);
const STEMS_ALT = STEMS.map(escapeRe).join('|');
const ENDINGS_ALT = ENDINGS.filter(Boolean).join('|');
const STEM_RE = new RegExp(`^(ge)?(${STEMS_ALT})(${ENDINGS_ALT})?$`, 'i');

const SILENT_E: Record<string, string> = {};
for (const s of STEMS) {
  if (s.endsWith('e') && s.length > 3) SILENT_E[s.slice(0, -1)] = s;
}
const SILENT_E_RE = new RegExp(
  `^ge(${Object.keys(SILENT_E).sort((a, b) => b.length - a.length).map(escapeRe).join('|')})(t|st|te|ten)$`,
  'i',
);
const DOUBLED_RE = new RegExp(`^(ge)?(${STEMS_ALT})([bdgkmnpt])(en|et|est|t|st|te|ten|er|ern|e)$`, 'i');
const HEADS = [
  'streaming', 'cocktail', 'fitness', 'wellness', 'online', 'server', 'stream', 'screen', 'cloud', 'party',
  'baby', 'spam', 'team', 'chat',
];
const DENGLISCH_COMPOUND_RE = new RegExp(`^(${HEADS.join('|')})([a-zäöüß]{4,})$`, 'i');
const PARTICLE_RE = new RegExp(`^(up|down|ein|aus|an|ab)ge(${STEMS_ALT})(t|et|d)$`, 'i');

const DEVOICED: Record<string, string> = { b: 'p', d: 't', ɡ: 'k', z: 's', v: 'f' };
const VOICELESS = new Set(['p', 't', 'k', 'f', 's', 'ʃ', 'ç', 'x', 'h', 'ts', 'pf']);

function keepCase(oldWord: string, newWord: string): string {
  if (!isUpperStart(oldWord) || newWord.startsWith('ß') || newWord.startsWith('[')) return newWord;
  return newWord[0]!.toUpperCase() + newWord.slice(1);
}

function englishNeighbour(words: string[], i: number): boolean {
  for (const j of [i - 1, i + 1]) {
    if (j >= 0 && j < words.length) {
      const lower = words[j]!.toLowerCase();
      if (lower in DENGLISCH && !GERMAN_WORDS.has(lower)) return true;
    }
  }
  return false;
}

function stripStress(u: string): string {
  return u.replace(/^[ˈˌ]+/, '');
}

function devoice(units: string[]): string[] {
  const out = [...units];
  for (let i = out.length - 1; i >= 0; i--) {
    const core = stripStress(out[i]!);
    const after = i + 1 < out.length ? stripStress(out[i + 1]!) : null;
    if (core === 'd' && after === 'ʃ' && i + 2 < out.length) continue;
    if (core in DEVOICED && (after === null || VOICELESS.has(after))) {
      out[i] = out[i]!.slice(0, out[i]!.length - core.length) + DEVOICED[core]!;
    }
  }
  return out.filter((u, i) => i === 0 || !(stripStress(u) === stripStress(out[i - 1]!) && VOICELESS.has(u)));
}

function phonemes(said: string, stem: string, endingIn: string, ge: boolean, englishPast = false): string {
  let units = said.slice(2, -2).split('_');
  const last = stripStress(units[units.length - 1]!);
  let ending = endingIn;
  if (
    stem.endsWith('e') &&
    !englishPast &&
    (ending === 'n' || ((ending === 't' || ending === 'st' || ending === 'te' || ending === 'ten') && (last === 't' || last === 'd')))
  ) {
    ending = 'e' + ending;
  }
  let tail = (ENDING_PHONEMES[ending] ?? '').split('_').filter(Boolean);
  if (ending.length > 1 && ending[0] === stem[stem.length - 1] && !'aeiou'.includes(ending[0]!)) {
    tail = tail.slice(1);
  }
  if (last === 'ɜ' && tail[0] === 'ə') {
    if (tail[1] === 'r') units = units.slice(0, -1);
    else tail = tail.slice(1);
  }
  const combined = [...(ge ? ['ɡ', 'ə'] : []), ...units, ...tail];
  return `[[${devoice(combined).join('_')}]]`;
}

function denglischPart(partIn: string, englishContext: boolean): string {
  let part = partIn;
  const lower = part.toLowerCase();
  const d = DOUBLED_RE.exec(part);
  if (d && d[3]!.toLowerCase() === d[2]!.slice(-1).toLowerCase() && !STEM_RE.test(part) && !GERMAN_WORDS.has(lower)) {
    const start3 = (d[1]?.length ?? 0) + d[2]!.length;
    part = part.slice(0, start3) + part.slice(start3 + d[3]!.length);
  }
  const c = DENGLISCH_COMPOUND_RE.exec(part);
  if (c && !(lower in DENGLISCH) && !GERMAN_WORDS.has(lower) && !STEM_RE.test(part)) {
    let head = DENGLISCH[c[1]!.toLowerCase()]!;
    head = head.startsWith('[[') ? head : keepCase(part, head);
    return `${head}-${denglischPart(c[2]!, false)}`;
  }
  const pm = PARTICLE_RE.exec(part);
  if (pm) {
    const pLow = pm[1]!.toLowerCase();
    const particle = pLow === 'up' ? 'app' : pLow === 'down' ? 'daun' : pLow;
    const stem = pm[2]!.toLowerCase();
    const said = DENGLISCH[stem]!;
    if (said.startsWith('[[')) {
      return `${keepCase(part, particle)}-${phonemes(said, stem, pm[3]!.toLowerCase(), true)}`;
    }
    const ending = stem.endsWith('e') && !said.endsWith('e') ? 'et' : pm[3]!.toLowerCase();
    return keepCase(part, `${particle}-ge${said}${ending}`);
  }
  const m = STEM_RE.exec(part);
  if (!m) {
    const e = SILENT_E_RE.exec(part);
    if (!e || GERMAN_WORDS.has(part.toLowerCase())) return part;
    const stem = SILENT_E[e[1]!.toLowerCase()]!;
    const ending = e[2]!.toLowerCase();
    const said = DENGLISCH[stem]!;
    if (said.startsWith('[[')) return phonemes(said, stem, ending, true, true);
    return keepCase(part, `ge${said}${ending}`);
  }
  const ge = m[1] ?? '';
  const stem = m[2]!.toLowerCase();
  let ending = (m[3] ?? '').toLowerCase();
  if (GERMAN_WORDS.has(part.toLowerCase())) return part;
  if (PHRASE_ONLY.has(stem) && (ge || ending || !englishContext)) return part;
  if ((ge && !ending) || (PARTICIPLE_ONLY.has(ending) && !ge)) return part;
  const said = DENGLISCH[stem]!;
  const englishPast = ending === 'd' || ending === 'ed';
  if (englishPast) {
    ending = /[td]\]*$/.test(said) ? 'et' : 't';
  }
  if (said.startsWith('[[')) return phonemes(said, stem, ending, Boolean(ge), englishPast);
  if (stem.endsWith('e') && !said.endsWith('e') && (ending === 'n' || ending === 't' || ending === 'st' || ending === 'te' || ending === 'ten') && !englishPast) {
    ending = 'e' + ending;
  }
  return keepCase(part, `${ge.toLowerCase()}${said}${ending}`.replace(/(.)\1\1/g, '$1$1'));
}

export function denglisch(text: string): string {
  const matches = [...text.matchAll(WORD_RE)];
  const words = matches.map((m) => m[0]!);
  const out: string[] = [];
  let last = 0;
  for (let index = 0; index < matches.length; index++) {
    const m = matches[index]!;
    const word = m[0]!;
    const lower = word.toLowerCase();
    const plural = !(lower in DENGLISCH) && lower.endsWith('s') && lower.slice(0, -1) in DENGLISCH;
    let replacement: string;
    if (lower.includes('-') && (lower in DENGLISCH || plural)) {
      let said = plural ? DENGLISCH[lower.slice(0, -1)]! : DENGLISCH[lower]!;
      if (plural) {
        said = said.startsWith('[[') ? `${said.slice(0, -2)}_s]]` : `${said}s`;
      }
      replacement = said.startsWith('[[') ? `[[${devoice(said.slice(2, -2).split('_')).join('_')}]]` : keepCase(word, said);
    } else {
      const parts = word.split('-');
      const english = englishNeighbour(words, index);
      replacement = parts.map((p) => denglischPart(p, english || parts.length > 1)).join('-');
    }
    out.push(text.slice(last, m.index!) + replacement);
    last = m.index! + word.length;
  }
  return out.join('') + text.slice(last);
}

// --- 3. Conversational sounds -----------------------------------------------

const INTERJECTIONS: [string, string | null][] = [
  ['h+m+', '[[h_m]]'], ['m+h+m+', '[[m_h_m]]'], ['p+f+', '[[p_f]]'], ['p+s+t+', '[[p_s_t]]'], ['p+s+', '[[p_s]]'],
  ['(?:ha){2,}h?', null], ['(?:hi){2,}h?', null], ['(?:he){2,}h?', null], ['(?:ho){2,}h?', null],
  ['juhu', 'Ju-hu'], ['aha', 'A-ha'], ['oha', 'O-ha'], ['ups', 'Upps'], ['hey', 'Hej'],
];
const LAUGH: Record<string, string> = { ha: 'Ha', hi: 'Hie', he: 'He', ho: 'Ho' };
const INTERJECTION_RES = INTERJECTIONS.map(([pattern, said]) => ({
  re: new RegExp(`(?<![\\wÄÖÜäöüß-])${pattern}(?![\\wÄÖÜäöüß-])`, 'gi'),
  said,
}));

export function sounds(input: string): string {
  let text = input;
  for (const { re, said } of INTERJECTION_RES) {
    if (said === null) {
      text = text.replace(re, (m) => {
        const word = m.toLowerCase().replace(/h+$/, '');
        return Array.from({ length: Math.floor(word.length / 2) }, () => LAUGH[word.slice(0, 2)]!).join('-');
      });
    } else {
      text = text.replace(re, said);
    }
  }
  return text;
}

export function respellSync(text: string, ipa: (word: string) => string): string {
  const step = denglisch(sounds(text)).replace(/\]\]-\[\[/g, '_');
  return compoundsSync(step, ipa);
}

export async function respellAsync(text: string, ipaMany: (words: string[]) => Promise<string[]>): Promise<string> {
  const step = denglisch(sounds(text)).replace(/\]\]-\[\[/g, '_');
  return compoundsAsync(step, ipaMany);
}
