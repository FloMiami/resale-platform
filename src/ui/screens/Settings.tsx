// Settings (spec AC-11, AC-16, AC-17, AC-20): link, QR, export, import, retire, updates.
import { useState } from 'preact/hooks';
import type { OpenVault } from '../../boot/vault';
import type { Store, StoreState } from '../../sync/store';
import { exportFileName, exportJson, parseImport } from '../../sync/backup';
import { MESSAGES } from '../../sync/outbox';
import { Banner, Field } from '../components';
import { QrCanvas, Scanner } from '../Qr';

export const NOTES = {
  homeScreen: 'Removing the Home Screen icon removes this phone’s copy.',
  clipboard: 'After pasting it where you need it, clear it from your clipboard history.',
  lose: 'Lose every copy of this link and the data is gone for good.',
};

export function Settings(p: { vault: OpenVault; store: Store; state: StoreState; notConfigured: boolean; onSwitchLink: (t: string) => void; onNewVault: () => void; update: { ready: boolean; apply: () => void } }) {
  const [showQr, setShowQr] = useState(false);
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState('');
  const [imp, setImp] = useState<{ text: string; count: number } | null>(null);
  const [typed, setTyped] = useState('');
  const [tombstone, setTombstone] = useState(false);
  const [retireTyped, setRetireTyped] = useState('');
  const [linkText, setLinkText] = useState('');
  const say = (m: string) => setMsg(m);
  return (
    <div>
      <h1>Settings</h1>
      {msg && <Banner testid="settings-msg">{msg}</Banner>}
      <div class="card stack">
        <h2>Your link</h2>
        <p class="banner bad">{NOTES.lose}</p>
        <button class="primary" data-testid="copy-link" onClick={async () => {
          try { await navigator.clipboard.writeText(p.vault.link); say('Link copied. ' + NOTES.clipboard); } catch { say('Copy failed. Use “Show QR” instead.'); }
        }}>Copy my link</button>
        <p class="muted">{NOTES.clipboard}</p>
        <button data-testid="show-qr" onClick={() => setShowQr(!showQr)}>{showQr ? 'Hide QR' : 'Show QR'}</button>
        {showQr && <><QrCanvas text={p.vault.link} /><p class="muted">Scan this with the other phone. Don’t screenshot or text it.</p></>}
        <button data-testid="scan-qr" onClick={() => setScan(true)}>Scan QR (open a different link)</button>
        <Field label="Or paste a different link" name="switchLink" value={linkText} onInput={setLinkText} placeholder="https://…#k=…" />
        <button data-testid="switch-open" disabled={!linkText.trim()} onClick={() => p.onSwitchLink(linkText)}>Open that link</button>
        {scan && <Scanner onText={(t) => { setScan(false); p.onSwitchLink(t); }} onClose={() => setScan(false)} />}
        <p class="muted">{NOTES.homeScreen}</p>
      </div>

      <div class="card stack">
        <h2>Backup</h2>
        <button data-testid="export" onClick={() => {
          const blob = new Blob([exportJson(p.state.records.values())], { type: 'application/json' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = exportFileName();
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
          say('Export saved to this phone. It holds every record, unencrypted: keep it private.');
        }}>Export JSON</button>
        <label class="btn">Import a file
          <input type="file" accept="application/json,.json" class="hidden" data-testid="import-file" onChange={async (e) => {
            const f = (e.target as HTMLInputElement).files?.[0];
            if (!f) return;
            const text = await f.text();
            const r = parseImport(text);
            if (!r.ok) { say(r.error); return; }
            setImp({ text, count: r.records.length });
          }} />
        </label>
        {imp && (
          <div class="card" data-testid="import-choice">
            <p>{imp.count} records in the file.</p>
            <button data-testid="import-merge" onClick={async () => {
              const r = parseImport(imp.text);
              if (!r.ok) return;
              try { const n = await p.store.merge(r.records); say(`Merged: ${n} change${n === 1 ? '' : 's'} applied (newer edits win).`); } catch (e) { say((e as Error).message); }
              setImp(null);
            }}>Merge (newer edits win)</button>
            <p><b>Restore: overwrite</b> rewrites every record from the file with fresh versions, so it beats any newer copy. Type RESTORE to confirm.</p>
            <input value={typed} onInput={(e) => setTyped((e.target as HTMLInputElement).value)} aria-label="Type RESTORE" data-testid="restore-typed" />
            <label class="row"><input type="checkbox" checked={tombstone} onChange={(e) => setTombstone((e.target as HTMLInputElement).checked)} data-testid="restore-tombstone" /> <span>Also delete records that aren’t in this file</span></label>
            <button class="danger" disabled={typed !== 'RESTORE'} data-testid="import-restore" onClick={async () => {
              const r = parseImport(imp.text);
              if (!r.ok) return;
              try {
                const n = await p.store.restore(r.records.filter((x) => !x.deleted && x.body).map((x) => ({ id: x.id, kind: x.kind, body: x.body! })), tombstone);
                say(`Restored: ${n} record${n === 1 ? '' : 's'} rewritten.`);
              } catch (e) { say((e as Error).message); }
              setImp(null); setTyped('');
            }}>Restore: overwrite</button>
            <button onClick={() => setImp(null)}>Cancel</button>
          </div>
        )}
      </div>

      <div class="card stack">
        <h2>Sync</h2>
        {p.notConfigured
          ? <p data-testid="sync-not-configured">Sync isn’t set up yet. Everything is saved on this phone and waits to sync until the Firebase project is connected (see docs/runbooks.md).</p>
          : <p>{p.state.pending} change{p.state.pending === 1 ? '' : 's'} waiting to sync.</p>}
        <p>Vault hash (for <span class="mono">firestore.rules</span>):</p>
        <p class="mono" data-testid="vault-hash">{p.vault.hash}</p>
        <button onClick={() => p.store.sync('user')}>Check sync now</button>
      </div>

      <div class="card stack">
        <h2>App updates</h2>
        {p.update.ready ? <button class="primary" data-testid="update-reload" onClick={p.update.apply}>A new version is ready: reload</button> : <p class="muted">The app checks for an update every time it opens.</p>}
      </div>

      <details class="card">
        <summary>Retire this vault (rotation)</summary>
        <p>Retiring writes a signed “retired” record. Both phones stop making edits here and show “{MESSAGES.retired}” Follow runbook (b) in docs/runbooks.md. Type RETIRE to confirm.</p>
        <input value={retireTyped} onInput={(e) => setRetireTyped((e.target as HTMLInputElement).value)} aria-label="Type RETIRE" data-testid="retire-typed" />
        <button class="danger" disabled={retireTyped !== 'RETIRE'} data-testid="retire" onClick={async () => { await p.store.retire(); say(MESSAGES.retired); }}>Retire this vault</button>
        <p>Runbook (b) step 4, founder only, after exporting: make the new vault on this phone. This phone’s copy of the old link is replaced once you confirm the new one.</p>
        <button data-testid="settings-new-vault" onClick={p.onNewVault}>Start a new vault</button>
      </details>
    </div>
  );
}
