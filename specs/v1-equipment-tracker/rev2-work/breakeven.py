import sys; sys.path.insert(0,'../review-work')
from golden_check import run, cases, D
def profit(a,p): a=list(a); a[5]=p; return run(*a)['net']
bad=0
for k,exp in (('V_LOW_cons15',None),('V_HIGH_cons15',None)):
    a=cases[k]; p=run(*a)['be']
    while profit(a,p-D('0.01'))>=0: p-=D('0.01')
    while profit(a,p)<0: p+=D('0.01')
    print(k,'break_even',p,'profit_at',profit(a,p),'profit_at_minus_1c',profit(a,p-D('0.01')))
    bad+= not (profit(a,p)>=0 and profit(a,p-D('0.01'))<0)
raise SystemExit(bad)
