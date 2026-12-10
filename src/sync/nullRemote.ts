// Used when the production build has no Firebase config yet: the app works on this phone only and
// every change waits in the outbox until sync is configured (spec AC-15; plan runbook step 2).
import { RemoteError, type Remote } from './store';

export class NotConfiguredRemote implements Remote {
  readonly notConfigured = true;
  async getServer(): Promise<never> { throw new RemoteError('offline', 'sync not configured'); }
  async listServer(): Promise<never> { throw new RemoteError('offline', 'sync not configured'); }
  async write(): Promise<never> { throw new RemoteError('offline', 'sync not configured'); }
  listen() { return () => undefined; }
  async probe() { return 'offline' as const; }
  onOnline() { return () => undefined; }
  isOnline() { return false; }
  close() {}
}
