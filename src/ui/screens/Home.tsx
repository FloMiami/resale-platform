import type { Deal, PlainRecord } from '../../domain/schema';
import { validateCalc } from '../../money/validate';
import { costs, sale, DISCLAIMER } from '../../money/calc';
import { formatMoney } from '../../money/cents';
import { EQUIPMENT_TYPES } from '../../config/checklists';
import { go } from '../nav';

function expected(d: Deal): string | null {
  const v = validateCalc(d.calc);
  if (!v.ok || v.prices.expected === null) return null;
  return formatMoney(sale(v.inputs, costs(v.inputs), v.prices.expected).netProfit);
}

export function Home(p: { records: Map<string, PlainRecord> }) {
  const deals = [...p.records.values()].filter((r) => r.kind === 'deal' && !r.deleted && r.body)
    .sort((a, b) => ((b.body as Deal).createdAt - (a.body as Deal).createdAt)) as PlainRecord<Deal>[];
  return (
    <div>
      <h1>Deals</h1>
      {deals.length === 0 && (
        <div class="card"><p><b>No deals yet.</b></p><p class="muted">Tap “Add deal” to type in a machine and its bid. Nothing is fetched from auction sites.</p></div>
      )}
      {deals.map((r) => {
        const d = r.body!;
        const e = expected(d);
        return (
          <button class="card tap" data-testid="deal-card" onClick={() => go({ s: 'deal', id: r.id })}>
            <div class="row"><b>{d.makeModel}</b><span class="tag">{d.status}</span></div>
            <small class="muted">{EQUIPMENT_TYPES.find((t) => t.id === d.type)?.label}{d.calc.hammer && ` · bid $${d.calc.hammer}`}</small>
            {e && <div>Expected profit <b>{e}</b> <small class="muted">({DISCLAIMER})</small></div>}
          </button>
        );
      })}
      <button class="primary fab" data-testid="add-deal" onClick={() => go({ s: 'add' })}>+ Add deal</button>
    </div>
  );
}
