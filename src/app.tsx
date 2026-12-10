// App root: boot phase, vault, store, and screen routing.
import { useEffect, useMemo, useState } from 'preact/hooks';
import type { FragmentParse } from './crypto/link';
import { adoptPasted, boot, confirmNewVault, deviceId, startNewVault, type BootResult, type OpenVault } from './boot/vault';
import { firebaseTarget } from './config/firebase';
import { SyncEngine } from './sync/engine';
import { NotConfiguredRemote } from './sync/nullRemote';
import { idbOutbox, MESSAGES } from './sync/outbox';
import { localKV } from './sync/kv';
import { webLocker, type Remote, type Store } from './sync/store';
import type { Deal, Comp } from './domain/schema';
import { Banner, useStore } from './ui/components';
import { go, useRoute } from './ui/nav';
import { Home } from './ui/screens/Home';
import { AddDeal } from './ui/screens/AddDeal';
import { DealView } from './ui/screens/DealView';
import { Pnl } from './ui/screens/Pnl';
import { NOTES, Settings } from './ui/screens/Settings';
import { NewVault, Welcome } from './ui/screens/Welcome';
import { registerSw, type UpdateState } from './ui/sw';

type Phase =
  | { k: 'loading' }
  | { k: 'welcome'; bad: boolean }
  | { k: 'new'; secret: string }
  | { k: 'open'; vault: OpenVault; store: Store; notConfigured: boolean };

async function openStore(vault: OpenVault): Promise<{ store: SyncEngine; notConfigured: boolean }> {
  const target = firebaseTarget();
  let remote: Remote;
  if (target) {
    const { FirestoreRemote } = await import('./sync/firestoreStore'); // the SDK loads only now (C-6)
    remote = new FirestoreRemote(target, vault.ctx.vaultId);
  } else remote = new NotConfiguredRemote();
  const store = new SyncEngine({ remote, outbox: idbOutbox(vault.ctx.vaultId), ctx: vault.ctx, kv: localKV(), deviceId: deviceId(), locker: webLocker() });
  void store.start();
  void navigator.storage?.persist?.().catch(() => undefined);
  if (__TEST_BUILD__) (window as unknown as { __engine: SyncEngine }).__engine = store;
  return { store, notConfigured: !target };
}

export function App(p: { frag: FragmentParse }) {
  const [phase, setPhase] = useState<Phase>({ k: 'loading' });
  const [, bump] = useState(0);
  const update: UpdateState = useMemo(() => registerSw(() => bump((n) => n + 1)), []);

  const apply = async (r: BootResult) => {
    if (phase.k === 'open') phase.store.close();
    if (r.kind === 'open') {
      const { store, notConfigured } = await openStore(r.vault);
      setPhase({ k: 'open', vault: r.vault, store, notConfigured });
      go({ s: 'home' }, true);
    } else if (r.kind === 'pending-new') setPhase({ k: 'new', secret: r.secret });
    else setPhase({ k: 'welcome', bad: r.kind === 'bad' });
  };
  useEffect(() => { void boot(p.frag).then(apply); }, []);

  if (phase.k === 'loading') return <p>Opening…</p>;
  if (phase.k === 'welcome') return <Welcome bad={phase.bad} onLink={async (t) => apply(await adoptPasted(t))} onNew={() => setPhase({ k: 'new', secret: startNewVault() })} />;
  if (phase.k === 'new') {
    // Cancel goes back to whatever this phone had open before (a vault during rotation, or the welcome screen).
    return <NewVault secret={phase.secret} onCancel={() => { void boot({ kind: 'none' }).then(apply); }} onConfirm={async (pasted) => {
      const v = await confirmNewVault(pasted);
      if (!v) return false;
      await apply({ kind: 'open', vault: v });
      return true;
    }} />;
  }
  return <Main vault={phase.vault} store={phase.store} notConfigured={phase.notConfigured} update={update} onSwitch={async (t) => apply(await adoptPasted(t))}
    onNewVault={() => { phase.store.close(); setPhase({ k: 'new', secret: startNewVault() }); }} />;
}

function standalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
}

