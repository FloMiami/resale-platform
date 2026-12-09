import sys; sys.path.insert(0,'/workspace/resale-platform/research')
from flip_calc import flip
from golden_check import cases, run
from decimal import Decimal as D
mx=D(0)
for k,a in cases.items():
    h,t,hl,i,rc,s,*cons=a; cons=cons[0] if cons else D(0)
    f=flip(float(h),.10,0,0,float(t),float(hl),float(i),float(rc),.10,60,float(s),float(cons))
    r=run(*a)
    d=max(abs(D(str(f['total_cost']))-r['total']),abs(D(str(f['profit']))-r['net']))
    mx=max(mx,d); print(f"{k:14} script total={f['total_cost']} profit={f['profit']} roi={f['roi']} diff={d}")
print('max diff',mx); raise SystemExit(0 if mx<=D('0.02') else 1)
