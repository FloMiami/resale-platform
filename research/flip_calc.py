#!/usr/bin/env python3
"""Flip cost-stack calculator (stdlib). All inputs are labeled; sources are in heavy-equipment.md."""
import argparse
def flip(hammer, bp_pct, bp_cap, bp_min, tax_rate, haul, inspect, recon, apr, days, sale, sell_fee_pct=0.0, doc_fee=0.0, other=0.0):
    bp = min(max(hammer*bp_pct, bp_min), bp_cap) if bp_cap else max(hammer*bp_pct, bp_min)
    price = hammer + bp
    tax = price*tax_rate
    cash_in = price + tax + doc_fee + haul + inspect + recon + other
    interest = cash_in*apr*days/365
    cost = cash_in + interest
    fees = sale*sell_fee_pct
    profit = sale - fees - cost
    return dict(hammer=hammer, buyers_premium=round(bp,2), tax=round(tax,2), haul=haul, inspection=inspect, recon=recon,
                interest=round(interest,2), total_cost=round(cost,2), sale=sale, selling_fee=round(fees,2),
                profit=round(profit,2), roi=round(profit/cost,4))
if __name__=="__main__":
    ap=argparse.ArgumentParser()
    for k,d in [("hammer",6900),("bp_pct",.10),("bp_cap",0),("bp_min",0),("tax_rate",0),("haul",1750),("inspect",550),("recon",1700),("apr",.10),("days",60),("sale",16499),("sell_fee_pct",0),("doc_fee",0),("other",0)]:
        ap.add_argument("--"+k.replace("_","-"),type=float,default=d)
    a=ap.parse_args()
    for k,v in flip(**{k:getattr(a,k) for k in vars(a)}).items(): print(f"{k:>15}: {v}")
