// Quick-add (spec AC-4): type, make and model, bid; everything else optional.
import { useState } from 'preact/hooks';
import { EQUIPMENT_TYPES } from '../../config/checklists';
import { validateQuickAdd, type QuickAdd } from '../../domain/deal';
import type { Store } from '../../sync/store';
import { Field, Money } from '../components';
import { go } from '../nav';

export function AddDeal(p: { store: Store; onError: (m: string) => void }) {
  const [q, setQ] = useState<QuickAdd>({ type: '', makeModel: '', bid: '' });
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof QuickAdd) => (v: string) => setQ({ ...q, [k]: v });
  return (
    <div>
      <h1>Add a deal</h1>
      <div class="field"><span class="muted">Equipment type</span>
        <div class="chips" role="radiogroup" aria-label="Equipment type">
          {EQUIPMENT_TYPES.map((t) => <button type="button" role="radio" aria-checked={q.type === t.id ? 'true' : 'false'} aria-pressed={q.type === t.id ? 'true' : 'false'} data-testid={`type-${t.id}`} onClick={() => setQ({ ...q, type: t.id })}>{t.label}</button>)}
        </div>
        {errs.type && <div class="err" role="alert">{errs.type}</div>}
      </div>
      <Field label="Make and model" name="makeModel" value={q.makeModel} onInput={set('makeModel')} error={errs.makeModel} />
      <Money label="Hammer or current bid $" name="bid" value={q.bid} onInput={set('bid')} error={errs.bid} />
      <details>
        <summary>More details (optional)</summary>
        <Field label="Listing link" name="listingUrl" type="url" inputMode="url" value={q.listingUrl ?? ''} onInput={set('listingUrl')} error={errs.listingUrl} />
        <div class="grid2">
          <Field label="Year" name="year" inputMode="numeric" value={q.year ?? ''} onInput={set('year')} error={errs.year} />
          <Field label="Hours" name="hours" inputMode="numeric" value={q.hours ?? ''} onInput={set('hours')} error={errs.hours} />
        </div>
        <Field label="Location" name="location" value={q.location ?? ''} onInput={set('location')} />
        <div class="grid2">
          <Field label="Auction ends" name="auctionEnd" type="datetime-local" value={q.auctionEnd ?? ''} onInput={set('auctionEnd')} />
          <Field label="Time zone" name="auctionTz" placeholder="CST" value={q.auctionTz ?? ''} onInput={set('auctionTz')} />
        </div>
        <Field label="Engine tier" name="engineTier" value={q.engineTier ?? ''} onInput={set('engineTier')} />
        <Field label="Serial or VIN" name="serial" value={q.serial ?? ''} onInput={set('serial')} />
        <Field label="Notes" name="notes" value={q.notes ?? ''} onInput={set('notes')} />
      </details>
      <div class="row">
        <button class="primary" data-testid="save-deal" onClick={async () => {
          const r = validateQuickAdd(q);
          if (!r.ok) { setErrs(r.errors); return; }
          try {
            const id = await p.store.put('deal', null, r.deal);
            go({ s: 'deal', id }, true);
          } catch (e) { p.onError((e as Error).message); }
        }}>Save deal</button>
        <button onClick={() => history.back()}>Cancel</button>
      </div>
      <p class="muted">New deals start with the research defaults for fees and costs. Edit them on the calculator.</p>
    </div>
  );
}
