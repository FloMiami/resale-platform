import sys; sys.path.insert(0,'../review-work')
from decimal import Decimal as D, ROUND_HALF_UP
from golden_check import run, cases, spec
c=lambda x:x.quantize(D('0.01'),ROUND_HALF_UP); bad=0
# golden totals/profit/roi
for k,a in cases.items():
    r=run(*a); s=spec[k]; ok=(str(r['total']),str(r['net']),str(r['roi']))==s[:3]; bad+=not ok; print(k,'OK' if ok else 'DIFF')
def stay_be(profit,lo,hi):
    # smallest cent P with profit>=0 at P and all higher prices up to hi (linear beyond hi)
    p=hi; assert profit(p)>=0
    while profit(p-D('0.01'))>=0: p-=D('0.01')
    return p
for k,exp in (('V_LOW_cons15','13859.43'),('V_HIGH_cons15','16882.42')):
    a=list(cases[k]); f=lambda p:(lambda b:run(*b)['net'])(a[:5]+[p]+a[6:])
    be=stay_be(f,0,D(30000)); ok=str(be)==exp and f(be)==0 and f(be-D('0.01'))==D('-0.01'); bad+=not ok
    print(k,'break_even',be,f(be),f(be-D('0.01')),'OK' if ok else 'DIFF')
T=D('18200.00')
def wb(p): rate=D('0.08') if p<20000 else D('0.10'); return p-c(rate*p)-T
naive=next(p for p in (D('19000')+D(i)/100 for i in range(200000)) if wb(p)>=0)
be=stay_be(wb,0,D(30000))
exp=(str(wb(D('19999.99'))),str(wb(D('20000.00'))),str(be),str(wb(be)),str(wb(be-D('0.01'))),str(naive))
print('be_whole_band',exp); ok=exp==('199.99','-200.00','20222.22','0.00','-0.01','19782.61'); bad+=not ok; print('OK' if ok else 'DIFF')
raise SystemExit(bad)
