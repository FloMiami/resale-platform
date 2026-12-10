// One deal: calculator, comps, checklist, emissions and status (spec AC-1, AC-5..AC-10).
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Comp, Deal, PlainRecord } from '../../domain/schema';
import type { Store } from '../../sync/store';
import { validateCalc } from '../../money/validate';
import { formatBp, formatMoney, parseMoney } from '../../money/cents';
import { DISCLAIMER } from '../../money/calc';
import { checklistFor, CHECKLIST_NOTE, EQUIPMENT_TYPES } from '../../config/checklists';
import { MACHINE_CLASSES, noticeFor, TAMPER_NOTICE, TAMPER_SOURCE } from '../../config/emissions';
import { COMP_TOS_LINE, CONDITIONS, isOld, kindLabel, todayIso, validateComp } from '../../domain/comp';
import { applySuggestion, suggest } from '../../domain/estimate';
import { allowedMoves } from '../../domain/status';
import { checkActuals } from '../../domain/pnl';
import { Banner, Field, Money, SafeLink, Select } from '../components';
import { CalcInputs, Results } from './Calculator';
import { go } from '../nav';

type Save = (d: Deal) => Promise<boolean>;

export function DealView(p: { store: Store; id: string; records: Map<string, PlainRecord>; onError: (m: string) => void }) {
  const rec = p.records.get(p.id);
  const deal = rec && !rec.deleted && rec.kind === 'deal' ? (rec.body as Deal) : null;
  const [tab, setTab] = useState<'calc' | 'comps' | 'check' | 'status'>('calc');
  if (!deal) return <div class="card"><p>This deal was deleted or isn’t here yet.</p><button onClick={() => go({ s: 'home' })}>Back</button></div>;
  const save: Save = async (d) => {
    try {
      await p.store.put('deal', p.id, d);
      return true;
    } catch (e) {
      p.onError((e as Error).message);
      return false;
    }
  };
  const comps = [...p.records.values()].filter((r) => r.kind === 'comp' && !r.deleted && (r.body as Comp).dealId === p.id) as PlainRecord<Comp>[];
  const type = EQUIPMENT_TYPES.find((t) => t.id === deal.type)?.label ?? deal.type;
  return (
    <div>
      <h1 data-testid="deal-title">{deal.makeModel}</h1>
      <p class="muted">{type} · <span class="tag" data-testid="deal-status">{deal.status}</span>{deal.year && ` · ${deal.year}`}{deal.hours && ` · ${deal.hours} h`}</p>
      {deal.listingUrl && <p><SafeLink url={deal.listingUrl}>Open listing</SafeLink></p>}
      {deal.auctionEnd && <p class="muted">Auction ends {deal.auctionEnd} {deal.auctionTz}</p>}
      <div class="chips" role="tablist">
        {([['calc', 'Calculator'], ['comps', `Comps (${comps.length})`], ['check', 'Checklist'], ['status', 'Status']] as const).map(([k, l]) => (
          <button role="tab" aria-selected={tab === k ? 'true' : 'false'} aria-pressed={tab === k ? 'true' : 'false'} data-testid={`tab-${k}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'calc' && <CalcTab deal={deal} save={save} />}
      {tab === 'comps' && <CompsTab deal={deal} dealId={p.id} comps={comps} store={p.store} save={save} onError={p.onError} />}
      {tab === 'check' && <CheckTab deal={deal} save={save} />}
      {tab === 'status' && <StatusTab deal={deal} save={save} />}
      <details class="card">
        <summary>Delete this deal</summary>
        <button class="danger" onClick={async () => { await p.store.remove(p.id).catch((e) => p.onError((e as Error).message)); go({ s: 'home' }); }}>Delete deal</button>
      </details>
    </div>
  );
}

function CalcTab(p: { deal: Deal; save: Save }) {
  const [form, setForm] = useState(p.deal.calc);
  const [saved, setSaved] = useState('');
  // A synced change from the other phone replaces the form only while nothing is being typed here.
  const touched = useRef(false);
  const latest = useRef(form);
  latest.current = form;
  useEffect(() => { if (!touched.current) setForm(p.deal.calc); }, [JSON.stringify(p.deal.calc)]);
  const dirty = JSON.stringify(form) !== JSON.stringify(p.deal.calc);
  const valid = validateCalc(form).ok;
  return (
    <div>
      <Results form={form} basis={p.deal.basis} />
      {dirty && (
        <div class="row">
          <button class="primary" data-testid="save-calc" disabled={!valid} onClick={async () => {
            const basis = { ...p.deal.basis };
            for (const k of ['low', 'expected', 'high'] as const) if (form[k] !== p.deal.calc[k]) basis[k] = 'typed';
            const sent = form;
            // still typing while it saved? then those newer keystrokes stay "touched"
            if (await p.save({ ...p.deal, calc: sent, basis })) { if (latest.current === sent) touched.current = false; setSaved('Saved.'); }
          }}>Save numbers</button>
          <button onClick={() => { touched.current = false; setForm(p.deal.calc); }}>Undo</button>
        </div>
      )}
      {saved && !dirty && <p class="muted" role="status">{saved}</p>}
      <CalcInputs form={form} onChange={(f) => { touched.current = true; setForm(f); setSaved(''); }} listingUrl={p.deal.listingUrl} />
    </div>
  );
}

const emptyComp = (dealId: string): Comp => ({ dealId, kind: 'sold', sourceUrl: '', date: '', price: '', hours: '', condition: 'unknown', make: '', model: '', year: '', notes: '' });

function CompsTab(p: { deal: Deal; dealId: string; comps: PlainRecord<Comp>[]; store: Store; save: Save; onError: (m: string) => void }) {
  const [c, setC] = useState<Comp>(emptyComp(p.dealId));
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [useAsking, setUseAsking] = useState(false);
  const [msg, setMsg] = useState('');
  const now = new Date();
  const s = useMemo(() => suggest(p.deal, p.comps.map((x) => x.body!), useAsking, now), [p.comps, useAsking, p.deal]);
  const set = (k: keyof Comp) => (v: string) => setC({ ...c, [k]: v });
  return (
    <div>
      <div class="card">
        <h2>Suggested resale prices</h2>
        {s.ok ? (
          <div data-testid="suggestion">
            <p>Low {formatMoney(s.low)} · Expected {formatMoney(s.expected)} · High {formatMoney(s.high)}</p>
            <p class={s.basis === 'asking comps' ? 'banner warn' : 'muted'} data-testid="suggestion-label">{s.label}</p>
            <ul>{s.comps.map((x) => <li>{x.kind === 'asking' ? 'Asking' : 'Sold'}: year {x.year || '?'}, {x.hours || '?'} h{x.warning && <span class="err" data-testid="mismatch"> ⚠ {x.warning}</span>}</li>)}</ul>
            <button class="primary" data-testid="apply-suggestion" onClick={async () => {
              const r = applySuggestion(p.deal.calc, p.deal.basis, s);
              if (!r.filled.length) { setMsg('All three prices are already typed in, so nothing changed.'); return; }
              if (await p.save({ ...p.deal, calc: { ...p.deal.calc, ...r.prices }, basis: r.basis })) setMsg(`Filled ${r.filled.join(', ')}. Typed prices were kept.`);
            }}>Use for empty price fields</button>
            <p class="muted">Only empty price fields are filled. Typed prices are never overwritten.</p>
          </div>
        ) : <p class="muted" data-testid="suggestion-none">{s.reason}</p>}
        <label class="row"><input type="checkbox" checked={useAsking} onChange={(e) => setUseAsking((e.target as HTMLInputElement).checked)} data-testid="use-asking" /> <span>Also use asking prices (not sales)</span></label>
        {msg && <p role="status">{msg}</p>}
      </div>
      <h2>Comps</h2>
      {p.comps.length === 0 && <p class="muted">No comps yet. Add sold prices you’re allowed to record.</p>}
      {p.comps.map((r) => {
        const x = r.body!;
        return (
          <div class="card" data-testid={`comp-${x.kind}`}>
            <span class={`tag ${x.kind}`} data-testid="comp-kind">{kindLabel(x)}</span> {isOld(x, now) && <span class="tag" data-testid="comp-old">old</span>}
            <div class="row"><b data-testid="comp-price">{(() => { const m = parseMoney(x.price); return m.ok ? formatMoney(m.value) : x.price; })()}</b><span class="muted">{x.kind === 'sold' ? 'sold' : 'seen'} {x.date}</span></div>
            <small>{[x.year, x.make, x.model].filter(Boolean).join(' ')} {x.hours && `· ${x.hours} h`} · {x.condition}</small>
            <div><SafeLink url={x.sourceUrl}>Source</SafeLink></div>
            {x.notes && <p>{x.notes}</p>}
            <button class="ghost" onClick={() => p.store.remove(r.id).catch((e) => p.onError((e as Error).message))}>Remove</button>
          </div>
        );
      })}
      <div class="card" data-testid="comp-form">
        <h2>Add a comp</h2>
        <p class="banner" data-testid="comp-tos">{COMP_TOS_LINE}</p>
        <Select label="Kind" name="compKind" value={c.kind} onChange={(v) => setC({ ...c, kind: v })} options={[{ id: 'sold', label: 'Sold (a real sale)' }, { id: 'asking', label: 'Asking (a listing price, not a sale)' }]} error={errs.kind} />
        <Field label="Source link" name="compUrl" type="url" inputMode="url" value={c.sourceUrl} onInput={set('sourceUrl')} error={errs.sourceUrl} />
        <Field label={c.kind === 'sold' ? 'Sale date' : 'Date seen'} name="compDate" type="date" value={c.date} onInput={set('date')} error={errs.date} />
        <Money label="Price $" name="compPrice" value={c.price} onInput={set('price')} error={errs.price} />
        <div class="grid2">
          <Field label="Year" name="compYear" inputMode="numeric" value={c.year} onInput={set('year')} error={errs.year} />
          <Field label="Hours" name="compHours" inputMode="numeric" value={c.hours} onInput={set('hours')} error={errs.hours} />
        </div>
        <Select label="Condition" name="compCondition" value={c.condition} onChange={(v) => setC({ ...c, condition: v })} options={CONDITIONS.map((x) => ({ id: x, label: x }))} error={errs.condition} />
        <div class="grid2">
          <Field label="Make" value={c.make} onInput={set('make')} />
          <Field label="Model" value={c.model} onInput={set('model')} />
        </div>
        <Field label="Notes" value={c.notes} onInput={set('notes')} />
        <button class="primary" data-testid="save-comp" onClick={async () => {
          const v = validateComp(c, new Date());
          if (!v.ok) { setErrs(v.errors); return; }
          setErrs({});
          try {
            await p.store.put('comp', null, v.comp);
            setC(emptyComp(p.dealId));
          } catch (e) { p.onError((e as Error).message); }
        }}>Save comp</button>
        <p class="muted">Today is {todayIso(now)}. Sold dates can’t be in the future.</p>
      </div>
    </div>
  );
}

function CheckTab(p: { deal: Deal; save: Save }) {
  const items = checklistFor(p.deal.type);
  const st = p.deal.checklist;
  const done = items.filter((i) => st[i.id]).length;
  const [naFor, setNaFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const setItem = (id: string, v: Deal['checklist'][string] | null) => {
    const next = { ...st };
    if (v) next[id] = v; else delete next[id];
    return p.save({ ...p.deal, checklist: next });
  };
  return (
    <div>
      <p data-testid="checklist-progress"><b>{done} of {items.length}</b> done or n/a</p>
      <p class="muted">{CHECKLIST_NOTE}</p>
      {items.map((i) => {
        const s = st[i.id];
        return (
          <div class="chk" data-testid={`chk-${i.id}`}>
            <input type="checkbox" aria-label={i.text} checked={s?.state === 'done'} onChange={(e) => setItem(i.id, (e.target as HTMLInputElement).checked ? { state: 'done' } : null)} />
            <div class="txt">
              <div class={i.warning ? 'err' : ''}>{i.text}</div>
              <small class="muted">Source: <span class="mono">{i.sourceUrl}</span> ({i.reviewedOn})</small>
              {s?.state === 'na' && <div><span class="tag">n/a</span> {s.reason}</div>}
              {naFor === i.id ? (
                <div class="row">
                  <Field label="Why n/a?" value={reason} onInput={setReason} />
                  <button disabled={!reason.trim()} onClick={async () => { await setItem(i.id, { state: 'na', reason: reason.trim() }); setNaFor(null); setReason(''); }}>Mark n/a</button>
                </div>
              ) : s?.state !== 'na' ? <button class="ghost" onClick={() => setNaFor(i.id)}>n/a…</button> : <button class="ghost" onClick={() => setItem(i.id, null)}>Clear</button>}
            </div>
          </div>
        );
      })}
      <EmissionsCard deal={p.deal} save={p.save} />
    </div>
  );
}

function EmissionsCard(p: { deal: Deal; save: Save }) {
  const d = p.deal;
  return (
    <div class="card" data-testid="emissions">
      <h2>Emissions</h2>
      <Select label="Machine class" name="machineClass" value={d.machineClass as string} onChange={(v) => p.save({ ...d, machineClass: v as Deal['machineClass'] })}
        options={[{ id: '', label: 'Pick a class' }, ...MACHINE_CLASSES.map((c) => ({ id: c.id, label: c.label }))]} />
      {d.machineClass && (() => {
        const n = noticeFor(d.machineClass);
        return <p class="banner warn" data-testid="emissions-notice">{n.text} <small class="mono">{n.sourceUrl}</small> <small>({n.reviewedOn})</small></p>;
      })()}
      <label class="row"><input type="checkbox" data-testid="tamper-flag" checked={d.emissionsRemoved} onChange={(e) => p.save({ ...d, emissionsRemoved: (e.target as HTMLInputElement).checked })} /> <span>Emissions equipment removed or disabled</span></label>
      {d.emissionsRemoved && <p class="banner bad" data-testid="tamper-notice">{TAMPER_NOTICE} <small class="mono">{TAMPER_SOURCE}</small></p>}
      <p class="muted">Informational only, not legal advice.</p>
    </div>
  );
}

function StatusTab(p: { deal: Deal; save: Save }) {
  const d = p.deal;
  const [selling, setSelling] = useState(false);
  const [act, setAct] = useState(d.actual ?? { form: d.calc, salePrice: '', saleDate: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const moves = allowedMoves(d.status);
  const r = d.actual ? checkActuals(d.actual) : null;
  return (
    <div>
      <p>Status: <b data-testid="status-now">{d.status}</b></p>
      <div class="chips" data-testid="status-moves">
        {moves.map((m) => (
          <button data-testid={`move-${m}`} onClick={() => (m === 'sold' ? setSelling(true) : p.save({ ...d, status: m }))}>{m === 'passed' ? 'Pass' : `→ ${m}`}</button>
        ))}
      </div>
      {r && r.ok && d.status === 'sold' && (
        <div class="hero" data-testid="realized">
          <div class="muted">Realized profit</div>
          <div class={`big ${r.realized.profit < 0n ? 'loss' : 'gain'}`}>{formatMoney(r.realized.profit)}</div>
          <div>ROI {r.realized.roiBp === null ? 'n/a' : formatBp(r.realized.roiBp)} · {r.realized.daysHeld} days held · sold {r.realized.saleDate}</div>
          <div class="disclaimer">Based on the actual costs you entered.</div>
        </div>
      )}
      {selling && (
        <div class="card" data-testid="sold-form">
          <h2>Mark as sold</h2>
          <p class="muted">Sold needs the sale price, sale date and actual costs.</p>
          <Money label="Sale price $" name="salePrice" value={act.salePrice} onInput={(v) => setAct({ ...act, salePrice: v })} error={errs.salePrice} />
          <Field label="Sale date" name="saleDate" type="date" value={act.saleDate} onInput={(v) => setAct({ ...act, saleDate: v })} error={errs.saleDate} />
          <h3>Actual costs</h3>
          <CalcInputs form={act.form} onChange={(f) => setAct({ ...act, form: f })} listingUrl={d.listingUrl} />
          {Object.keys(errs).filter((k) => k.startsWith('actual.')).map((k) => <div class="err">{k.slice(7)}: {errs[k]}</div>)}
          <div class="row">
            <button class="primary" data-testid="confirm-sold" onClick={async () => {
              const c = checkActuals(act);
              if (!c.ok) { setErrs(c.errors); return; }
              if (await p.save({ ...d, status: 'sold', actual: act })) setSelling(false);
            }}>Save as sold</button>
            <button onClick={() => setSelling(false)}>Cancel</button>
          </div>
          <p class="disclaimer">{DISCLAIMER} for the estimate; realized numbers use what you enter here.</p>
        </div>
      )}
    </div>
  );
}
