/**
 * Expressive German speech (port of tiny-voca-de v0.2.0 `expressive_de.py`, Apache-2.0, marselnenaj):
 * 12 conversational styles, 14 paralinguistic vocalizations (curated 3 enabled for inference),
 * inline German/English style & vocalization tag extraction, and rev-3 German pronunciation fixes.
 */

export const DE_STYLES = [
  'neutral',
  'warm',
  'happy',
  'excited',
  'amused',
  'empathetic',
  'sad',
  'surprised',
  'thinking',
  'serious',
  'whisper',
  'annoyed',
] as const;

export type DeStyle = (typeof DE_STYLES)[number];

export const DE_PARALINGUISTICS = [
  '<laugh>',
  '<chuckle>',
  '<giggle>',
  '<sigh>',
  '<relief>',
  '<gasp>',
  '<breath>',
  '<yawn>',
  '<clear_throat>',
  '<groan>',
  '<tsk>',
  '<hm>',
  '<uhm>',
  '<mhm>',
] as const;

export const DE_PARALINGUISTIC_SET = new Set<string>(DE_PARALINGUISTICS);

export const ENABLED_PARALINGUISTICS = new Set<string>(['<laugh>', '<relief>', '<uhm>']);

const PRONUNCIATION_FIXES: [RegExp, string][] = [
  [/\bclever\b/gi, '[[k_l_ˈɛ_v_ɜ]]'],
  [/\bclevere\b/gi, '[[k_l_ˈɛ_v_ə_r_ə]]'],
  [/\bcleverer\b/gi, '[[k_l_ˈɛ_v_ə_r_ɜ]]'],
  [/\bcleveres\b/gi, '[[k_l_ˈɛ_v_ə_r_ə_s]]'],
  [/\bcleveren\b/gi, '[[k_l_ˈɛ_v_ə_r_ə_n]]'],
  [/\bcleverste\b/gi, '[[k_l_ˈɛ_v_ɜ_s_t_ə]]'],
  [/\bbyte\b/gi, '[[b_ˈaɪ_t]]'],
  [/\bbytes\b/gi, '[[b_ˈaɪ_t_s]]'],
  [/\bkilobyte\b/gi, '[[k_ˈiː_l_oː_b_ˌaɪ_t]]'],
  [/\bkilobytes\b/gi, '[[k_ˈiː_l_oː_b_ˌaɪ_t_s]]'],
  [/\bmegabyte\b/gi, '[[m_ˈeː_ɡ_a_b_ˌaɪ_t]]'],
  [/\bmegabytes\b/gi, '[[m_ˈeː_ɡ_a_b_ˌaɪ_t_s]]'],
  [/\bgigabyte\b/gi, '[[ɡ_ˈiː_ɡ_a_b_ˌaɪ_t]]'],
  [/\bgigabytes\b/gi, '[[ɡ_ˈiː_ɡ_a_b_ˌaɪ_t_s]]'],
  [/\bterabyte\b/gi, '[[t_ˈeː_ɾ_a_b_ˌaɪ_t]]'],
  [/\bterabytes\b/gi, '[[t_ˈeː_ɾ_a_b_ˌaɪ_t_s]]'],
  [/\bofflain\b/gi, '[[ˈɔ_f_l_ˌaɪ_n]]'],
  [/\bonlain\b/gi, '[[ˈɔ_n_l_ˌaɪ_n]]'],
  [/\bdamit(?=\s*[?.!,;:]|\s*$)/gi, '[[d_ˈɑː_m_ɪ_t]]'],
  [/\bCPU\b/g, 'C P U'],
  [/\bCPUs\b/g, 'C P Us'],
  [/\bGPU\b/g, 'G P U'],
  [/\bGPUs\b/g, 'G P Us'],
  [/\bNPU\b/g, 'N P U'],
  [/\bAPI\b/g, 'A P I'],
  [/\bAPIs\b/g, 'A P Is'],
  [/\bTTS\b/g, 'T T S'],
  [/\bASR\b/g, 'A S R'],
  [/\bSTT\b/g, 'S T T'],
  [/\bLLM\b/g, 'L L M'],
  [/\bLLMs\b/g, 'L L Ms'],
  [/\bKI\b/g, 'K I'],
  [/\bAI\b/g, '[[eː_ˈaɪ]]'],
  [/\bURL\b/g, 'U R L'],
  [/\bURLs\b/g, 'U R Ls'],
  [/\bSSD\b/g, 'S S D'],
  [/\bHDD\b/g, 'H D D'],
  [/\bSSH\b/g, 'S S H'],
  [/\bVPN\b/g, 'V P N'],
  [/\bSQL\b/g, 'S Q L'],
  [/\bSDK\b/g, 'S D K'],
  [/\bCLI\b/g, 'C L I'],
  [/\bHTML\b/g, 'H T M L'],
  [/\bCSS\b/g, 'C S S'],
  [/\bHTTP\b/g, 'H T T P'],
  [/\bHTTPS\b/g, 'H T T P S'],
  [/\bUI\b/g, 'U I'],
  [/\bUX\b/g, 'U X'],
  [/\bIP\b/g, 'I P'],
  [/\bIT\b/g, 'I T'],
  [/\bID\b/g, 'I D'],
  [/\bOS\b/g, 'O S'],
  [/\bQR\b/g, 'Q R'],
  [/\bVAD\b/g, 'V A D'],
  [/\bPCM\b/g, 'P C M'],
  [/\bRTF\b/g, 'R T F'],
  [/\bONNX\b/gi, '[[ˈɔ_n_ɪ_k_s]]'],
  [/\bJSON\b/g, '[[d_ʃ_ˈeː_s_ə_n]]'],
];

