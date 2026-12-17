import { randomBytes } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, openSync, closeSync, readFileSync, renameSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Per-user 0600 session key stored inside Bogen's private data directory.
 * Used as an automatic loopback authentication fallback on platforms or hardened Linux environments
 * (e.g., hidepid=2, macOS, Windows) where /proc/net/tcp socket-owner verification is unavailable.
 */
export const SESSION_KEY_FILE = 'session.key';
const KEY_PATTERN = /^[a-f0-9]{64}$/;

export function readSessionKey(home: string): string | undefined {
  const file = join(home, SESSION_KEY_FILE);
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink()) return undefined;
    const raw = readFileSync(file, 'utf8').trim();
    return KEY_PATTERN.test(raw) ? raw : undefined;
  } catch {
    return undefined;
  }
}

export function readOrCreateSessionKey(home: string): string {
  const file = join(home, SESSION_KEY_FILE);
  try {
    const stat = lstatSync(file);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Refusing to use non-regular session key file at ${file}.`);
    }
    const raw = readFileSync(file, 'utf8').trim();
    if (KEY_PATTERN.test(raw)) {
      if (process.platform !== 'win32') {
        try { chmodSync(file, 0o600); } catch {}
      }
      return raw;
    }
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const key = randomBytes(32).toString('hex');
  const tmp = `${file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  let fd: number | undefined;
  try {
    fd = openSync(tmp, 'wx', 0o600);
    writeSync(fd, `${key}\n`, null, 'utf8');
    closeSync(fd);
    fd = undefined;
    if (process.platform !== 'win32') chmodSync(tmp, 0o600);
    renameSync(tmp, file);
  } catch (e) {
    if (fd !== undefined) try { closeSync(fd); } catch {}
    try { unlinkSync(tmp); } catch {}
    throw e;
  }
  return key;
}
