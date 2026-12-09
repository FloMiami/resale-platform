#!/usr/bin/env python3
"""Self-contained money oracle for spec v1-equipment-tracker (C-8, AC-2).
Decimal only, no imports outside the standard library, runs from any working directory.
Exit 0 = every expected figure matches the spec. Never edit expected values to match code."""
from decimal import Decimal as D, ROUND_HALF_UP, ROUND_CEILING
from pathlib import Path

HERE = Path(__file__).resolve().parent
SPEC = HERE.parent / "spec.md"
CENT = D("0.01")

def c(x):
    return x.quantize(CENT, ROUND_HALF_UP)

def costs(hammer, tax_rate, haul, insp, recon, apr=D("0.10"), days=60, prem_rate=D("0.10")):
    prem = c(hammer * prem_rate)
    pp = hammer + prem
    tax = c(pp * tax_rate)
    cash = pp + tax + haul + insp + recon
    interest = c(cash * apr * days / 365)
    return dict(prem=prem, tax=tax, interest=interest, total=cash + interest)

def whole_bands(bands):
    """bands: list of (lower_bound, rate), ascending; one rate applies to the whole price."""
    def fee(p):
        rate = [r for lo, r in bands if p >= lo][-1]
        return c(rate * p)
    return fee

def profit(sale, total, fee=lambda p: D(0)):
    return sale - fee(sale) - total

def roi(net, total):
    return (net / total * 100).quantize(CENT, ROUND_HALF_UP)

def break_even(total, bands):
    """Smallest cent P with profit >= 0 at P and every higher price.
    Band by band: within one band profit never decreases, so the answer is the smallest
    in-band solution of a band such that every higher band's lowest price also has profit >= 0."""
    fee = whole_bands(bands)
    f = lambda p: profit(p, total, fee)
    edges = [lo for lo, _ in bands] + [None]
    best = None
    for i in range(len(bands) - 1, -1, -1):
        lo, rate = bands[i]
        hi = edges[i + 1]
        if rate >= 1:
            return None  # m8: no break-even
        p = max(lo, (total / (1 - rate)).quantize(CENT, ROUND_CEILING))
        while p - CENT >= lo and f(p - CENT) >= 0:
            p -= CENT
        while f(p) < 0:
            p += CENT
        if hi is not None and p >= hi:
            break  # no solution inside this band
        best = p
        if f(lo) < 0:
            break  # the band's own start is negative, lower bands can't qualify
    return best

def main():
    assert SPEC.exists(), f"spec not found at {SPEC}"
    V, F = D(6900), D(15000)
    LOW = costs(V, D(0), D(1750), D(550), D(1700))
    HIGH = costs(V, D("0.1025"), D(2500), D(550), D(2700))
    FA = costs(F, D(0), D(1750), D(550), D(1700))
    FB = costs(F, D("0.1025"), D(1750), D(550), D(1700))
    FC = costs(F, D("0.1025"), D(1750), D(550), D(3700))
    cons = [(D(0), D("0.15"))]
    fee15 = whole_bands(cons)
    checks = []
    def eq(name, got, exp):
        checks.append((name, str(got), exp, str(got) == exp))
    for tag, k, total, interest, tax in (("LOW", LOW, "11780.52", "190.52", "0.00"), ("HIGH", HIGH, "14350.06", "232.08", "777.98")):
        eq(f"vermeer_{tag}_premium", k["prem"], "690.00")
        eq(f"vermeer_{tag}_tax", k["tax"], tax)
        eq(f"vermeer_{tag}_interest", k["interest"], interest)
        eq(f"vermeer_{tag}_total", k["total"], total)
    exp = {("LOW", 16499): ("4718.48", "40.05"), ("LOW", 17900): ("6119.48", "51.95"), ("LOW", 12000): ("219.48", "1.86"),
           ("HIGH", 16499): ("2148.94", "14.98"), ("HIGH", 17900): ("3549.94", "24.74"), ("HIGH", 12000): ("-2350.06", "-16.38")}
    for (tag, sale), (pr, ro) in exp.items():
        k = LOW if tag == "LOW" else HIGH
        n = profit(D(sale), k["total"])
        eq(f"vermeer_{tag}_{sale}_profit", n, pr)
        eq(f"vermeer_{tag}_{sale}_roi", roi(n, k["total"]), ro)
    for tag, k, pr, ro, be in (("LOW", LOW, "2243.63", "19.05", "13859.43"), ("HIGH", HIGH, "-325.91", "-2.27", "16882.42")):
        eq(f"vermeer_{tag}_cons15_sellcost", fee15(D(16499)), "2474.85")
        n = profit(D(16499), k["total"], fee15)
        eq(f"vermeer_{tag}_cons15_profit", n, pr)
        eq(f"vermeer_{tag}_cons15_roi", roi(n, k["total"]), ro)
        b = break_even(k["total"], cons)
        eq(f"be_{tag.lower()}_edge_breakeven", b, be)
        eq(f"be_{tag.lower()}_edge_profit_at", profit(b, k["total"], fee15), "0.00")
        eq(f"be_{tag.lower()}_edge_profit_minus_1c", profit(b - CENT, k["total"], fee15), "-0.01")
    for tag, k, interest, total, pr, ro in (("a", FA, "336.99", "20836.99", "4163.01", "19.98"),
                                            ("b", FB, "364.79", "22556.04", "2443.96", "10.84"),
                                            ("c", FC, "397.66", "24588.91", "411.09", "1.67")):
        eq(f"friend_{tag}_premium", k["prem"], "1500.00")
        eq(f"friend_{tag}_interest", k["interest"], interest)
        eq(f"friend_{tag}_total", k["total"], total)
        n = profit(D(25000), k["total"])
        eq(f"friend_{tag}_profit", n, pr)
        eq(f"friend_{tag}_roi", roi(n, k["total"]), ro)
    eq("friend_b_tax", FB["tax"], "1691.25")
    T = D("18200.00")
    wb = [(D(0), D("0.08")), (D(20000), D("0.10"))]
    fwb = whole_bands(wb)
    eq("be_whole_band_profit_19999.99", profit(D("19999.99"), T, fwb), "199.99")
    eq("be_whole_band_profit_20000.00", profit(D("20000.00"), T, fwb), "-200.00")
    b = break_even(T, wb)
    eq("be_whole_band_breakeven", b, "20222.22")
    eq("be_whole_band_profit_at", profit(b, T, fwb), "0.00")
    eq("be_whole_band_profit_minus_1c", profit(b - CENT, T, fwb), "-0.01")
    eq("be_none_when_rate_100pct", break_even(T, [(D(0), D(1))]), "None")
    bad = 0
    for name, got, exp_, ok in checks:
        bad += not ok
        print(f"{'OK  ' if ok else 'FAIL'} {name}: {got}" + ("" if ok else f" (spec {exp_})"))
    print(f"{len(checks) - bad}/{len(checks)} checks passed")
    raise SystemExit(1 if bad else 0)

if __name__ == "__main__":
    main()
