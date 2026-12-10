// Realized P&L (spec AC-8): sold deals only, with a date range.
import { useState } from 'preact/hooks';
import type { Deal, PlainRecord } from '../../domain/schema';
import { pnl } from '../../domain/pnl';
import { formatBp, formatMoney } from '../../money/cents';
import { Field } from '../components';
import { go } from '../nav';

export function Pnl(p: { records: Map<string, PlainRecord> }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const deals = [...p.records.values()].filter((r) => r.kind === 'deal' && !r.deleted && r.body).map((r) => ({ id: r.id, deal: r.body as Deal }));
  const r = pnl(deals, from, to);
  return (
    <div>
      <h1>Profit and loss</h1>
      <div class="grid2">
        <Field label="From" name="from" type="date" value={from} onInput={setFrom} />
        <Field label="To" name="to" type="date" value={to} onInput={setTo} />
      </div>
      <div class="hero" data-testid="pnl-totals">
        <div class="muted">{r.count} sold deal{r.count === 1 ? '' : 's'}</div>
        <div class={`big ${r.totalProfit < 0n ? 'loss' : 'gain'}`} data-testid="pnl-total-profit">{formatMoney(r.totalProfit)}</div>
        <div>ROI {r.totalRoiBp === null ? 'n/a' : formatBp(r.totalRoiBp)} on {formatMoney(r.totalCost)} total cost</div>
        <div class="disclaimer">Only sold deals count. Realized numbers use the actual costs you entered.</div>
      </div>
      <table data-testid="pnl-table">
        <tr><th>Deal</th><th class="num">Profit</th><th class="num">ROI</th><th class="num">Days</th><th class="num">vs estimate</th></tr>
        {r.rows.map((x) => (
          <tr>
            <td><button class="ghost" onClick={() => go({ s: 'deal', id: x.id })}>{x.deal.makeModel}</button><br /><small class="muted">{x.realized.saleDate}</small></td>
            <td class="num">{formatMoney(x.realized.profit)}</td>
            <td class="num">{x.realized.roiBp === null ? 'n/a' : formatBp(x.realized.roiBp)}</td>
            <td class="num">{x.realized.daysHeld}</td>
            <td class="num">{x.variance === null ? 'n/a' : formatMoney(x.variance)}</td>
          </tr>
        ))}
      </table>
    </div>
  );
}
