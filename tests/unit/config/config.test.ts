import { describe, expect, it } from 'vitest';
import { PRESETS, presetWarning, suggestForUrl, VARIES_TEXT } from '../../../src/config/presets';
import { checklistFor, GENERIC_CHECKLIST, TYPE_CHECKLISTS } from '../../../src/config/checklists';
import { EMISSIONS_NOTICES, MACHINE_CLASSES, noticeFor, TAMPER_NOTICE } from '../../../src/config/emissions';
import { compileRule } from '../../../src/money/feeRule';

describe('preset_declares_band_mode', () => {
  it('every preset compiles, states its band mode, and banded rules match it', () => {
    for (const p of PRESETS) {
      expect(compileRule(p.rule).ok, p.id).toBe(true);
      expect(['whole', 'marginal', 'n/a']).toContain(p.bandMode);
      if (p.rule.type === 'bands') expect(p.rule.mode).toBe(p.bandMode);
      else expect(p.bandMode).toBe('n/a');
    }
    expect(PRESETS.find((p) => p.id === 'ritchie-bros')!.bandMode).toBe('whole');
  });
});

describe('preset_stale_warns', () => {
  const pw = PRESETS.find((p) => p.id === 'purple-wave')!;
  it('fresh preset has no warning; >90 days or no source warns "unverified"', () => {
    expect(presetWarning(pw, new Date('2026-12-10T12:00:00Z'))).toBeNull();
    expect(presetWarning(pw, new Date('2027-03-09T12:00:00Z'))).toBeNull();
    expect(presetWarning(pw, new Date('2027-03-10T12:00:00Z'))).toMatch(/^unverified/);
    expect(presetWarning({ ...pw, sourceUrl: null }, new Date('2026-12-10'))).toMatch(/^unverified/);
  });
  it('the snippet-only Ritchie Bros preset ships unverified', () => {
    expect(presetWarning(PRESETS.find((p) => p.id === 'ritchie-bros')!, new Date('2026-12-10'))).toMatch(/^unverified/);
  });
});

describe('preset_suggest_by_host', () => {
  it('string match on host only', () => {
    const s = suggestForUrl('https://www.purplewave.com/auction/261209/item/AB1234');
    expect(s.kind === 'presets' && s.presets.map((p) => p.id)).toEqual(['purple-wave']);
    const b = suggestForUrl('https://www.bigiron.com/Lots/x');
    expect(b.kind === 'presets' && b.presets.length).toBe(2);
    expect(suggestForUrl('https://www.govdeals.com/asset/1')).toEqual({ kind: 'varies', name: 'GovDeals', text: VARIES_TEXT });
    expect(suggestForUrl('https://www.publicsurplus.com/x').kind).toBe('varies');
    expect(suggestForUrl('https://www.proxibid.com/x').kind).toBe('varies');
    expect(suggestForUrl('https://notpurplewave.com/').kind).toBe('none');
    expect(suggestForUrl('https://purplewave.com.evil.example/').kind).toBe('none');
    expect(suggestForUrl('garbage').kind).toBe('none');
  });
});

describe('checklists', () => {
  it('checklist_generic_present', () => {
    const ids = GENERIC_CHECKLIST.map((i) => i.id);
    expect(ids).toEqual(['title', 'ucc', 'serial', 'inspection', 'fees', 'deadlines', 'transport-ins']);
  });
  it('checklist_by_type', () => {
    expect(checklistFor('chipper').map((i) => i.id)).toEqual(expect.arrayContaining(['no-title', 'portable-permit']));
    expect(checklistFor('skid').map((i) => i.id)).toEqual(expect.arrayContaining(['engine-tier', 'hours']));
    expect(checklistFor('bucket').map((i) => i.id)).toEqual(expect.arrayContaining(['dielectric', 'boom']));
    expect(checklistFor('other').length).toBe(GENERIC_CHECKLIST.length);
    expect(TYPE_CHECKLISTS.chipper.find((i) => i.id === 'no-title')!.warning).toBe(true);
  });
  it('checklist_content_has_source', () => {
    for (const t of ['chipper', 'skid', 'bucket', 'other'] as const) {
      for (const i of checklistFor(t)) {
        expect(i.sourceUrl).toMatch(/^https:\/\//);
        expect(i.reviewedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });
});

describe('emissions', () => {
  it('emissions_notice_per_class', () => {
    expect(MACHINE_CLASSES.map((c) => c.id)).toEqual(['offroad', 'portable', 'onroad']);
    for (const c of MACHINE_CLASSES) {
      const n = noticeFor(c.id);
      expect(n.text).toMatch(/may be subject to California rules/);
      expect(n.text).toMatch(/confirm with CARB and your local air district/i);
      expect(n.sourceUrl).toMatch(/^https:\/\/ww2\.arb\.ca\.gov\//);
      expect(n.reviewedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(n.text).not.toMatch(/\b(is illegal|you must|is required|is exempt)\b/i);
    }
    expect(new Set(Object.values(EMISSIONS_NOTICES).map((n) => n.text)).size).toBe(3);
  });
  it('tamper_notice', () => expect(TAMPER_NOTICE).toBe('Removing or disabling emissions controls may violate federal and state law.'));
});
