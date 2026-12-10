import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import V from '../../src/crypto/vectors.json' with { type: 'json' };
import { PROJECT, rulesWith } from '../rules/helpers';

// Loads the repo's rules into the emulator with the TEST vault hash allowed (never a real vault).
export default async function globalSetup() {
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { rules: rulesWith([V.vault_hash_upper]), host: '127.0.0.1', port: 8080 } });
  await env.clearFirestore();
  await env.cleanup();
}
