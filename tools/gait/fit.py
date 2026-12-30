import pickle,numpy as np
from bvh import *
from feat import arm,uni,N
A=pickle.load(open('strides.pkl','rb'));LEG=float(__import__('os').environ.get('LEG','0.80'))
sh=lambda x:np.roll(x,-N//2,axis=0)
C={};V=[];T=[];subj=[]
def add(k,v): C.setdefault(k,[]).append(v)
for o in A:
    r=LEG/o['leg'];V.append(o['v']*r);T.append(o['T']);subj.append(o['file'].split('_')[0])
    # centre channels: + keeps sign under mirror, - flips
    for k,sg,sc in(('hx',-1,r),('hz',1,r),('hy',1,1/o['leg']),('tilt',1,1),('hipYaw',-1,1),('roll',-1,1),('lean',1,1),('twist',-1,1),('side',-1,1),('nod',1,1),('hy_',-1,1),('hr',-1,1)):
        x=o[k];add(k,sc*(x+sg*sh(x))/2)
    for k,sc in(('az',r),('ax',r),('ay',r),('fp',1),('fy',1),('tb',1),('ex',1),('ayz',r),('ty',r),('vt',1),('va',1)):
        add(k,sc*(o[k+'L']+sh(o[k+'R']))/2)
    m=np.array([-1,1,1]);add('d1',uni(o['d1L']+sh(o['d1R'])*m));add('d2',uni(o['d2L']+sh(o['d2R'])*m));add('sh',r*(o['shL']+sh(o['shR'])*m)/2)
V=np.array(V);T=np.array(T);subj=np.array(subj);C={k:np.array(v) for k,v in C.items()}
cnt={s:(subj==s).sum() for s in set(subj)}
def fit(v,run,deg=None):
    M=(V>2.2) if run else (V<2.15);w=np.array([1/cnt[s]**.5 for s in subj])*M
    deg=(1 if run else 2) if deg is None else deg
    B=np.stack([V**i for i in range(deg+1)],1);W=w[:,None];P=np.linalg.solve((B*W).T@B,(B*W).T);b=np.array([v**i for i in range(deg+1)])
    k=b@P
    out={n:np.tensordot(k,c,(0,0)) for n,c in C.items()};out['d1']=uni(out['d1']);out['d2']=uni(out['d2']);out['T']=k@T;return out
if __name__=='__main__':
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as p
    f,ax=p.subplots(6,5,figsize=(26,26));ax=ax.ravel();cur=[(1.0,0),(1.3,0),(1.65,0),(1.95,0),(2.6,1),(3.3,1),(4.0,1),(5.5,1)]
    R=[(v,r,fit(v,r)) for v,r in cur];names=['hx','hz','hy','tilt','hipYaw','roll','lean','twist','side','nod','hy_','hr','az','ax','ay','fp','fy','tb','ty','ayz','ex','vt','a','out','e','turn']
    for (v,r,o),c in zip(R,p.cm.viridis(np.linspace(0,1,len(R)))):
        o['a'],o['out'],o['e'],o['turn']=arm(o['d1'],o['d2'],1)
        print('%.2f'%v,'T%.2f L%.2f'%(o['T'],o['T']*v),{k:(round(float(o[k].mean()),3),round(float(np.ptp(o[k])),3)) for k in names})
        for i,k in enumerate(names): ax[i].plot(o[k],color=c,ls='-' if r==0 else '--',label=str(v));ax[i].set_title(k)
    ax[0].legend();p.tight_layout();p.savefig('/tmp/v.png',dpi=55)
