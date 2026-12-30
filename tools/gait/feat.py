# every stride of every straight take -> 64 phase samples of what the game's body needs, at true size, left strike at 0 and right strike at .5
import glob,os,pickle
from bvh import *
from scipy.ndimage import gaussian_filter1d as gf
from scipy.interpolate import interp1d
N=64
def eul(R): # YXZ
    x=np.arcsin(np.clip(-R[...,1,2],-1,1));y=np.arctan2(R[...,0,2],R[...,2,2]);z=np.arctan2(R[...,1,0],R[...,1,1]);return x,y,z
def uni(v): return v/np.maximum(np.linalg.norm(v,axis=-1,keepdims=True),1e-9)
def arm(d1,d2,g):
    out=np.arcsin(np.clip(g*d1[...,0],-1,1));a=np.arctan2(d1[...,2],-d1[...,1]);e=np.arccos(np.clip((d1*d2).sum(-1),-1,1))
    h0=np.zeros_like(d1);h0[...,0]=-1;h0=uni(h0-(h0*d1).sum(-1,keepdims=True)*d1);h=uni(np.cross(d1,d2));t=np.arctan2((np.cross(h0,h)*d1).sum(-1),(h0*h).sum(-1));return a,out,e,g*t
def strides(f,turnmax=16,pad=.35):
    P,G,I,dt,off=load(f);P=P[3:];G=G[3:];n=len(P);P=gf(P,1.5,axis=0);h=(P[:,I['LeftUpLeg']]+P[:,I['RightUpLeg']])/2
    k=max(5,int(.12/dt)) if n*dt<1.8 else int(.25/dt)
    V=(h[-1]-h[0]);path=gf(h,min(60,n/6),axis=0,mode='nearest')
    d=V*[1,0,1];d=d/np.linalg.norm(d);l=np.cross([0,1,0],d);H=np.stack([l,[0,1,0],d],1)  # columns: left, up, ahead
    leg=np.linalg.norm(off['LeftLeg'])+np.linalg.norm(off['LeftFoot'])
    F={}
    con={}
    for s,g,nm in(('L',1,'Left'),('R',-1,'Right')):
        an=P[:,I[nm+'Foot']];tb=P[:,I[nm+'ToeBase']];te=P[:,I[nm+'ToeBase_end']]
        low=np.percentile(np.minimum(tb[:,1],te[:,1]),4);sp=lambda q:np.linalg.norm(np.gradient(gf(q,2,axis=0),dt,axis=0)[:,[0,2]],axis=1)
        con[s]=(an,tb,te,sp(an),sp(tb),low)
    # strikes: ankle furthest ahead of the hips, then the moment the foot stops moving over the ground
    ev={}
    for s in 'LR':
        an,tb,te,va,vt,low=con[s];rel=((an-h)@d);r=gf(rel,3);pk=[i for i in range(4,n-4) if r[i]==r[max(0,i-int(.18/dt)):i+int(.18/dt)+1].max() and r[i]>.12];out=[]
        vavg=np.linalg.norm(V[[0,2]])/((n-1)*dt)
        for p in pk:
            q=p
            while q<n-2 and min(va[q],vt[q])>.42*vavg and q-p<int(.16/dt): q+=1
            out.append(q)
        ev[s]=out
        # toe off: ball of the foot starts to move again
    res=[]
    for a,b in zip(ev['L'],ev['L'][1:]):
        m=[r for r in ev['R'] if a<r<b]
        if len(m)!=1 or (b-a)*dt>1.7: continue
        m=m[0];T=(b-a)*dt;v=np.linalg.norm((h[b]-h[a])[[0,2]])/T
        # own direction for this stride
        D=(h[b]-h[a])*[1,0,1];D=D/np.linalg.norm(D);Lf=np.cross([0,1,0],D);HH=np.stack([Lf,[0,1,0],D],1)
        ph=np.arange(N)/N;ti=np.interp(ph,[0,.5,1],[a,m,b])
        def S(x): return interp1d(np.arange(n),x,axis=0)(np.clip(ti,0,n-1))
        g0=min(con['L'][5],con['R'][5]);O={'v':v,'T':T,'leg':leg,'file':os.path.basename(f)[:-4],'sym':(m-a)/(b-a)}
        c=h[a]+(np.interp(ti,[a,b],[0,1])[:,None])*(h[b]-h[a]);c=c*[1,0,1]
        hh=S(h);O['hx']=(hh-c)@Lf;O['hz']=(hh-c)@D;O['hy']=hh[:,1]-g0
        R=np.einsum('ji,njk->nik',HH,S(G[:,I['Hips']]));x,y,z=eul(R);O['tilt'],O['hipYaw'],O['roll']=x,y,z
        C=np.einsum('ji,njk->nik',HH,S(G[:,I['Spine1']]));x,y,z=eul(C);O['lean'],O['twist'],O['side']=x,y,z
        Hd=np.einsum('ji,njk->nik',HH,S(G[:,I['Head']]));x,y,z=eul(Hd);O['nod'],O['hy_'],O['hr']=x,y,z
        Gc=S(G[:,I['Spine1']])
        for s,g,nm in(('L',1,'Left'),('R',-1,'Right')):
            u1=uni(S(P[:,I[nm+'ForeArm']]-P[:,I[nm+'Arm']]));u2=uni(S(P[:,I[nm+'Hand']]-P[:,I[nm+'ForeArm']]))
            O['d1'+s]=uni(np.einsum('nji,nj->ni',Gc,u1));O['d2'+s]=uni(np.einsum('nji,nj->ni',Gc,u2))
            sh=S(P[:,I[nm+'Arm']]-P[:,I['Spine1']]);O['sh'+s]=np.einsum('nji,nj->ni',Gc,sh)
            an,tb,te,va,vt,low=con[s];q=S(an);O['az'+s]=(q-c)@D;O['ax'+s]=g*((q-c)@Lf);O['ay'+s]=q[:,1]-low
            O['ex'+s]=np.linalg.norm(S(P[:,I[nm+'UpLeg']])-q,axis=1)/leg
            t=S(tb);w=t-q;wrap=lambda x,c:(x-c+np.pi)%(2*np.pi)-np.pi+c
            fp=wrap(np.arctan2(-w[:,1],w@D),.9);X=S(G[:,I[nm+'Foot'],:,0]);O['fy'+s]=g*np.arctan2(-(X@D),X@Lf)
            own=(lambda x:x) if s=='L' else (lambda x:np.roll(x,-N//2,axis=0));mid=slice(9,21) if v<2.2 else slice(7,13);fl=np.median(own(fp)[mid]);O['fp0'+s]=fl;O['fp'+s]=fp-fl;ay0=np.median(own(q[:,1])[mid])
            e=S(te)-t;O['ayz'+s]=q[:,1]-ay0;tp=wrap(np.arctan2(-e[:,1],e@D),.5);O['tb'+s]=np.clip((fp-fl)-(tp-np.median(own(tp)[mid])),-.3,1.2);O['ty'+s]=t[:,1]-low
            O['va'+s]=S(np.minimum(va,vt))/v;O['vt'+s]=S(vt)/v
        res.append(O)
    return res
if __name__=='__main__':
    import sys
    skip={'104_06','35_27','38_04','137_28','140_06','77_02','131_01','82_08','16_17','16_18','16_19','16_12','16_13','16_14','26_01','27_01','29_01','39_11','45_01','46_01','47_01','16_25','16_26','16_27','16_28','16_29','16_30','38_03','16_41','16_43','16_51','16_52','16_53','16_54','08_07','16_33','16_57','16_08','16_37','16_39','16_40'}
    A=[]
    for f in sorted(glob.glob('b/*.bvh')):
        k=os.path.basename(f)[:-4]
        if k in skip: continue
        r=strides(f);A+=r
        for o in r: print(k,'v%.2f T%.2f sl%.2f sym%.2f duty~%.2f/%.2f hy%.3f leg%.2f'%(o['v'],o['T'],o['v']*o['T'],o['sym'],(o['vtL']<.35).mean(),(o['vtR']<.35).mean(),o['hy'].mean(),o['leg']))
    pickle.dump(A,open('strides.pkl','wb'));print(len(A))
