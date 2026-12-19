import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/**
 * German eSpeak NG 1.0.2 WebAssembly runner for tiny-voca-de v0.2.0.
 *
 * Pre-compiles `espeak-ng.wasm` once and instantiates it per call (avoiding recompiling 18 MB of WASM on every
 * sentence), batches pieces with `\n\n`, replaces the wasm build's `??` for German UR with `ʊɐ`, caches per-word
 * IPA lookups for compound splitting, and serializes runs with automatic module reload to avoid the known eSpeak
 * WASM stack-overflow after hundreds of calls.
 */

type ESpeakModule = {
  FS: {
    writeFile(path: string, data: string): void;
    readFile(path: string, opts: { encoding: 'utf8' }): string;
  };
};
type ESpeakFactory = (options: {
  arguments: string[];
  preRun?: ((m: ESpeakModule) => void)[];
  instantiateWasm?: (imports: WebAssembly.Imports, done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void) => Record<string, never>;
  print?: (s: string) => void;
  printErr?: (s: string) => void;
}) => Promise<ESpeakModule>;

const ESPEAK_PKG = 'espeak-ng';
const FLAGS = ['--phonout', 'out', '--sep=_', '-q', '-b', '1', '--ipa', '-v', 'de', '-f', 'in.txt'];
const MAX_CACHE = 8192;

let compiledWasm: Promise<WebAssembly.Module> | null = null;
let espeakFactory: Promise<ESpeakFactory> | null = null;
let queue: Promise<unknown> = Promise.resolve();
const wordCache = new Map<string, string>();

function loadCompiledWasm(): Promise<WebAssembly.Module> {
  if (!compiledWasm) {
    compiledWasm = (async () => {
      const req = createRequire(import.meta.url);
      const entry = req.resolve(ESPEAK_PKG);
      const wasmPath = join(dirname(entry), 'espeak-ng.wasm');
      const bytes = await readFile(wasmPath);
      return WebAssembly.compile(bytes);
    })();
    compiledWasm.catch(() => { compiledWasm = null; });
  }
  return compiledWasm;
}

function loadFactory(): Promise<ESpeakFactory> {
  if (!espeakFactory) {
    espeakFactory = (import(ESPEAK_PKG) as Promise<{ default: ESpeakFactory }>).then((m) => m.default);
    espeakFactory.catch(() => { espeakFactory = null; });
  }
  return espeakFactory;
}

function clean(ipa: string): string {
  return ipa.trim().replaceAll('??', 'ʊɐ');
}

async function runRaw(text: string): Promise<string> {
  const [ESpeak, mod] = await Promise.all([loadFactory(), loadCompiledWasm()]);
  const instantiateWasm = (
    imports: WebAssembly.Imports,
    done: (instance: WebAssembly.Instance, module: WebAssembly.Module) => void,
  ) => {
    WebAssembly.instantiate(mod, imports).then((inst) => done(inst, mod));
    return {};
  };
  const m = await ESpeak({
    preRun: [(inst) => inst.FS.writeFile('in.txt', text)],
    arguments: FLAGS,
    instantiateWasm,
    print: () => {},
    printErr: () => {},
  });
  try {
    return m.FS.readFile('out', { encoding: 'utf8' });
  } catch {
    return '';
  }
}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const job = queue.then(fn, fn);
  queue = job.catch(() => undefined);
  return job;
}

export async function espeakDeOne(text: string): Promise<string> {
  const input = text.replace(/\n*$/, '\n');
  return enqueue(async () => clean(await runRaw(input)));
}

export async function espeakDeMany(pieces: string[]): Promise<string[]> {
  if (!pieces.length) return [];
  if (pieces.length === 1) return [await espeakDeOne(pieces[0]!)];
  return enqueue(async () => {
    if (pieces.every((p) => p.trim() && !p.includes('\n'))) {
      const out = await runRaw(pieces.join('\n\n') + '\n');
      const lines = out.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length === pieces.length) return lines.map(clean);
    }
    const res: string[] = [];
    for (const p of pieces) {
      res.push(clean(await runRaw(p.replace(/\n*$/, '\n'))));
    }
    return res;
  });
}

/** Cached batch IPA lookup for candidate compound words. */
export async function espeakDeWords(words: string[]): Promise<string[]> {
  const missing: string[] = [];
  for (const w of words) {
    if (!wordCache.has(w) && !missing.includes(w)) missing.push(w);
  }
  if (missing.length) {
    const ipas = await espeakDeMany(missing);
    for (let i = 0; i < missing.length; i++) {
      if (wordCache.size >= MAX_CACHE) {
        const first = wordCache.keys().next().value;
        if (first !== undefined) wordCache.delete(first);
      }
      wordCache.set(missing[i]!, ipas[i] ?? '');
    }
  }
  return words.map((w) => wordCache.get(w) ?? '');
}
