// Profit calculator UI (spec AC-1, AC-3). Results first and large; every profit figure carries the disclaimer.
import { formatBp, formatMoney } from '../../money/cents';
import { costs, DISCLAIMER, sale } from '../../money/calc';
import { breakEven } from '../../money/breakeven';
import { validateCalc, type CalcForm } from '../../money/validate';
import { describeRule, type FeeRuleSpec } from '../../money/feeRule';
import { PREFILLS } from '../../config/prefills';
import { CHECK_LOT_PAGE, PRESETS, PRESETS_AS_OF, presetWarning, suggestForUrl } from '../../config/presets';
import type { Deal } from '../../domain/schema';
import { Default, Field, Money, Select } from '../components';

const pct = (bp: bigint | null) => (bp === null ? 'n/a' : formatBp(bp));
const cls = (c: bigint) => (c < 0n ? 'loss' : 'gain');

export function Results(p: { form: CalcForm; basis: Deal['basis'] }) {
  const v = validateCalc(p.form);
  if (!v.ok) {
    return (
      <div class="hero" data-testid="results">
        <p><b>Fix the highlighted inputs to see the numbers.</b></p>
        <ul>{Object.entries(v.errors).map(([k, m]) => <li class="err">{k}: {m}</li>)}</ul>
      </div>
    );
  }
  const c = costs(v.inputs);
  const be = breakEven(v.inputs, c.totalCost);
  const scen = (['low', 'expected', 'high'] as const).map((k) => ({ k, price: v.prices[k], r: v.prices[k] === null ? null : sale(v.inputs, c, v.prices[k]!) }));
  const exp = scen[1].r;
  return (
    <div class="hero" data-testid="results">
      <div class="muted">Expected net profit</div>
      <div class={`big ${exp ? cls(exp.netProfit) : ''}`} data-testid="expected-profit">{exp ? formatMoney(exp.netProfit) : 'Enter resale prices'}</div>
      {exp && <div>ROI <b data-testid="expected-roi">{pct(exp.roiBp)}</b></div>}
      <div class="disclaimer" data-testid="disclaimer">{DISCLAIMER}</div>
      <div class="row">
        <div>Total cost <b data-testid="total-cost">{formatMoney(c.totalCost)}</b></div>
        <div>Break-even <b data-testid="break-even">{be === null ? 'n/a' : formatMoney(be)}</b></div>
      </div>
      <div class="scen">
        {scen.map((s) => (
          <div data-testid={`scenario-${s.k}`}>
            <small>{s.k === 'expected' ? 'Expected' : s.k === 'low' ? 'Low' : 'High'}{s.price !== null ? ` @ ${formatMoney(s.price)}` : ''}</small>
            {s.r ? (<>
              <div class={`v ${cls(s.r.netProfit)}`}>{formatMoney(s.r.netProfit)}</div>
              <small>ROI {pct(s.r.roiBp)}</small><br />
              <small>Cost {formatMoney(c.totalCost)}</small><br />
              <small>Break-even {be === null ? 'n/a' : formatMoney(be)}</small><br />
              <small class="muted" data-testid={`basis-${s.k}`}>{p.basis[s.k] === 'typed' ? 'typed in' : p.basis[s.k]}</small>
              <div class="disclaimer">{DISCLAIMER}</div>
            </>) : <div class="muted">No price</div>}
          </div>
        ))}
      </div>
      <details>
        <summary>Cost breakdown</summary>
        <table>
          {([['Buyer’s premium', c.premium], ['Purchase price', c.purchasePrice], ['Tax', c.tax], ['Doc fees', c.docFees], ['Hauling', c.hauling], ['Inspection', c.inspection], ['Reconditioning', c.recon], ['Other costs', c.otherCosts], ['Cash in', c.cashIn], ['Interest', c.interest], ['Storage and insurance', c.storage], ['Total cost', c.totalCost]] as const).map(([l, x]) => (
            <tr><td>{l}</td><td class="num">{formatMoney(x)}</td></tr>
          ))}
        </table>
      </details>
    </div>
  );
}