export function fixGermanPronunciation(input: string): string {
  let text = input;
  for (const [pat, repl] of PRONUNCIATION_FIXES) {
    text = text.replace(pat, repl);
  }
  return text;
}

export const STYLE_ALIASES: Record<string, DeStyle> = {
  neutral: 'neutral', normal: 'neutral',
  warm: 'warm', freundlich: 'warm', herzlich: 'warm',
  happy: 'happy', fröhlich: 'happy', froehlich: 'happy', 'gut gelaunt': 'happy',
  excited: 'excited', begeistert: 'excited', aufgeregt: 'excited', enthusiastisch: 'excited',
  amused: 'amused', amüsiert: 'amused', amuesiert: 'amused', schmunzelnd: 'amused', ironisch: 'amused',
  empathetic: 'empathetic', mitfühlend: 'empathetic', mitfuehlend: 'empathetic', sanft: 'empathetic', einfühlsam: 'empathetic', tröstend: 'empathetic',
  sad: 'sad', traurig: 'sad', enttäuscht: 'sad', bedrückt: 'sad',
  surprised: 'surprised', überrascht: 'surprised', ueberrascht: 'surprised', erstaunt: 'surprised',
  thinking: 'thinking', nachdenklich: 'thinking', überlegend: 'thinking', zögernd: 'thinking',
  serious: 'serious', ernst: 'serious', ernsthaft: 'serious', bestimmt: 'serious', fokussiert: 'serious',
  whisper: 'whisper', flüstert: 'whisper', fluestert: 'whisper', flüsternd: 'whisper', leise: 'whisper', vertraulich: 'whisper',
  annoyed: 'annoyed', genervt: 'annoyed', ungeduldig: 'annoyed', gereizt: 'annoyed',
};

export const PARALINGUISTIC_ALIASES: Record<string, string> = {
  laugh: '<laugh>', laughs: '<laugh>', lacht: '<laugh>', lachen: '<laugh>', lachend: '<laugh>',
  chuckle: '<chuckle>', chuckles: '<chuckle>', kichert: '<chuckle>', schmunzelt: '<chuckle>',
  giggle: '<giggle>', giggles: '<giggle>', auflacht: '<giggle>', kichernd: '<giggle>',
  sigh: '<sigh>', sighs: '<sigh>', seufzt: '<sigh>', seufzer: '<sigh>', seufzend: '<sigh>',
  relief: '<relief>', puh: '<relief>', erleichtert: '<relief>', 'atmet aus': '<relief>',
  gasp: '<gasp>', gasps: '<gasp>', keucht: '<gasp>', erschrickt: '<gasp>', 'schnappt nach luft': '<gasp>',
  breath: '<breath>', inhale: '<breath>', atmet: '<breath>', 'atmet ein': '<breath>', 'hol luft': '<breath>',
  yawn: '<yawn>', yawns: '<yawn>', gähnt: '<yawn>', gaehnt: '<yawn>',
  clear_throat: '<clear_throat>', 'clear throat': '<clear_throat>', 'clears throat': '<clear_throat>',
  'räuspert sich': '<clear_throat>', 'raeuspert sich': '<clear_throat>', räuspern: '<clear_throat>',
  groan: '<groan>', groans: '<groan>', stöhnt: '<groan>', stoehnt: '<groan>', ächzt: '<groan>',
  tsk: '<tsk>', tztz: '<tsk>', tsktsk: '<tsk>', tut: '<tsk>', schnalzt: '<tsk>', 'zunge schnalzen': '<tsk>',
  hm: '<hm>', hmm: '<hm>', hmmm: '<hm>',
  uhm: '<uhm>', um: '<uhm>', äh: '<uhm>', ähm: '<uhm>', aehm: '<uhm>', öhm: '<uhm>',
  mhm: '<mhm>', mmh: '<mhm>', mhmm: '<mhm>',
};

const TAG_RE = /(<([A-Za-z_]+)>|\[([^\[\]]{1,32})\]|\(([^()]{1,32})\))/g;

export function resolveStyle(name: string | undefined, available: readonly string[] = DE_STYLES): string {
  if (!name) return available[0] ?? 'neutral';
  const key = name.trim().toLowerCase();
  const canonical = STYLE_ALIASES[key] ?? key;
  if (!available.includes(canonical)) return available[0] ?? 'neutral';
  return canonical;
}

export function extractStyle(text: string, defaultStyle = 'neutral', available: readonly string[] = DE_STYLES): { style: string; text: string } {
  let style = resolveStyle(defaultStyle, available);
  if (!available.length) return { style, text };
  const cleaned = text.replace(TAG_RE, (full, _g1, g2?: string, g3?: string, g4?: string) => {
    const raw = (g2 ?? g3 ?? g4 ?? '').trim().toLowerCase();
    if (raw in PARALINGUISTIC_ALIASES) return full;
    const mapped = STYLE_ALIASES[raw];
    if (mapped && available.includes(mapped)) {
      style = mapped;
      return ' ';
    }
    return full;
  });
  return { style, text: cleaned.replace(/\s+/g, ' ').trim() };
}

export function extractParalinguisticPlaceholders(
  text: string,
  enabled: ReadonlySet<string> | null = ENABLED_PARALINGUISTICS,
): { text: string; tokens: string[] } {
  const found: string[] = [];
  const replaced = text.replace(TAG_RE, (full, _g1, g2?: string, g3?: string, g4?: string) => {
    const raw = (g2 ?? g3 ?? g4 ?? '').trim().toLowerCase();
    const token = PARALINGUISTIC_ALIASES[raw];
    if (!token) return full;
    if (enabled !== null && !enabled.has(token)) return ' ';
    const idx = found.length;
    found.push(token);
    return ` \ue003${idx}\ue004 `;
  });
  return { text: replaced, tokens: found };
}
