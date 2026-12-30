import numpy as np
U=0.056444
def rot(ax,a):
    c,s=np.cos(a),np.sin(a);o=np.zeros(a.shape+(3,3));i,j,k={'X':(0,1,2),'Y':(1,2,0),'Z':(2,0,1)}[ax]
    o[...,i,i]=1;o[...,j,j]=c;o[...,k,k]=c;o[...,j,k]=-s;o[...,k,j]=s;return o
def load(f):
    t=open(f).read().split('MOTION');names=[];par=[];off=[];chan=[];st=[];end=False
    for l in t[0].split('\n'):
        w=l.split()
        if not w: continue
        if w[0] in('ROOT','JOINT'): names.append(w[1]);par.append(st[-1] if st else -1);off.append(None);chan.append([]);cur=len(names)-1;end=False
        elif w[0]=='End': names.append(names[cur]+'_end');par.append(cur);off.append(None);chan.append([]);cur=len(names)-1
        elif w[0]=='{': st.append(cur)
        elif w[0]=='}': cur=st.pop(); cur=st[-1] if st else -1
        elif w[0]=='OFFSET': off[cur]=np.array([float(x) for x in w[1:4]])*U
        elif w[0]=='CHANNELS': chan[cur]=w[2:]
    L=t[1].strip().split('\n');n=int(L[0].split()[1]);dt=float(L[1].split()[-1]);D=np.array([[float(x) for x in l.split()] for l in L[2:] if l.strip()]);n=len(D)
    P=np.zeros((n,len(names),3));G=np.zeros((n,len(names),3,3));k=0
    for j,nm in enumerate(names):
        q=np.broadcast_to(np.eye(3),(n,3,3)).copy();p=np.broadcast_to(off[j],(n,3)).copy()
        for c in chan[j]:
            v=D[:,k];k+=1
            if c.endswith('position'): p[:,'XYZ'.index(c[0])]=v*U
            else: q=q@rot(c[0],np.radians(v))
        if par[j]<0: P[:,j]=p;G[:,j]=q
        else: P[:,j]=P[:,par[j]]+np.einsum('nij,nj->ni',G[:,par[j]],p);G[:,j]=G[:,par[j]]@q
    I={m:i for i,m in enumerate(names)}
    return P,G,I,dt,{m:o for m,o in zip(names,off)}
