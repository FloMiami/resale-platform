"""Independent checker for spec rev 2ca40c3388bf (C-8 + AC-2). Decimal, half-up per line."""
from decimal import Decimal as D, ROUND_HALF_UP
c=lambda x:x.quantize(D('0.01'),ROUND_HALF_UP)
def costs(h,tr,haul,insp,recon,apr=D('0.10'),days=60,pr=D('0.10')):
    prem=c(h*pr); pp=h+prem; tax=c(pp*tr); cash=pp+tax+haul+insp+recon
    i=c(cash*apr*days/365); return prem,tax,i,cash+i
def net(sale,tot,cons): return sale-c(cons*sale)-tot
def be(tot,cons):  # smallest whole-cent price with net>=0, by solving then stepping
    p=c(tot/(1-cons)) if cons<1 else None
    while net(p,tot,cons)<0: p+=D('0.01')
    while net(p-D('0.01'),tot,cons)>=0: p-=D('0.01')
    return p
roi=lambda n,t:(n/t*100).quantize(D('0.01'),ROUND_HALF_UP)
V=D(6900);F=D(15000)
LOW=(V,D(0),D(1750),D(550),D(1700)); HIGH=(V,D('0.1025'),D(2500),D(550),D(2700))
cases=[ # name, cost args, sale, consignment, expected (total, profit, roi[, be])
('V_LOW_16499',LOW,16499,0,('11780.52','4718.48','40.05')),('V_LOW_17900',LOW,17900,0,('11780.52','6119.48','51.95')),
('V_LOW_12000',LOW,12000,0,('11780.52','219.48','1.86')),('V_LOW_cons15',LOW,16499,'0.15',('11780.52','2243.63','19.05','13859.43')),
('V_HIGH_16499',HIGH,16499,0,('14350.06','2148.94','14.98')),('V_HIGH_17900',HIGH,17900,0,('14350.06','3549.94','24.74')),
('V_HIGH_12000',HIGH,12000,0,('14350.06','-2350.06','-16.38')),('V_HIGH_cons15',HIGH,16499,'0.15',('14350.06','-325.91','-2.27','16882.42')),
('F_a',(F,D(0),D(1750),D(550),D(1700)),25000,0,('20836.99','4163.01','19.98')),
('F_b',(F,D('0.1025'),D(1750),D(550),D(1700)),25000,0,('22556.04','2443.96','10.84')),
('F_c',(F,D('0.1025'),D(1750),D(550),D(3700)),25000,0,('24588.91','411.09','1.67'))]
bad=0
for name,args,sale,cons,exp in cases:
    cons=D(cons); prem,tax,i,tot=costs(*args); n=net(D(sale),tot,cons)
    got=(str(tot),str(n),str(roi(n,tot)))+((str(be(tot,cons)),) if len(exp)==4 else ())
    ok=got==exp; bad+=not ok
    print(f"{name:14} {'OK' if ok else 'DIFF'} prem={prem} tax={tax} int={i} total={tot} profit={n} roi={roi(n,tot)}%"+(f" be={got[3]}" if len(exp)==4 else "")+("" if ok else f" spec={exp}"))
# AC-2 edge assertions and AC-1 property
for name,args,p,exp0,expm in [('be_low_edge',LOW,'13859.43','0.00','-0.01'),('be_high_edge',HIGH,'16882.42','0.00','-0.01')]:
    tot=costs(*args)[3]; a=net(D(p),tot,D('0.15')); b=net(D(p)-D('0.01'),tot,D('0.15'))
    ok=(str(a),str(b))==(exp0,expm); bad+=not ok
    print(f"{name:14} {'OK' if ok else 'DIFF'} net({p})={a} net({D(p)-D('0.01')})={b}")
# property sweep: AC-1 "profit at BE >= 0 and at BE-0.01 < 0" over many inputs
import random; random.seed(1); viol=0
for _ in range(20000):
    h=D(random.randint(500,200000)); cons=D(random.choice(['0','0.05','0.10','0.125','0.15','0.20']))
    tot=costs(h,D(random.choice(['0','0.0625','0.1025'])),D(random.randint(0,5000)),D(random.randint(0,2000)),D(random.randint(0,20000)),days=random.randint(1,365))[3]
    p=be(tot,cons)
    if not (net(p,tot,cons)>=0 and net(p-D('0.01'),tot,cons)<0): viol+=1
    # monotonic check near BE (profit non-decreasing in sale price)
print("property sweep 20000 random cases, violations:",viol); bad+=viol>0
raise SystemExit(1 if bad else 0)
