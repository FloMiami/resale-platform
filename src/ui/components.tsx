import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { Store, StoreState } from '../sync/store';
import { validateUrl, LINK_ATTRS } from '../domain/url';

export function useStore(store: Store): StoreState {
  const [s, set] = useState(store.getState());
  useEffect(() => store.subscribe(set), [store]);
  return s;
}

export function Field(p: { label: string; value: string; onInput: (v: string) => void; error?: string; hint?: ComponentChildren; type?: 'text' | 'url' | 'date' | 'datetime-local' | 'search'; inputMode?: 'decimal' | 'numeric' | 'text' | 'url'; name?: string; placeholder?: string; autoFocus?: boolean }) {
  return (
    <label class="field">
      <span>{p.label} {p.hint}</span>
      <input name={p.name} type={(p.type ?? 'text') as 'text'} inputMode={p.inputMode} value={p.value} placeholder={p.placeholder} autoFocus={p.autoFocus}
        aria-invalid={p.error ? 'true' : undefined} onInput={(e) => p.onInput((e.target as HTMLInputElement).value)} />
      {p.error && <div class="err" role="alert">{p.error}</div>}
    </label>
  );
}

export const Money = (p: Omit<Parameters<typeof Field>[0], 'inputMode'>) => <Field {...p} inputMode="decimal" />;

export function Select<T extends string>(p: { label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void; name?: string; error?: string }) {
  return (
    <label class="field">
      <span>{p.label}</span>
      <select name={p.name} value={p.value} onChange={(e) => p.onChange((e.target as HTMLSelectElement).value as T)}>
        {p.options.map((o) => <option value={o.id}>{o.label}</option>)}
      </select>
      {p.error && <div class="err" role="alert">{p.error}</div>}
    </label>
  );
}

export function Banner(p: { kind?: 'info' | 'warn' | 'bad'; children: ComponentChildren; testid?: string }) {
  return <div class={`banner ${p.kind ?? ''}`} role="status" data-testid={p.testid}>{p.children}</div>;
}

/** An outbound link that is shown only after re-validation; never a frame, never a referrer. */
export function SafeLink(p: { url: string; children: ComponentChildren }) {
  const v = validateUrl(p.url);
  if (!v.ok) return <span class="muted">(invalid link hidden)</span>;
  return (
    <span>
      <a href={v.url} target={LINK_ATTRS.target} rel={LINK_ATTRS.rel} data-testid="open-link">{p.children}</a>
      {' '}<small class="mono">{v.host}</small>
      {v.warning && <div class="err">{v.warning}</div>}
    </span>
  );
}

export function Default() {
  return <span class="tag default" title="From research/heavy-equipment.md, 2026-12-09">research default</span>;
}
