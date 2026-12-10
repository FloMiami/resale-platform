import { describe, expect, it } from 'vitest';
import { firebaseTarget, PRODUCTION_FIREBASE, TEST_PROJECT_ID } from '../../../src/config/firebase';

describe('test_builds_use_demo_project', () => {
  it('test builds always target the emulator under demo-resale', () => {
    const t = firebaseTarget(true)!;
    expect(t.options.projectId).toBe('demo-resale');
    expect(TEST_PROJECT_ID).toBe('demo-resale');
    expect(t.emulatorHost).toMatch(/^127\.0\.0\.1:\d+$/);
  });
  it('a production build without the founder’s config is "not configured", never a fake project', () => {
    if (PRODUCTION_FIREBASE === null) expect(firebaseTarget(false)).toBeNull();
    else expect(firebaseTarget(false)!.options.projectId).not.toBe('demo-resale');
  });
});
