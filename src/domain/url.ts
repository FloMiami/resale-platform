// Listing and comp links are stored as text only (spec AC-5). Nothing ever fetches them.
import { LIMITS } from '../config/limits';

export type UrlCheck =
  | { ok: true; url: string; host: string; warning: string | null }
  | { ok: false; error: string };

export const PUNYCODE_WARNING = 'This address uses non-Latin characters. Check it carefully before opening.';

export function validateUrl(input: string): UrlCheck {
  const s = input.trim();
  if (s === '') return { ok: false, error: 'Enter a link.' };
  if (s.length > LIMITS.urlMaxLength) return { ok: false, error: `Links can be at most ${LIMITS.urlMaxLength} characters.` };
  if (/[\u0000-\u001f\u007f\s]/.test(s)) return { ok: false, error: 'Links can’t contain spaces or control characters.' };
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return { ok: false, error: 'That isn’t a full link. It should start with https://' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'Only http and https links are allowed.' };
  if (u.username !== '' || u.password !== '' || /^[a-z]+:\/\/[^/]*@/i.test(s)) return { ok: false, error: 'Links with a user name or password aren’t allowed.' };
  if (!u.hostname || !u.hostname.includes('.')) return { ok: false, error: 'That link has no valid host.' };
  // The URL parser converts any non-ASCII host to punycode (xn--); we always show that ASCII form.
  const host = u.hostname.toLowerCase();
  const warning = host.split('.').some((l) => l.startsWith('xn--')) ? PUNYCODE_WARNING : null;
  return { ok: true, url: u.href, host, warning };
}

/** Attributes for "Open listing": a new tab with no opener and no referrer; never a frame. */
export const LINK_ATTRS = { target: '_blank', rel: 'noopener noreferrer' } as const;