function Main(p: { vault: OpenVault; store: Store; notConfigured: boolean; update: UpdateState; onSwitch: (t: string) => void; onNewVault: () => void }) {
  const s = useStore(p.store);
  const route = useRoute();
  const [err, setErr] = useState('');
  const [evictNote, setEvictNote] = useState(() => !standalone() && localStorage.getItem('note.eviction') !== '1');
  const deals = [...s.records.values()].filter((r) => r.kind === 'deal' && !r.deleted).length;
  return (
    <div>
      <header class="topbar">
        <span class="brand">FLIP <b>TRACKER</b></span>
        <span class="tag" data-testid="pending">
          {p.notConfigured ? `${s.pending} saved on this phone` : s.pending > 0 ? `${s.pending} change${s.pending === 1 ? '' : 's'} waiting to sync` : s.sdkPending ? 'Syncing…' : s.online ? 'All synced' : 'Offline'}
        </span>
      </header>
      <nav class="row" aria-label="Main">
        <button aria-pressed={route.s === 'home' ? 'true' : 'false'} data-testid="nav-home" onClick={() => go({ s: 'home' })}>Deals ({deals})</button>
        <button aria-pressed={route.s === 'pnl' ? 'true' : 'false'} data-testid="nav-pnl" onClick={() => go({ s: 'pnl' })}>P&amp;L</button>
        <button aria-pressed={route.s === 'settings' ? 'true' : 'false'} data-testid="nav-settings" onClick={() => go({ s: 'settings' })}>Settings</button>
      </nav>
      {p.notConfigured && <Banner kind="warn" testid="not-configured">Sync isn’t set up yet: this works on this phone only. Changes wait here until the Firebase project is connected.</Banner>}
      {s.status === 'waiting' && <Banner kind="warn" testid="vault-waiting">{MESSAGES.waiting} Your changes are kept on this phone.</Banner>}
      {s.status === 'clock' && <Banner kind="bad" testid="clock-message">{MESSAGES.clock} The change is kept and won’t be retried until you reopen the app or tap “Check sync now”.</Banner>}
      {s.status === 'update' && <Banner kind="bad" testid="update-app">{MESSAGES.update} {p.update.ready && <button onClick={p.update.apply}>Reload</button>}</Banner>}
      {p.update.ready && s.status !== 'update' && <Banner testid="update-prompt">A new version is ready. <button data-testid="update-prompt-reload" onClick={p.update.apply}>Reload</button></Banner>}
      {s.status === 'retired' && (
        <Banner kind="bad" testid="retired">
          {MESSAGES.retired}
          {s.unsynced.length > 0 && <div>Unsynced edits on this phone (re-apply them in the new vault):<ul>{s.unsynced.map((i) => <li class="mono">{i.plain.kind}: {(i.plain.body as Deal | null)?.makeModel ?? (i.plain.body as Comp | null)?.price ?? i.id}</li>)}</ul></div>}
        </Banner>
      )}
      {s.replaced.map((i) => (
        <Banner kind="warn" testid="replaced">
          {MESSAGES.replaced} <details><summary>View your edit</summary><pre class="mono">{JSON.stringify(i.plain.body, null, 1)}</pre></details>
          <div class="row"><button data-testid="reapply" onClick={() => p.store.reapply(i.id).catch((e) => setErr((e as Error).message))}>Re-apply my edit</button><button onClick={() => p.store.dismiss(i.id)}>Dismiss</button></div>
        </Banner>
      ))}
      {s.warnings.map((w) => <Banner kind="warn">{w}</Banner>)}
      {evictNote && <Banner testid="eviction-note">Outside an installed app, this browser may clear its data after 7 days without use. Add it to your Home Screen. {NOTES.homeScreen} <button onClick={() => { localStorage.setItem('note.eviction', '1'); setEvictNote(false); }}>Got it</button></Banner>}
      {err && <Banner kind="bad" testid="error">{err} <button onClick={() => setErr('')}>OK</button></Banner>}
      {route.s === 'home' && <Home records={s.records} />}
      {route.s === 'add' && <AddDeal store={p.store} onError={setErr} />}
      {route.s === 'deal' && <DealView store={p.store} id={route.id} records={s.records} onError={setErr} />}
      {route.s === 'pnl' && <Pnl records={s.records} />}
      {route.s === 'settings' && <Settings vault={p.vault} store={p.store} state={s} notConfigured={p.notConfigured} onSwitchLink={p.onSwitch} onNewVault={p.onNewVault} update={p.update} />}
    </div>
  );
}