function RuleEditor(p: { label: string; value: FeeRuleSpec; onChange: (v: FeeRuleSpec) => void; presets?: boolean; error?: string; listingUrl?: string }) {
  const today = new Date();
  const presetId = PRESETS.find((x) => JSON.stringify(x.rule) === JSON.stringify(p.value))?.id ?? '';
  const mode = presetId ? 'preset' : p.value.type;
  const sug = p.presets && p.listingUrl ? suggestForUrl(p.listingUrl) : { kind: 'none' as const };
  return (
    <div class="card">
      <b>{p.label}</b> {p.presets && JSON.stringify(p.value) === JSON.stringify({ type: 'percent', rate: PREFILLS.premiumPercent }) && <Default />}
      <div class="muted">{describeRule(p.value)}</div>
      {sug.kind === 'varies' && <p class="banner warn" data-testid="varies">{sug.name}: {sug.text}</p>}
      {sug.kind === 'presets' && !presetId && (
        <div class="banner" data-testid="preset-suggestion">
          Suggested for this link ({CHECK_LOT_PAGE}):
          <div class="chips">{sug.presets.map((x) => <button type="button" onClick={() => p.onChange(x.rule)}>Use {x.auction}</button>)}</div>
        </div>
      )}
      <Select label="Type" value={mode as string} onChange={(m) => {
        if (m === 'none') p.onChange({ type: 'none' });
        else if (m === 'flat') p.onChange({ type: 'flat', amount: '0' });
        else if (m === 'percent') p.onChange({ type: 'percent', rate: '10' });
        else if (m === 'preset') p.onChange(PRESETS[0].rule);
      }} options={[...(p.presets ? [{ id: 'preset', label: 'Auction preset' }] : []), { id: 'percent', label: 'Percent' }, { id: 'flat', label: 'Flat amount' }, { id: 'none', label: 'None' }, ...(p.value.type === 'bands' && !presetId ? [{ id: 'bands', label: 'Bands' }] : [])]} />
      {mode === 'preset' && (
        <>
          <Select label="Preset" value={presetId} onChange={(id) => p.onChange(PRESETS.find((x) => x.id === id)!.rule)} options={PRESETS.map((x) => ({ id: x.id, label: x.auction }))} />
          {(() => {
            const pr = PRESETS.find((x) => x.id === presetId)!;
            const w = presetWarning(pr, today);
            return (
              <div data-testid="preset-info">
                <p><b>{CHECK_LOT_PAGE}</b>. {pr.note}</p>
                <p class="muted">Band mode: {pr.bandMode}. Presets as of {PRESETS_AS_OF}. Source: <span class="mono">{pr.sourceUrl ?? 'none'}</span></p>
                {w && <p class="banner warn" data-testid="preset-unverified">{w}</p>}
              </div>
            );
          })()}
        </>
      )}
      {p.value.type === 'percent' && !presetId && (
        <div class="grid2">
          <Field label="Rate %" inputMode="decimal" value={p.value.rate} onInput={(v) => p.onChange({ ...(p.value as Extract<FeeRuleSpec, { type: 'percent' }>), rate: v })} />
          <Money label="Minimum $" value={p.value.min ?? ''} onInput={(v) => p.onChange({ ...(p.value as Extract<FeeRuleSpec, { type: 'percent' }>), min: v })} />
          <Money label="Cap $" value={p.value.cap ?? ''} onInput={(v) => p.onChange({ ...(p.value as Extract<FeeRuleSpec, { type: 'percent' }>), cap: v })} />
        </div>
      )}
      {p.value.type === 'flat' && <Money label="Amount $" value={p.value.amount} onInput={(v) => p.onChange({ type: 'flat', amount: v })} />}
      {p.error && <div class="err" role="alert">{p.error}</div>}
    </div>
  );
}

