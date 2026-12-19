import { describe, expect, it } from 'vitest';
import { BogenDoc } from '../src/doc.ts';
import { sanitizeSvgMarkup } from '../src/html-import.ts';
import { acceptProposal, createProposals } from '../src/proposals.ts';
import { acceptRevision, saveRevision } from '../src/revisions.ts';
import { CallBrain, type BrainSinks } from '../src/call-brain.ts';

describe('SVG sanitizer hardening', () => {
  it('blocks mixed-case SMIL attributeName targeting href or event attributes', () => {
    const dirty = '<svg xmlns="http://www.w3.org/2000/svg"><a href="#ok"><animate ATTRIBUTENAME="href" to="javascript:alert(1)"/><rect width="10" height="10"/></a></svg>';
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toMatch(/animate/i);
    expect(clean).not.toMatch(/javascript/i);
    expect(clean).toContain('<rect');
  });

  it('blocks ASCII control-character obfuscated javascript: URLs', () => {
    const dirty = '<svg xmlns="http://www.w3.org/2000/svg"><a href="java\tscript:alert(1)"><rect width="10" height="10"/></a></svg>';
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).not.toMatch(/href=/i);
    expect(clean).not.toMatch(/script/i);
  });

  it('blocks interleaved-tag and CSS-escape @import injection inside SVG <style>', () => {
    const splitTag = '<svg xmlns="http://www.w3.org/2000/svg"><style>@<g/>import url(https://evil.example/a.css);</style><rect width="10" height="10"/></svg>';
    expect(sanitizeSvgMarkup(splitTag)).not.toMatch(/@import|evil\.example/i);

    const hexEscape = '<svg xmlns="http://www.w3.org/2000/svg"><style>@\\69mport url(https://evil.example/b.css);</style><rect width="10" height="10"/></svg>';
    expect(sanitizeSvgMarkup(hexEscape)).not.toMatch(/69mport|evil\.example/i);

    const externalUrl = '<svg xmlns="http://www.w3.org/2000/svg"><style>rect { fill: url(https://evil.example/c.svg#x); }</style></svg>';
    expect(sanitizeSvgMarkup(externalUrl)).not.toMatch(/evil\.example/i);

    // Local fragment references and plain styles still work.
    const safeStyle = '<svg xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="g"/></defs><style>rect { fill: url(#g); opacity: 0.9; }</style><rect width="10" height="10"/></svg>';
    const cleanSafe = sanitizeSvgMarkup(safeStyle);
    expect(cleanSafe).toContain('url(#g)');
    expect(cleanSafe).toContain('opacity: 0.9');
  });
});

describe('proposals & revisions integrity', () => {
  it('preserves span-only rich-text edits when accepting a proposal', () => {
    const doc = new BogenDoc();
    doc.ensureFirstPage();
    const page = doc.getPages()[0]!.id;
    const board = doc.insert(page, { type: 'frame', name: 'Board', artboard: true, style: { width: '400px', height: '300px' } });
    const txt = doc.insert(board, { type: 'text', name: 'Title', text: 'Hello world', style: { fontSize: '24px' } });
    const [propId] = createProposals(doc, board, { by: 'tester' });
    const copyTxt = doc.getChildren(propId!)[0]!;
    doc.formatText(copyTxt.id, 0, 5, { fontWeight: '700' });
    acceptProposal(doc, propId!);
    const updated = doc.getNode(txt)!;
    expect(updated.text).toBe('Hello world');
    expect(updated.spans).toEqual([{ start: 0, end: 5, style: { fontWeight: '700' } }]);
    doc.y.destroy();
  });

  it('keeps parent-child links when both deleted-in-original parent and child resolve to proposal', () => {
    const doc = new BogenDoc();
    doc.ensureFirstPage();
    const page = doc.getPages()[0]!.id;
    const board = doc.insert(page, { type: 'frame', name: 'Board', artboard: true, style: { width: '400px', height: '300px' } });
    const group = doc.insert(board, { type: 'frame', name: 'Group', style: {} });
    const child = doc.insert(group, { type: 'text', name: 'Label', text: 'Hi', style: {} });
    const [propId] = createProposals(doc, board, { by: 'tester' });
    const copyGroup = doc.getChildren(propId!)[0]!;
    const copyChild = doc.getChildren(copyGroup.id)[0]!;
    // Modify copy group + child so both conflict as deleted-in-original when originals are removed.
    doc.updateStyle(copyGroup.id, { padding: '8px' });
    doc.editText(copyChild.id, 'Hi', 'Updated');
    doc.delete([group]);
    expect(doc.getNode(group)).toBeUndefined();
    expect(doc.getNode(child)).toBeUndefined();

    const res = acceptProposal(doc, propId!, undefined, 'proposal');
    expect(res.moved).toContain(copyGroup.id);
    expect(res.moved).toContain(copyChild.id);
    // Moved copyChild must point to moved copyGroup (which exists), not the deleted original group id!
    expect(doc.getNode(copyGroup.id)?.parent).toBe(board);
    expect(doc.getNode(copyChild.id)?.parent).toBe(copyGroup.id);
    doc.y.destroy();
  });

  it('keeps acceptRevision atomic when a later copy target is gone', () => {
    const doc = new BogenDoc();
    doc.ensureFirstPage();
    const page = doc.getPages()[0]!.id;
    const b1 = doc.insert(page, { type: 'frame', name: 'B1', artboard: true, style: { width: '200px', height: '200px' } });
    const b2 = doc.insert(page, { type: 'frame', name: 'B2', artboard: true, style: { width: '200px', height: '200px' } });
    const [c1] = createProposals(doc, b1, { by: 'tester' });
    const [c2] = createProposals(doc, b2, { by: 'tester' });
    saveRevision(doc, { id: 'rev1', name: 'R1', intent: 'revise', pageId: page, status: 'draft', at: Date.now(), by: 'tester', targets: [b1, b2], copies: [c1!, c2!] });
    doc.updateStyle(c1!, { background: 'red' });
    doc.delete([b2]);

    expect(() => acceptRevision(doc, 'rev1', 'tester', 'test')).toThrow(/gone/);
    // b1 must NOT have been partially mutated!
    expect(doc.getNode(b1)?.style.background).toBeUndefined();
    expect(doc.getNode(c1!)).toBeDefined();
    doc.y.destroy();
  });
});

describe('CallBrain.dispose()', () => {
  it('suppresses fallback speech after dispose when a persona turn aborts', async () => {
    let clock = 0;
    const spoken: string[] = [];
    let rejectPersona!: (e: Error) => void;
    const sinks: BrainSinks = {
      say: (text) => spoken.push(text),
      send: () => undefined,
      steer: () => undefined,
      command: () => undefined,
      stopVoice: () => undefined,
      duck: () => undefined,
      earcon: () => undefined,
      screen: () => ({ file: 'Demo', page: 'Home' }),
    };
    const brain = new CallBrain({
      language: 'en',
      now: () => clock,
      persona: () => new Promise((_, rej) => { rejectPersona = rej; }),
      sinks,
    });
    brain.speechStart();
    clock += 1200;
    brain.speechEnd();
    brain.segment('Make the title bigger', 1200, { speechMs: 1000 });
    for (let i = 0; i < 60; i++) { clock += 50; brain.tick(); }
    // Clear any pre-dispose instant ack; nothing may be spoken AFTER dispose().
    spoken.length = 0;
    brain.dispose();
    rejectPersona(new Error('aborted'));
    await new Promise((r) => setTimeout(r, 20));
    expect(spoken).toEqual([]);
  });
});
