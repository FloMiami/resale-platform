// Versions (spec C-5): 15-digit zero-padded ms time, "-", 22-char base64url device ID. Compare as strings.
export const VERSION_RE = /^[0-9]{15}-[A-Za-z0-9_-]{22}$/;
export const DEVICE_RE = /^[A-Za-z0-9_-]{22}$/;

export function makeVersion(ms: number, deviceId: string): string {
  if (!Number.isSafeInteger(ms) || ms < 0 || ms >= 1e15) throw new Error('bad version time');
  if (!DEVICE_RE.test(deviceId)) throw new Error('bad device id');
  return String(ms).padStart(15, '0') + '-' + deviceId;
}

export function versionTime(v: string): number {
  return Number(v.slice(0, 15));
}

export function isVersion(v: unknown): v is string {
  return typeof v === 'string' && VERSION_RE.test(v);
}

/** -1, 0, 1. Fixed width makes plain string order equal (time, then device) order. */
export function compareVersions(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