export function CalcInputs(p: { form: CalcForm; onChange: (f: CalcForm) => void; listingUrl: string }) {
  const f = p.form;
  const v = validateCalc(f);
  const e = v.ok ? {} : v.errors;
  const set = <K extends keyof CalcForm>(k: K) => (x: CalcForm[K]) => p.onChange({ ...f, [k]: x });
  const dflt = (k: keyof typeof PREFILLS, val: string) => (val === PREFILLS[k] ? <Default /> : null);
  return (
    <div data-testid="calc-inputs">
      <h3>Buy side</h3>
      <Money label="Hammer or current bid $" name="hammer" value={f.hammer} onInput={set('hammer')} error={e.hammer} />
      <RuleEditor label="Buyer’s premium" value={f.premium} onChange={set('premium')} presets error={e.premium} listingUrl={p.listingUrl} />
      <Select label="Sales tax" name="taxMode" value={f.taxMode} onChange={set('taxMode')} options={[{ id: 'rate', label: 'Tax rate' }, { id: 'override', label: 'Exact tax amount' }, { id: 'exempt', label: 'Exempt' }]} />
      {f.taxMode === 'rate' && <Field label="Tax rate %" name="taxRate" inputMode="decimal" value={f.taxRate} onInput={set('taxRate')} error={e.taxRate} hint={dflt('taxPercent', f.taxRate)} />}
      {f.taxMode === 'override' && <Money label="Tax amount $" name="taxOverride" value={f.taxOverride} onInput={set('taxOverride')} error={e.taxOverride} />}
      <Money label="Doc fees $ (untaxed)" name="docFees" value={f.docFees} onInput={set('docFees')} error={e.docFees} />
      <Select label="Hauling" name="haulMode" value={f.haulMode} onChange={set('haulMode')} options={[{ id: 'flat', label: 'Flat' }, { id: 'miles', label: 'Miles × rate' }]} />
      {f.haulMode === 'flat'
        ? <Money label="Haul $" name="haulFlat" value={f.haulFlat} onInput={set('haulFlat')} error={e.haulFlat} hint={dflt('haulFlat', f.haulFlat)} />
        : <div class="grid2">
            <Field label="Miles" name="haulMiles" inputMode="numeric" value={f.haulMiles} onInput={set('haulMiles')} error={e.haulMiles} />
            <Money label="$ per mile" name="haulPerMile" value={f.haulPerMile} onInput={set('haulPerMile')} error={e.haulPerMile} hint={dflt('haulPerMile', f.haulPerMile)} />
          </div>}
      <Money label="Inspection $" name="inspection" value={f.inspection} onInput={set('inspection')} error={e.inspection} hint={dflt('inspection', f.inspection)} />
      <div class="card">
        <b>Reconditioning</b>
        {f.recon.map((l, i) => (
          <div class="grid2">
            <Field label="Item" value={l.label} onInput={(x) => set('recon')(f.recon.map((r, j) => (j === i ? { ...r, label: x } : r)))} />
            <Money label="$" value={l.amount} onInput={(x) => set('recon')(f.recon.map((r, j) => (j === i ? { ...r, amount: x } : r)))} error={e[`recon.${i}`]} />
          </div>
        ))}
        <div class="row">
          <button type="button" onClick={() => set('recon')([...f.recon, { label: '', amount: '' }])}>Add a line</button>
          {f.recon.length > 0 && <button type="button" class="ghost" onClick={() => set('recon')(f.recon.slice(0, -1))}>Remove last</button>}
        </div>
      </div>
      <div class="grid2">
        <Field label="Holding days" name="holdingDays" inputMode="numeric" value={f.holdingDays} onInput={set('holdingDays')} error={e.holdingDays} hint={dflt('holdingDays', f.holdingDays)} />
        <Field label="APR %" name="apr" inputMode="decimal" value={f.apr} onInput={set('apr')} error={e.apr} hint={dflt('aprPercent', f.apr)} />
      </div>
      <Money label="Storage and insurance $ per month" name="storageMonthly" value={f.storageMonthly} onInput={set('storageMonthly')} error={e.storageMonthly} hint={dflt('storageMonthly', f.storageMonthly)} />
      <Money label="Other costs $" name="otherCosts" value={f.otherCosts} onInput={set('otherCosts')} error={e.otherCosts} />
      <h3>Sell side</h3>
      <RuleEditor label="Consignment fee" value={f.consignment} onChange={set('consignment')} error={e.consignment} />
      <Money label="Listing fees $" name="listingFees" value={f.listingFees} onInput={set('listingFees')} error={e.listingFees} />
      <Money label="Other selling costs $" name="otherSelling" value={f.otherSelling} onInput={set('otherSelling')} error={e.otherSelling} />
      <h3>Resale prices</h3>
      <div class="grid2">
        <Money label="Low $" name="low" value={f.low} onInput={set('low')} error={e.low} />
        <Money label="Expected $" name="expected" value={f.expected} onInput={set('expected')} error={e.expected} />
      </div>
      <Money label="High $" name="high" value={f.high} onInput={set('high')} error={e.high} />
      <p class="muted">Fields marked <Default /> start from the 2026-12-09 research (research/heavy-equipment.md). Change them to match the lot page and your quotes.</p>
    </div>
  );
}
