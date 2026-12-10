// No key yet (spec AC-11): only "Paste your link", "Scan QR" and "Start a new vault". No network.
import { useEffect, useState } from 'preact/hooks';
import { cancelNewVault, previewVault } from '../../boot/vault';
import { Banner, Field } from '../components';
import { Scanner } from '../Qr';
import { NOTES } from './Settings';

export function Welcome(p: { bad: boolean; onLink: (t: string) => void; onNew: () => void }) {
  const [text, setText] = useState('');
  const [scan, setScan] = useState(false);
  return (
    <div>
      <h1>Flip <b class="brand-accent">Tracker</b></h1>
      <p class="muted">Private deal tracker and profit calculator. Open it with your shared link.</p>
      {p.bad && <Banner kind="bad" testid="bad-key">That link isn’t valid. Nothing was saved. Check that you copied the whole link.</Banner>}
      <div class="card stack">
        <h2>Paste your link</h2>
        <Field label="Your link" name="pasteLink" value={text} onInput={setText} placeholder="https://…#k=…" />
        <button class="primary" data-testid="paste-open" disabled={!text.trim()} onClick={() => p.onLink(text)}>Open</button>
      </div>
      <div class="card stack">
        <h2>Scan QR</h2>
        {scan ? <Scanner onText={(t) => { setScan(false); p.onLink(t); }} onClose={() => setScan(false)} /> : <button data-testid="welcome-scan" onClick={() => setScan(true)}>Scan QR</button>}
      </div>
      <div class="card stack">
        <h2>Start a new vault</h2>
        <p class="muted">Only for the founder, once. It creates a new private link on this phone and writes nothing until it’s enabled.</p>
        <button data-testid="start-vault" onClick={p.onNew}>Start a new vault</button>
      </div>
    </div>
  );
}

export function NewVault(p: { secret: string; onConfirm: (pasted: string) => Promise<boolean>; onCancel: () => void }) {
  const [info, setInfo] = useState<{ link: string; hash: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [pasted, setPasted] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { void previewVault(p.secret).then(setInfo); }, [p.secret]);
  if (!info) return <p>Preparing…</p>;
  return (
    <div>
      <h1>Your new vault</h1>
      <Banner kind="bad">{NOTES.lose}</Banner>
      <div class="card stack">
        <h2>1. Copy the link</h2>
        <p class="mono" data-testid="new-link">{info.link}</p>
        <button class="primary" data-testid="new-copy" onClick={async () => {
          try { await navigator.clipboard.writeText(info.link); } catch { /* user can still select the text */ }
          setCopied(true);
        }}>Copy link</button>
        {copied && <p class="muted" data-testid="new-copied">Copied. Save it somewhere safe (a password manager), then {NOTES.clipboard.toLowerCase()}</p>}
      </div>
      <div class="card stack">
        <h2>2. Paste it back to confirm</h2>
        <Field label="Paste the link" name="confirmLink" value={pasted} onInput={setPasted} error={err} />
        <button class="primary" data-testid="new-confirm" disabled={!copied || !pasted.trim()} onClick={async () => { if (!(await p.onConfirm(pasted))) setErr('That doesn’t match the new link. Copy it again and paste the whole link.'); }}>Confirm</button>
        {!copied && <p class="muted">Copy the link first.</p>}
      </div>
      <div class="card stack">
        <h2>Vault hash for the rules</h2>
        <p class="mono" data-testid="new-hash">{info.hash}</p>
        <p class="muted">Add this to <span class="mono">allowedVaults</span> in <span class="mono">firestore.rules</span> and deploy the rules (runbook step 5). Until then the app shows “Waiting for the vault to be enabled” and keeps your changes on the phone.</p>
      </div>
      <button class="ghost" onClick={() => { cancelNewVault(); p.onCancel(); }}>Cancel</button>
    </div>
  );
}
