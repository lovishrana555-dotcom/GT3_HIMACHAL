# recorded strides -> the gait tables the game walks with
import json,base64,sys
import fit as F
from fit import *
LEGL=.8288;H=(.09,-.035,0);ANK=.088;BALL=(-.058,.134);HEEL=(-.088,-.07);M=48
def ang(o):
    o['a'],o['out'],o['e'],o['turn']=arm(o['d1'],o['d2'],1);return o
def pick(files):
    m=np.array([any(o['file'].startswith(f) for f in files) for o in F.A])&(V>2.2);out={k:c[m].mean(0) for k,c in C.items()};out['d1']=uni(out['d1']);out['d2']=uni(out['d2']);out['T']=T[m].mean();out['v']=V[m].mean();return out
def four(x,h):
    f=np.fft.rfft(x);f[h+1:]=0
    return 12*np.fft.irfft(f,len(x)*12)[::len(x)*12//M]
def smooth(a,b,v): t=np.clip((v-a)/(b-a),0,1);return t*t*(3-2*t)
def rot3(yaw,tilt,roll,p):
    return rot('Y',np.array([yaw]))[0]@rot('X',np.array([tilt]))[0]@rot('Z',np.array([roll]))[0]@np.array(p)
def node(o,v,Tt,duty,tilt,lean,h=7,amp=1,armk=1,ek=1,out=.07,lift=1,osc=1,exo=.011,pk=1,hyo=1,back=0):
    ang(o);ph=np.arange(M)/M;n={};z=lambda k,h_=h:four(o[k],h_)
    c=lambda k,m=0,s=1:(lambda x:m+(x-x.mean())*s)(z(k))
    n['hx']=c('hx',0,osc);n['hz']=c('hz',0,osc)
    n['tilt']=c('tilt',tilt);n['hipYaw']=c('hipYaw',0,amp);n['roll']=c('roll',0,osc)
    n['lean']=c('lean',lean);n['twist']=c('twist',0,amp);n['side']=c('side',0,osc);n['nod']=c('nod');n['look']=c('hy_',0,.6);n['hr']=c('hr',0,.7)
    a=z('a');n['a']=a.mean()+(a-a.mean())*armk;n['out']=z('out')+out;e=z('e');n['e']=.24+(e-.24)*ek if v<2.2 else e.mean()+(e-e.mean())*ek;n['turn']=four(o['turn'],5)
    n['cf']=(n['a']-n['a'].mean())*.45
    # feet: where the sole is, how high, how it rolls
    th=four(o['fp'],12)*pk;az=four(o['az'],10);ay=(four(o['ayz'],12))*lift+ANK;cx=four(o['ax'],8);fy=four(o['fy'],5)
    p=np.array([BALL if t>0 else HEEL for t in th]);y,zz=p[:,0],p[:,1];Ry=y*np.cos(th)-zz*np.sin(th);Rz=y*np.sin(th)+zz*np.cos(th)
    cz=az-zz+Rz;lf=ay-(y+ANK)+Ry
    L=v*Tt;st=ph<=duty;m=(ph>=.08)&(ph<=duty-.04);c0=(cz[m]+L*ph[m]).mean()-back;line=c0-L*ph
    k=np.clip((ph-duty)/(1-duty),0,1);iD=int(np.floor(duty*M));eD=line[iD]-cz[iD];eS=c0-cz[0];q=smooth(0,1,k);cz2=np.where(st,line,cz+eD*(1-q)+eS*q)
    l0=lf[iD];l1=lf[0];lf2=np.where(st,0,np.maximum(lf-(l0*(1-q)+l1*q),0.004*np.sin(np.pi*k)))
    n['cz'],n['lift'],n['pitch'],n['cx'],n['fy']=cz2,lf2,th,cx,fy*.55+.07*(v<2.2)
    n['toe']=np.clip(four(o['tb'],6),0,.6)
    # hips: at the height that gives the knees their recorded bend
    osc_y=four(o['hy'],6)*LEGL;osc_y=(osc_y-osc_y.mean())*hyo;ex=np.minimum(four(o['ex'],8)+exo,.9965);an_y=lf2+(np.array([(BALL if t>0 else HEEL)[0] for t in th])+ANK)-Ry;an_z=cz2+zz-Rz
    need=[];w=[]
    for i in range(M):
        if ph[i]>duty*.93: continue
        j=rot3(n['hipYaw'][i],n['tilt'][i],n['roll'][i],H);dx=cx[i]-(n['hx'][i]+j[0]);dz=an_z[i]-(n['hz'][i]+j[2]);d=ex[i]*LEGL;need.append(an_y[i]+np.sqrt(max(.01,d*d-dx*dx-dz*dz))-j[1]-osc_y[i]);w.append(1)
    n['hy']=np.average(need,weights=w)+osc_y
    # report
    e2=[]
    for i in range(M):
        j=rot3(n['hipYaw'][i],n['tilt'][i],n['roll'][i],H);e2.append(np.sqrt((cx[i]-n['hx'][i]-j[0])**2+(an_z[i]-n['hz'][i]-j[2])**2+(an_y[i]-n['hy'][i]-j[1])**2)/LEGL)
    e2=np.array(e2);print('v%.2f T%.2f L%.2f duty%.2f hy%.3f±%.3f need sd%.3f reach stance max%.3f swing max%.3f min%.2f lift%.2f a[%.2f %.2f] e[%.2f %.2f] pitch[%.2f %.2f] at off %.2f eD%.3f eS%.3f'%(v,Tt,L,duty,n['hy'].mean(),np.ptp(n['hy'])/2,np.std(need),e2[st].max(),e2[~st].max(),e2.min(),lf2.max(),n['a'].min(),n['a'].max(),n['e'].min(),n['e'].max(),th.min(),th.max(),th[iD],eD,eS))
    return n
KEYS=['hx','hy','hz','tilt','hipYaw','roll','lean','twist','side','nod','look','hr','cz','cx','lift','pitch','fy','toe','a','out','e','turn','cf']
if __name__=='__main__':
    N_=[]
    g=lambda v:F.fit(v,0)
    W=dict(tilt=.075,lean=.035,armk=.92,ek=.74)
    s=node(g(.95),.95,1.24,.60,**W);
    N_.append((.95,1.24,.60,s))
    for v,Tt,d in((1.3,1.12,.585),(1.65,1.02,.57),(2.0,.92,.555)): N_.append((v,Tt,d,node(g(v),v,Tt,d,**W)))
    jog=pick(['02_03','16_36','35_17','35_18']);print('jog',jog['v'],jog['T']);run=pick(['35_2','09_']);print('run',run['v'],run['T'])
    N_.append((2.75,.775,.36,node(jog,2.75,.775,.36,.08,.115,h=6,out=.05,exo=.02)))
    N_.append((3.4,.74,.32,node(run,3.4,.74,.32,.10,.15,h=6,out=.05,exo=.02)))
    N_.append((6.2,.63,.235,node(run,6.2,.63,.235,.16,.25,h=6,amp=1.2,armk=1.35,ek=1.1,out=.05,lift=1.22,exo=.03,pk=1.06,hyo=.85,back=.06)))
    # hardly moving: the slowest walk, smaller
    b=N_[0][3];z={};k=.42
    for q in KEYS:
        x=b[q];z[q]=x.mean()+(x-x.mean())*k
    ph=np.arange(M)/M;v,Tt,d=.35,1.5,.68;L=v*Tt;sw=np.clip((ph-d)/(1-d),0,1);z['cz']=np.where(ph<=d,L*d/2-L*ph,-L*d/2+L*d*smooth(0,1,sw));z['lift']=np.where(ph<=d,0,.045*np.sin(np.pi*sw)**1.3);z['pitch']=np.where(ph<=d,np.interp(ph,[0,.12,.45,d],[-.08,0,0,.42]),np.interp(sw,[0,.35,.8,1],[.42,.2,-.06,-.08]));z['pitch']=four(z['pitch'],8)
    z['hy']=.938+(b['hy']-b['hy'].mean())*.35;z['cx']=b['cx'];z['fy']=b['fy']
    N_.insert(0,(v,Tt,d,z))
    lo={q:min(n[3][q].min() for n in N_) for q in KEYS};hi={q:max(n[3][q].max() for n in N_) for q in KEYS}
    A_=np.array([[np.round((n[3][q]-lo[q])/(hi[q]-lo[q]+1e-9)*65535) for q in KEYS] for n in N_]).astype('<u2');b64=base64.b64encode(A_.tobytes()).decode()
    js='''// How people walk, jog and run, measured from real ones: %d strides from the Carnegie Mellon motion-capture library, averaged by speed.
// The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.
// Made by tools/gait/build.py. One row per speed; %d moments of a stride, from one left heel strike to the next.
const KEYS = %s, SPEED = %s, TIME = %s, DUTY = %s, LOW = %s, SPAN = %s, M = %d
const raw = atob('%s'), T = new Float32Array(raw.length / 2), K = KEYS.length
for (let i = 0; i < T.length; i++) { const c = Math.floor(i / M) %% K; T[i] = LOW[c] + SPAN[c] * (raw.charCodeAt(2 * i) + 256 * raw.charCodeAt(2 * i + 1)) / 65535 }
const row = (v) => { let i = 0; while (i < SPEED.length - 2 && v > SPEED[i + 1]) i++; return [i, Math.max(0, Math.min(1, (v - SPEED[i]) / (SPEED[i + 1] - SPEED[i])))] }
/** Seconds per stride and the share of it each foot spends on the ground. */
export function rhythm(v) { const [i, k] = row(v), m = (a) => a[i] + (a[i + 1] - a[i]) * k; return [m(TIME), m(DUTY)] }
/** How far ahead of the body a foot comes down. */
export function strike(v) { const [i, k] = row(v), c = KEYS.indexOf('cz'); return T[(i * K + c) * M] * (1 - k) + T[((i + 1) * K + c) * M] * k }
/** Everything the body does at this speed and moment u (0..1) of the stride, as { %s }. */
export function sample(o, v, u) {
  const [i, k] = row(v), p = (u - Math.floor(u)) * M, a = Math.floor(p) %% M, t = p - Math.floor(p), b = (a + 1) %% M, z = (a + M - 1) %% M, y = (a + 2) %% M
  const w0 = ((-0.5 * t + 1) * t - 0.5) * t, w1 = (1.5 * t - 2.5) * t * t + 1, w2 = ((-1.5 * t + 2) * t + 0.5) * t, w3 = (0.5 * t - 0.5) * t * t
  for (let c = 0; c < K; c++) { const A = (i * K + c) * M, B = A + K * M, g = (s) => w0 * T[s + z] + w1 * T[s + a] + w2 * T[s + b] + w3 * T[s + y]; o[KEYS[c]] = g(A) * (1 - k) + g(B) * k }
  return o
}
'''%(len(F.A),M,json.dumps(KEYS).replace('"',"'"),[n[0] for n in N_],[n[1] for n in N_],[n[2] for n in N_],[round(float(lo[q]),5) for q in KEYS],[round(float(hi[q]-lo[q]),5) for q in KEYS],M,b64,', '.join(KEYS))
    open(sys.argv[1] if len(sys.argv)>1 else 'gait.js','w').write(js);print(len(js))
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as p
    f,ax=p.subplots(5,5,figsize=(24,20));ax=ax.ravel()
    for n,col in zip(N_,p.cm.viridis(np.linspace(0,1,len(N_)))):
        for i,q in enumerate(KEYS): ax[i].plot(n[3][q],color=col,label=str(n[0]));ax[i].set_title(q)
    ax[0].legend();p.tight_layout();p.savefig('/tmp/v.png',dpi=55)
