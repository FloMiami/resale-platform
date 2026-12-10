#!/usr/bin/env python3
"""Generates tests/fixtures/calc_table.json with an independent Decimal model of spec C-8.
Run by hand only when adding cases (CI never runs Python). Never edit outputs to match the app."""
import json
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path

C = D("0.01")
def r(x): return x.quantize(C, ROUND_HALF_UP)

def fee(rule, x):
    t = rule["type"]
    if t == "none": return D(0)
    if t == "flat": return D(rule["amount"].replace(",", ""))
    if t == "percent":
        f = r(x * D(rule["rate"]) / 100)
        if rule.get("min"): f = max(f, D(rule["min"].replace(",", "")))
        if rule.get("cap"): f = min(f, D(rule["cap"].replace(",", "")))
        return f
    bands = [(D(b["from"].replace(",", "")), b) for b in rule["bands"]]
    if rule["mode"] == "whole":
        b = [b for lo, b in bands if x >= lo][-1]
        if b.get("flat"): return D(b["flat"].replace(",", ""))
        f = r(x * D(b["rate"]) / 100)
        if b.get("min"): f = max(f, D(b["min"].replace(",", "")))
        return f
    tot = D(0)
    for i, (lo, b) in enumerate(bands):
        hi = bands[i + 1][0] if i + 1 < len(bands) else None
        if x <= lo: continue
        top = x if hi is None or x < hi else hi
        tot += (top - lo) * D(b["rate"]) / 100
    return r(tot)

def m(s): return D(s.replace(",", "")) if s.strip() else D(0)

BASE = dict(hammer="0", premium={"type": "none"}, taxMode="exempt", taxRate="", taxOverride="", docFees="0",
            haulMode="flat", haulFlat="0", haulMiles="", haulPerMile="0", inspection="0", recon=[], holdingDays="0",
            apr="0", storageMonthly="0", otherCosts="0", consignment={"type": "none"}, listingFees="0", otherSelling="0")

def model(f, sale):
    h = m(f["hammer"]); prem = fee(f["premium"], h); pp = h + prem
    tax = D(0) if f["taxMode"] == "exempt" else (m(f["taxOverride"]) if f["taxMode"] == "override" else r(pp * D(f["taxRate"]) / 100))
    haul = m(f["haulFlat"]) if f["haulMode"] == "flat" else D(int(f["haulMiles"])) * m(f["haulPerMile"])
    cash = pp + tax + m(f["docFees"]) + haul + m(f["inspection"]) + sum((m(x["amount"]) for x in f["recon"]), D(0)) + m(f["otherCosts"])
    days = D(int(f["holdingDays"]))
    interest = r(cash * D(f["apr"]) / 100 * days / 365)
    storage = r(m(f["storageMonthly"]) * days / 30)
    total = cash + interest + storage
    sell = fee(f["consignment"], sale) + m(f["listingFees"]) + m(f["otherSelling"])
    net = sale - sell - total
    roi = "n/a" if total == 0 else str((net / total * 100).quantize(C, ROUND_HALF_UP)) + "%"
    return dict(premium=str(prem), tax=str(tax), interest=str(interest), storage=str(storage), total=str(total),
                sellingCost=str(sell), profit=str(net), roi=roi)

