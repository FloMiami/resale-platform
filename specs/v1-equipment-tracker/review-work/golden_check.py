from decimal import Decimal as D, ROUND_HALF_UP, ROUND_CEILING
c=lambda x:x.quantize(D('0.01'),ROUND_HALF_UP)
def run(h,tax_rate,haul,insp,recon,sale,cons=D(0),apr=D('0.10'),days=60,prem_rate=D('0.10')):
    prem=c(h*prem_rate); pp=h+prem; tax=c(pp*tax_rate)
    cash=pp+tax+haul+insp+recon; intr=c(cash*apr*days/365); tot=cash+intr
    sell=c(cons*sale); net=sale-sell-tot; roi=(net/tot*100).quantize(D('0.01'),ROUND_HALF_UP)
    be=(tot/(1-cons)).quantize(D('0.01'),ROUND_CEILING)
    return dict(prem=prem,tax=tax,int=intr,total=tot,sell=sell,net=net,roi=roi,be=be)
V=D(6900); F=D(15000)
cases={
 'V_LOW_16499':(V,D(0),D(1750),D(550),D(1700),D(16499)),
 'V_LOW_17900':(V,D(0),D(1750),D(550),D(1700),D(17900)),
 'V_LOW_12000':(V,D(0),D(1750),D(550),D(1700),D(12000)),
 'V_LOW_cons15':(V,D(0),D(1750),D(550),D(1700),D(16499),D('0.15')),
 'V_HIGH_16499':(V,D('0.1025'),D(2500),D(550),D(2700),D(16499)),
 'V_HIGH_17900':(V,D('0.1025'),D(2500),D(550),D(2700),D(17900)),
 'V_HIGH_12000':(V,D('0.1025'),D(2500),D(550),D(2700),D(12000)),
 'V_HIGH_cons15':(V,D('0.1025'),D(2500),D(550),D(2700),D(16499),D('0.15')),
 'F_a':(F,D(0),D(1750),D(550),D(1700),D(25000)),
 'F_b':(F,D('0.1025'),D(1750),D(550),D(1700),D(25000)),
 'F_c':(F,D('0.1025'),D(1750),D(550),D(3700),D(25000)),
}
spec={'V_LOW_16499':('11780.52','4718.48','40.05'),'V_LOW_17900':('11780.52','6119.48','51.95'),'V_LOW_12000':('11780.52','219.48','1.86'),
'V_LOW_cons15':('11780.52','2243.63','19.05','13859.44'),'V_HIGH_16499':('14350.06','2148.94','14.98'),'V_HIGH_17900':('14350.06','3549.94','24.74'),
'V_HIGH_12000':('14350.06','-2350.06','-16.38'),'V_HIGH_cons15':('14350.06','-325.91','-2.27','16882.43'),
'F_a':('20836.99','4163.01','19.98'),'F_b':('22556.04','2443.96','10.84'),'F_c':('24588.91','411.09','1.67')}
if __name__=='__main__':
    bad=0
    for k,a in cases.items():
        r=run(*a); s=spec[k]
        got=(str(r['total']),str(r['net']),str(r['roi']))+((str(r['be']),) if len(s)==4 else ())
        ok=got==s; bad+=not ok
        print(f"{k:14} {'OK ' if ok else 'DIFF'} prem={r['prem']} tax={r['tax']} int={r['int']} total={r['total']} sell={r['sell']} net={r['net']} roi={r['roi']}% be={r['be']}" + ('' if ok else f"  spec={s}"))
    # break-even property check: profit at be >=0, be-0.01 <0
    for k in ('V_LOW_cons15','V_HIGH_cons15'):
        a=list(cases[k]); r=run(*a); 
        for p in (r['be'],r['be']-D('0.01')):
            a[5]=p; print(k,'sale',p,'net',run(*a)['net'])
    raise SystemExit(bad)
    