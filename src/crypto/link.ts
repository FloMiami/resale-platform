// The shared link: <app-url>#k=<secret>, where the secret is 256 CSPRNG bits, base64url (spec C-3).
import { fromB64url, randomB64url } from './b64';

export const SECRET_RE = /^[A-Za-z0-9_-]{43}$/;

/** Validates a secret string; returns its 32 bytes or null. */
export function secretBytes(secret: string): Uint8Array | null {
  if (!SECRET_RE.test(secret)) return null;
  const b = fromB64url(secret);
  return b && b.length === 32 ? b : null;
}

export function newSecret(): string {
  return randomB64url(32);
}

export type FragmentParse = { kind: 'none' } | { kind: 'ok'; secret: string } | { kind: 'bad' };

/** Reads `#k=<secret>` from a fragment (with or without "#"). Anything else under k= is "bad". */
export function parseFragment(hash: string): FragmentParse {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  if (h === '') return { kind: 'none' };
  const m = /^k=(.*)$/.exec(h);
  if (!m) return { kind: 'none' };
  return secretBytes(m[1]) ? { kind: 'ok', secret: m[1] } : { kind: 'bad' };
}

/** Accepts a pasted full link or a bare secret. */
export function parsePasted(text: string): FragmentParse {
  const t = text.trim();
  const i = t.indexOf('#');
  if (i >= 0) return parseFragment(t.slice(i));
  if (t.startsWith('k=')) return parseFragment(t);
  return secretBytes(t) ? { kind: 'ok', secret: t } : t ? { kind: 'bad' } : { kind: 'none' };
}

export function buildLink(appUrl: string, secret: string): string {
  return `${appUrl.split('#')[0]}#k=${secret}`;
}