P = lambda rate, **k: dict(type="percent", rate=rate, **k)
WB = dict(type="bands", mode="whole", bands=[dict(**{"from": "0"}, rate="8"), dict(**{"from": "20,000"}, rate="10")])
MB = dict(type="bands", mode="marginal", bands=[dict(**{"from": "0"}, rate="8"), dict(**{"from": "20,000"}, rate="10")])
RB = dict(type="bands", mode="whole", bands=[dict(**{"from": "0"}, rate="10", min="100"), dict(**{"from": "30,000.01"}, rate="5.5", min="3,000"), dict(**{"from": "75,000.01"}, flat="4,125")])
cases = [
    ("zero costs, ROI n/a", {}, "0"),
    ("zero costs, sale only", {}, "500"),
    ("loss with zero sale", dict(hammer="1,000"), "0"),
    ("flat premium", dict(hammer="5,000", premium=dict(type="flat", amount="250")), "6000"),
    ("percent premium", dict(hammer="5,000", premium=P("10")), "6000"),
    ("percent premium with min hit", dict(hammer="500", premium=P("10", min="100")), "1000"),
    ("percent premium with min not hit", dict(hammer="5,000", premium=P("10", min="100")), "6000"),
    ("percent premium with cap hit", dict(hammer="25,000", premium=P("10", cap="1,000")), "30000"),
    ("percent premium with cap hit 2500", dict(hammer="40,000", premium=P("10", cap="2,500")), "45000"),
    ("percent premium below cap", dict(hammer="9,000", premium=P("10", cap="1,000")), "12000"),
    ("whole bands premium low band", dict(hammer="19,999.99", premium=WB), "25000"),
    ("whole bands premium high band", dict(hammer="20,000", premium=WB), "25000"),
    ("marginal bands premium", dict(hammer="30,000", premium=MB), "35000"),
    ("RB bands low with min", dict(hammer="500", premium=RB), "2000"),
    ("RB bands at 30000", dict(hammer="30,000", premium=RB), "40000"),
    ("RB bands middle", dict(hammer="60,000", premium=RB), "70000"),
    ("RB bands flat top", dict(hammer="200,000", premium=RB), "220000"),
    ("tax exempt", dict(hammer="10,000", premium=P("10"), taxMode="exempt", taxRate="10.25"), "15000"),
    ("tax rate", dict(hammer="10,000", premium=P("10"), taxMode="rate", taxRate="10.25"), "15000"),
    ("tax override", dict(hammer="10,000", premium=P("10"), taxMode="override", taxOverride="812.34"), "15000"),
    ("tax rate half-cent rounding", dict(hammer="0.10", taxMode="rate", taxRate="5"), "1"),
    ("premium half-cent rounding", dict(hammer="0.05", premium=P("10")), "1"),
    ("haul flat", dict(hammer="1,000", haulFlat="1,750"), "4000"),
    ("haul miles", dict(hammer="1,000", haulMode="miles", haulMiles="500", haulPerMile="3.61"), "4000"),
    ("haul miles zero", dict(hammer="1,000", haulMode="miles", haulMiles="0", haulPerMile="3.61"), "4000"),
    ("doc fees untaxed", dict(hammer="10,000", taxMode="rate", taxRate="10", docFees="125"), "12000"),
    ("inspection and recon lines", dict(hammer="3,000", inspection="550", recon=[dict(label="a", amount="1,200"), dict(label="b", amount="333.33")]), "8000"),
    ("other costs", dict(hammer="3,000", otherCosts="99.99"), "4000"),
    ("interest", dict(hammer="10,000", holdingDays="60", apr="10"), "12000"),
    ("interest half-cent rounding", dict(hammer="18.25", holdingDays="1", apr="10"), "20"),
    ("interest one year", dict(hammer="10,000", holdingDays="365", apr="12.5"), "12000"),
    ("storage", dict(hammer="10,000", holdingDays="45", storageMonthly="200"), "12000"),
    ("storage half-cent rounding", dict(hammer="10", holdingDays="1", storageMonthly="0.15"), "20"),
    ("consignment percent", dict(hammer="10,000", consignment=P("15")), "16499"),
    ("consignment percent with min", dict(hammer="100", consignment=P("10", min="250")), "1000"),
    ("consignment whole bands below edge", dict(hammer="18,200", consignment=WB), "19999.99"),
    ("consignment whole bands at edge", dict(hammer="18,200", consignment=WB), "20000"),
    ("consignment marginal bands", dict(hammer="18,200", consignment=MB), "25000"),
    ("consignment flat", dict(hammer="5,000", consignment=dict(type="flat", amount="300")), "7000"),
    ("listing and other selling", dict(hammer="5,000", listingFees="49.99", otherSelling="150"), "7000"),
    ("selling percent half-cent rounding", dict(hammer="0", consignment=P("10")), "0.05"),
    ("ROI rounding negative", dict(hammer="3", premium=P("10")), "1"),
    ("large values", dict(hammer="9,999,999.99", premium=P("10", cap="2,500"), taxMode="rate", taxRate="9.9999", haulFlat="9,999,999.99", holdingDays="3650", apr="100", storageMonthly="9,999,999.99", consignment=WB), "10000000"),
    ("full stack", dict(hammer="6,900", premium=P("10"), taxMode="rate", taxRate="10.25", docFees="125", haulMode="miles", haulMiles="480", haulPerMile="3.61", inspection="550", recon=[dict(label="paint", amount="2,700")], holdingDays="75", apr="9.5", storageMonthly="150", otherCosts="40", consignment=P("12", min="500"), listingFees="99", otherSelling="250"), "18250"),
]
out = []
for name, over, sale in cases:
    f = {**BASE, **over}
    out.append(dict(name=name, form=f, sale=sale, expect=model(f, D(sale.replace(",", "")))))
path = Path(__file__).resolve().parent.parent / "tests" / "fixtures" / "calc_table.json"
path.write_text(json.dumps(out, indent=1) + "\n")
print(f"{len(out)} cases -> {path}")
