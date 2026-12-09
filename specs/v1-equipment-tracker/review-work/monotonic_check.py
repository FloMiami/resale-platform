from decimal import Decimal as D, ROUND_HALF_UP
c=lambda x:x.quantize(D('0.01'),ROUND_HALF_UP)
tot=D('11780.52'); cons=D('0.15')
n=lambda p:p-c(cons*p)-tot
p=D('13859.43'); seq=[(str(p+D(k)/100),str(n(p+D(k)/100))) for k in range(0,8)]
print('consecutive cents (sale, profit):',seq)
flat=sum(1 for k in range(1000) if n(p+D(k+1)/100)==n(p+D(k)/100))
print('of 1000 one-cent steps, steps where profit did not rise:',flat)
# whole-price tier example: 10% up to 20,000, 8% on whole price above
def tier(p): return c(p*(D('0.10') if p<=20000 else D('0.08')))
m=lambda p:p-tier(p)-D('15000')
print('whole-price tier: profit at 20000.00 =',m(D('20000.00')),' at 20000.01 =',m(D('20000.01')))
def tier2(p): return c(p*(D('0.08') if p<=20000 else D('0.10')))
m2=lambda p:p-tier2(p)-D('17000')
print('whole-price tier rising rate: profit at 20000.00 =',m2(D('20000.00')),' at 20000.01 =',m2(D('20000.01')))
