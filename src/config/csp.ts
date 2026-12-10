// AC-19: the exact CSP. connect-src lists only the app origin and the Firestore host (C-7).
export const PROD_FIRESTORE_ORIGIN = 'https://firestore.googleapis.com';

export function cspFor(firestoreOrigin: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `connect-src 'self' ${firestoreOrigin}`,
    "img-src 'self' data:",
    "style-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "require-trusted-types-for 'script'",
  ].join('; ');
}
