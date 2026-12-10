import { readFileSync } from 'node:fs';

export const PROJECT = 'demo-resale';

/** The repo's rules with test hashes put in place of the marker line (the deployed file stays empty). */
export function rulesWith(hashes: string[]): string {
  const src = readFileSync('firestore.rules', 'utf8');
  const marker = '        // VAULT_HASHES (keep this marker line)';
  if (!src.includes(marker)) throw new Error('marker line missing from firestore.rules');
  return src.replace(marker, hashes.map((h) => `        '${h}',`).join('\n') + '\n' + marker);
}
