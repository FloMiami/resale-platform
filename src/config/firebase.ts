// The Firebase web config (plan runbook step 2). These values are public by design (spec AC-19).
// Tests and test builds always use the emulator under project "demo-resale" (plan m10); the
// production config is used only by the normal (Pages) build.
import type { FirebaseOptions } from 'firebase/app';

/** Filled in by a PR once the founder creates the Firebase project. null = sync not configured yet. */
export const PRODUCTION_FIREBASE: FirebaseOptions | null = null;

export const TEST_PROJECT_ID = 'demo-resale';

export interface FirebaseTarget { options: FirebaseOptions; emulatorHost: string | null }

export function firebaseTarget(testBuild: boolean = __TEST_BUILD__): FirebaseTarget | null {
  // `&& __TEST_BUILD__` lets the production build drop this branch, and the demo values with it.
  if (testBuild && __TEST_BUILD__) return { options: { projectId: TEST_PROJECT_ID, apiKey: 'demo-api-key', appId: 'demo-app' }, emulatorHost: __EMULATOR_HOST__ };
  return PRODUCTION_FIREBASE ? { options: PRODUCTION_FIREBASE, emulatorHost: null } : null;
}
