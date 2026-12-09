"""Independent checker for spec rev 85dc8a15e622 (C-8 + AC-2), incl. whole-band break-even."""
import sys, random
from decimal import Decimal as D, ROUND_HALF_UP
sys.path.insert(0, '.')
c=lambda x:x.quantize(D('0.01'),ROUND_HALF_UP)
CENT=D('0.01')
def costs(h,tr,haul,insp,recon,apr=D('0.10'),days=60,pr=D('0.10')):
    prem=c(h*pr); pp=h+prem; tax=c(pp*tr); cash=pp+tax+haul+insp+recon
    i=c(cash*apr*days/365); return prem,tax,i,cash+i
def pct(r): return lambda p: c(r*p)
def whole(bands):  # [(lower_bound, rate)] ascending; band containing p sets rate on whole p
    def f(p):
        r=[rate for lo,rate in bands if p>=lo][-1]; return c(r*p)
    return f
def marginal(bands):
    def f(p):
        tot=D(0)
        for k,(lo,rate) in enumerate(bands):
            hi=bands[k+1][0] if k+1<len(bands) else None
            if p>lo: tot+=rate*((min(p,hi) if hi is not None else p)-lo)
        return c(tot)
    return f
def net(p,tot,fee): return p-fee(p)-tot
def be_spec(tot,fee,bands=None,hi=D('10000000')):
    """C-8: smallest cent P with profit>=0 at P and every higher price.
    Exact: candidates are per-band crossings; check all band starts above, then step."""
    # brute-force region search: find largest P below hi with profit<0, answer = that+0.01
    # use band structure: profit is non-decreasing inside a band (rounding gives flat steps only)
    los=[D(0)]+([lo for lo,_ in bands] if bands else [])
    los=sorted(set(los))
    worst=None
    for k,lo in enumerate(los):
        top=(los[k+1]-CENT) if k+1<len(los) else hi
        if net(top,tot,fee)<0: worst=top; continue      # whole band negative at its top
        # binary search last negative price in [lo, top]
        a,b=lo,top
        if net(a,tot,fee)>=0: continue
        while b-a>CENT:
            m=c((a+b)/2)
            if net(m,tot,fee)<0: a=m
            else: b=m
        worst=a
    return (worst+CENT) if worst is not None else D(0)
def be_naive(tot,fee):
    p=D(0)
    lo,hi=D(0),D('10000000')
    # smallest p with profit>=0 (first crossing), stepping
    p=c(tot)
    while net(p-CENT,tot,fee)>=0: p-=CENT
    while net(p,tot,fee)<0: p+=CENT
    while net(p-CENT,tot,fee)>=0: p-=CENT
    return p
roi=lambda n,t:(n/t*100).quantize(D('0.01'),ROUND_HALF_UP)
V=D(6900);F=D(15000)
LOW=(V,D(0),D(1750),D(550),D(1700)); HIGH=(V,D('0.1025'),D(2500),D(550),D(2700))
cases=[('V_LOW_16499',LOW,16499,0,('11780.52','4718.48','40.05')),('V_LOW_17900',LOW,17900,0,('11780.52','6119.48','51.95')),
('V_LOW_12000',LOW,12000,0,('11780.52','219.48','1.86')),('V_LOW_cons15',LOW,16499,'0.15',('11780.52','2243.63','19.05','13859.43')),
('V_HIGH_16499',HIGH,16499,0,('14350.06','2148.94','14.98')),('V_HIGH_17900',HIGH,17900,0,('14350.06','3549.94','24.74')),
('V_HIGH_12000',HIGH,12000,0,('14350.06','-2350.06','-16.38')),('V_HIGH_cons15',HIGH,16499,'0.15',('14350.06','-325.91','-2.27','16882.42')),
('F_a',(F,D(0),D(1750),D(550),D(1700)),25000,0,('20836.99','4163.01','19.98')),
('F_b',(F,D('0.1025'),D(1750),D(550),D(1700)),25000,0,('22556.04','2443.96','10.84')),
('F_c',(F,D('0.1025'),D(1750),D(550),D(3700)),25000,0,('24588.91','411.09','1.67'))]
bad=0
for name,args,sale,cons,exp in cases:
    fee=pct(D(cons)); prem,tax,i,tot=costs(*args); n=net(D(sale),tot,fee)
    got=(str(tot),str(n),str(roi(n,tot)))+((str(be_spec(tot,fee)),) if len(exp)==4 else ())
    ok=got==exp; bad+=not ok
    print(f"{name:14} {'OK' if ok else 'DIFF'} prem={prem} tax={tax} int={i} total={tot} profit={n} roi={roi(n,tot)}%"+(f" be={got[3]}" if len(exp)==4 else "")+("" if ok else f" spec={exp}"))
for name,args,p in [('be_low_edge',LOW,'13859.43'),('be_high_edge',HIGH,'16882.42')]:
    tot=costs(*args)[3]; f=pct(D('0.15')); a,b=net(D(p),tot,f),net(D(p)-CENT,tot,f)
    ok=(str(a),str(b))==('0.00','-0.01'); bad+=not ok
    print(f"{name:14} {'OK' if ok else 'DIFF'} net({p})={a} net({D(p)-CENT})={b}")
# be_whole_band
bands=[(D(0),D('0.08')),(D(20000),D('0.10'))]; fw=whole(bands); tot=D('18200.00')
chk={'19999.99':'199.99','20000.00':'-200.00','20222.22':'0.00','20222.21':'-0.01'}
res={p:str(net(D(p),tot,fw)) for p in chk}
bs=be_spec(tot,fw,bands); bn=be_naive(tot,fw)
ok=res==chk and str(bs)=='20222.22' and str(bn)=='19782.61'; bad+=not ok
print(f"be_whole_band  {'OK' if ok else 'DIFF'} profits={res} break-even(C-8)={bs} naive-first-crossing={bn}")
# property sweep: for each rule type, profit>=0 at sampled prices above C-8 break-even, and <0 one cent below
random.seed(7); viol=0; n=0
for _ in range(6000):
    tot=c(D(random.randint(1000,300000))+D(random.randint(0,99))/100)
    kind=random.choice(['pct','whole','marg'])
    if kind=='pct': fee=pct(D(random.choice(['0','0.05','0.10','0.15']))); bands=None
    else:
        b1=D(random.choice([5000,10000,20000,50000])); r0=D(random.choice(['0.05','0.08','0.10','0.12'])); r1=D(random.choice(['0.04','0.08','0.10','0.15']))
        bands=[(D(0),r0),(b1,r1)]; fee=whole(bands) if kind=='whole' else marginal(bands)
    be=be_spec(tot,fee,bands); n+=1
    if net(be-CENT,tot,fee)>=0 and be>0: viol+=1
    for _ in range(40):
        p=be+D(random.randint(0,4000000))/100
        if net(p,tot,fee)<0: viol+=1; break
print(f"property sweep {n} random rules (pct/whole/marginal), violations: {viol}"); bad+=viol>0
raise SystemExit(1 if bad else 0)
