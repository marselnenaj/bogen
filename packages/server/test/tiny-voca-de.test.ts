import { describe, expect, it } from 'vitest';
import {
  DE_STYLES,
  extractParalinguisticPlaceholders,
  extractStyle,
  fixGermanPronunciation,
  resolveStyle,
} from '../src/speech/tiny-voca-de/expressive.ts';
import {
  DE_SYMBOLS,
  leadInSamples,
  phonemizeDe,
  sentencesDe,
  trimLeadIn,
} from '../src/speech/tiny-voca-de/frontend.ts';
import { respellSync } from '../src/speech/tiny-voca-de/respell.ts';
import { cardinal, ordinal, spellDe } from '../src/speech/tiny-voca-de/spell.ts';

describe('tiny-voca-de v0.2.0 German frontend', () => {
  it('defines the exact 76-symbol German inventory and 12 styles', () => {
    expect(DE_SYMBOLS.length).toBe(76);
    expect(DE_SYMBOLS[0]).toBe('<pad>');
    expect(DE_SYMBOLS[1]).toBe('<bos>');
    expect(DE_SYMBOLS[2]).toBe('<eos>');
    expect(DE_SYMBOLS[62]).toBe('<laugh>');
    expect(DE_SYMBOLS[75]).toBe('<mhm>');
    expect(DE_STYLES.length).toBe(12);
    expect(DE_STYLES[0]).toBe('neutral');
    expect(DE_STYLES[11]).toBe('annoyed');
  });

  it('normalizes German numbers, dates, clock times, money, units, ordinals and codes (spell_de)', () => {
    expect(cardinal(0)).toBe('null');
    expect(cardinal(21)).toBe('einundzwanzig');
    expect(cardinal(1000)).toBe('eintausend');
    expect(ordinal(1, 'e')).toBe('erste');
    expect(ordinal(3, 'en')).toBe('dritten');
    expect(spellDe('am 3. Mai um 14:30 Uhr')).toBe('am dritten Mai um vierzehn Uhr dreißig');
    expect(spellDe('Das kostet 12,50 € pro Person.')).toBe('Das kostet zwölf Euro fünfzig pro Person.');
    expect(spellDe('Im 12. Bezirk fährt die U6 zur 3. Ausfahrt.')).toBe('Im zwölften Bezirk fährt die U sechs zur dritten Ausfahrt.');
    expect(spellDe('Die ÖBB fährt in ca. 3-4 min ab.')).toBe('Die Ö B B fährt in circa drei bis vier Minuten ab.');
    expect(spellDe('1 h und 50 km/h')).toBe('eine Stunde und fünfzig Kilometer pro Stunde');
  });

  it('respells Denglisch, conversational sounds, and st/sp compounds (respell_de)', () => {
    const ipa: Record<string, string> = {
      Bahnsteig: 'b_ˈɑː_n_s_t_aɪ_k',
      Haltestelle: 'h_ˈa_l_t_ə_ʃ_t_ɛ_l_ə',
      Hauptstadt: 'h_ˈaʊ_p_t_s_t_a_t',
      verstanden: 'f_ɛ_ɾ_ʃ_t_ˈa_n_d_ə_n',
    };
    const lookup = (w: string) => ipa[w] ?? '';
    expect(respellSync('Das Meeting wurde gecancelt.', lookup)).toBe('Das Mieting wurde gekänßelt.');
    expect(respellSync('Am Bahnsteig und an der Haltestelle in der Hauptstadt.', lookup)).toBe(
      'Am Bahn-steig und an der Haltestelle in der Haupt-stadt.',
    );
    expect(respellSync('Hmm, haha, das Update ist online!', lookup)).toBe('[[h_m]], Ha-Ha, das Apdeht ist onlain!');
    expect(respellSync('Wir haben das Feature upgedatet und gelauncht.', lookup)).toBe(
      'Wir haben das Fietscher app-gedehtet und [[ɡ_ə_l_ˈɔ_n_ʃ_t]].',
    );
  });

  it('extracts German & English inline styles, filters curated paralinguistics, and applies pronunciation fixes', () => {
    expect(resolveStyle('begeistert')).toBe('excited');
    expect(resolveStyle('freundlich')).toBe('warm');
    expect(resolveStyle('unknown-mood')).toBe('neutral');

    const s1 = extractStyle('[begeistert] [lacht] Das sieht super aus!');
    expect(s1.style).toBe('excited');
    expect(s1.text).toBe('[lacht] Das sieht super aus!');

    const p1 = extractParalinguisticPlaceholders('[lacht] [seufzt] [puh] [ähm] Fertig.');
    expect(p1.tokens).toEqual(['<laugh>', '<relief>', '<uhm>']);
    expect(p1.text).not.toContain('seufzt');

    expect(fixGermanPronunciation('Das API läuft auf der CPU mit JSON und ONNX.')).toContain('A P I');
    expect(fixGermanPronunciation('Das API läuft auf der CPU mit JSON und ONNX.')).toContain('C P U');
    expect(fixGermanPronunciation('Das API läuft auf der CPU mit JSON und ONNX.')).toContain('[[ˈɔ_n_ɪ_k_s]]');
    expect(fixGermanPronunciation('512 Megabyte')).toContain('[[m_ˈeː_ɡ_a_b_ˌaɪ_t]]');
  });

  it('splits German sentences without breaking ordinals/abbreviations and separates short replies', () => {
    expect(sentencesDe('Am 3. Mai um ca. 14 Uhr. Dann geht es los!')).toEqual([
      'Am 3. Mai um ca. 14 Uhr.',
      'Dann geht es los!',
    ]);
    expect(sentencesDe('Mach ich, ich vergrößere die Überschrift.')).toEqual([
      'Mach ich.',
      'ich vergrößere die Überschrift.',
    ]);
    expect(sentencesDe('Mach ich, sobald du willst.')).toEqual(['Mach ich, sobald du willst.']);
  });

  it('trims leading onset silence while keeping 100 ms buffer', () => {
    const rate = 24000;
    const wave = new Float32Array(rate); // 1 second
    // 250 ms silence followed by tone
    const onset = Math.floor(rate * 0.25);
    for (let i = onset; i < wave.length; i++) wave[i] = Math.sin((i * 440 * 2 * Math.PI) / rate) * 0.5;
    const cut = leadInSamples(wave, rate);
    expect(cut).toBe(Math.floor(rate * 0.15)); // 250ms - 100ms kept
    const trimmed = trimLeadIn(wave, rate);
    expect(trimmed.length).toBe(wave.length - cut);
    expect(leadInSamples(new Float32Array(rate), rate)).toBe(0);
  });

  it('phonemizes full German sentences through eSpeak NG WASM with zero unknown phones', async () => {
    const res = await phonemizeDe('[warm] [lacht] Das Meeting am 3. Mai um 14:30 Uhr mit der ÖBB kostet 12,50 €.');
    expect(res.style).toBe('warm');
    expect(res.styleId).toBe(1);
    expect(res.unknown).toEqual([]);
    expect(res.symbols[0]).toBe('<bos>');
    expect(res.symbols[1]).toBe('<laugh>');
    expect(res.symbols.at(-1)).toBe('<eos>');
    expect(res.ids.length).toBe(res.stress.length);
    expect(res.ids.every((id) => id >= 0 && id < 76)).toBe(true);
  });
});
