import { describe, expect, it } from 'vitest';
import { cspFor } from '../../../src/config/csp';

describe('csp', () => {
  it('csp_string_exact', () => {
    expect(cspFor('https://firestore.googleapis.com')).toBe(
      "default-src 'self'; script-src 'self'; connect-src 'self' https://firestore.googleapis.com; img-src 'self' data:; style-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'",
    );
  });
});
