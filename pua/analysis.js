/* Púa: análisis de canciones. Pulso, acordes y cuadre vienen de Preludio; las notas de guitarra usan Basic Pitch (Spotify, Apache 2.0). */
(function(root){
'use strict';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),CDT=1024/11025;
/* ---------- análisis de audio: pulso, acordes y notas ---------- */
const FFTC={};
function fftPlan(n){if(FFTC[n])return FFTC[n];const lev=Math.round(Math.log2(n)),rev=new Uint32Array(n);for(let i=0;i<n;i++){let r=0,x=i;for(let j=0;j<lev;j++){r=(r<<1)|(x&1);x>>=1}rev[i]=r}
  const co=new Float32Array(n/2),si=new Float32Array(n/2);for(let i=0;i<n/2;i++){co[i]=Math.cos(2*Math.PI*i/n);si[i]=Math.sin(2*Math.PI*i/n)}return FFTC[n]={rev,co,si}}
function fft(re,im){const n=re.length,{rev,co,si}=fftPlan(n);for(let i=0;i<n;i++){const j=rev[i];if(j>i){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
  for(let size=2;size<=n;size<<=1){const half=size>>1,step=n/size;for(let i=0;i<n;i+=size)for(let j=0,k=0;j<half;j++,k+=step){const a=i+j,b=a+half,tr=re[b]*co[k]+im[b]*si[k],ti=im[b]*co[k]-re[b]*si[k];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti}}}
const hann=n=>{const w=new Float32Array(n);for(let i=0;i<n;i++)w[i]=.5-.5*Math.cos(2*Math.PI*i/n);return w};
function stftEach(x,n,hop,cb){const w=hann(n),re=new Float32Array(n),im=new Float32Array(n),mag=new Float32Array(n/2),nf=Math.max(1,Math.floor((x.length-n)/hop)+1);
  for(let f=0;f<nf;f++){const s=f*hop;for(let i=0;i<n;i++){re[i]=(x[s+i]||0)*w[i];im[i]=0}fft(re,im);for(let k=0;k<n/2;k++)mag[k]=Math.hypot(re[k],im[k]);cb(f,mag)}return nf}
const pctl=(a,p)=>{const b=Array.from(a).filter(v=>isFinite(v)).sort((x,y)=>x-y);return b.length?b[Math.min(b.length-1,Math.floor(p*b.length))]:0};
const sleep0=()=>new Promise(r=>setTimeout(r,0));

/* pulso: envolvente de ataques, tempo por autocorrelación y seguimiento de Ellis */
function onsetEnv(x,sr){const n=1024,hop=256,kmax=Math.min(n/2,Math.floor(5000/sr*n)),klow=Math.max(2,Math.floor(160/sr*n));let prev=null,prevL=0;const fl=[],lo=[];
  stftEach(x,n,hop,(f,mag)=>{const lm=new Float32Array(kmax);let s=0,sl=0;for(let k=1;k<kmax;k++){lm[k]=Math.log(1+100*mag[k]);if(prev){const d=lm[k]-prev[k];if(d>0){s+=d;if(k<klow)sl+=d}}}fl.push(s);lo.push(sl);prev=lm});
  const norm=a=>{const o=new Float32Array(a.length);for(let i=0;i<a.length;i++){let m=0,c=0;for(let j=Math.max(0,i-16);j<=Math.min(a.length-1,i+16);j++){m+=a[j];c++}o[i]=Math.max(0,a[i]-m/c)}let sd=0;for(const v of o)sd+=v*v;sd=Math.sqrt(sd/o.length)||1;for(let i=0;i<o.length;i++)o[i]/=sd;return o};
  return {o:norm(fl),low:norm(lo),fps:sr/hop,off:n/2/sr}}
function tempoOf(o,fps){const lmin=Math.floor(fps*60/200),lmax=Math.ceil(fps*60/50),M=Math.min(lmax*4+4,o.length-1),ac=new Float32Array(lmax*4+8);let e=0;for(const v of o)e+=v*v;e/=o.length;
  for(let L=Math.floor(lmin/2);L<=M;L++){let s=0;for(let t=0;t+L<o.length;t++)s+=o[t]*o[t+L];ac[L]=s/(o.length-L)/e}
  const pk=x=>{const c=Math.round(x),w=Math.max(1,Math.round(x*.012));let m=0;for(let i=c-w;i<=c+w;i++)m=Math.max(m,ac[i]||0);return m};
  // un pulso de verdad también se repite a los 2 y a los 4 (compás); un falso pulso de 3 corcheas no
  let best=lmin,bs=-1;for(let L=lmin;L<=lmax;L++){const bpm=60*fps/L,w=Math.exp(-.5*(Math.log2(bpm/115)/.8)**2),s=w*(ac[L]+.7*pk(2*L)+.9*pk(4*L)+.4*pk(L/2)-.35*pk(L/3)-.25*pk(1.5*L));if(s>bs){bs=s;best=L}}
  const a=ac[best-1]||ac[best],b=ac[best],c=ac[best+1]||ac[best],den=a-2*b+c,p=best+(den?.5*(a-c)/den:0);return Math.max(lmin,Math.min(lmax,p))}
/* velocidad en cada momento: autocorrelación por ventanas y el camino más creíble (sigue cambios de sección y a músicos en vivo) */
function tempoPath(o,fps,p0){const N=o.length,hop=Math.round(fps),half=Math.round(fps*4.5),nW=Math.max(1,Math.ceil(N/hop)),nB=65,lag=Array.from({length:nB},(_,b)=>p0*Math.pow(2,(b-32)/48)),S=[];
  for(let w=0;w<nW;w++){const c=w*hop,a=Math.max(0,c-half),z=Math.min(N,c+half);let e=1e-6;for(let t=a;t<z;t++)e+=o[t]*o[t];const mem={},ac=L=>{L=Math.round(L);if(mem[L]!==undefined)return mem[L];let v=0;for(let t=a;t+L<z;t++)v+=o[t]*o[t+L];return mem[L]=v/e*(z-a)/Math.max(1,z-a-L)},pk=x=>Math.max(ac(x-.6),ac(x),ac(x+.6));
    S.push(lag.map((L,b)=>pk(L)+.7*pk(2*L)+.9*pk(4*L)+.4*pk(L/2)-.35*pk(L/3)-.25*pk(1.5*L)-.9*Math.pow((b-32)/48,2)))}
  const V=[S[0].slice()],B=[];for(let w=1;w<nW;w++){const P=V[w-1],v=[],bk=[];let m=-1e9,mi=0;P.forEach((x,q)=>{if(x>m){m=x;mi=q}});for(let b=0;b<nB;b++){let best=m-1.6,bi=mi;for(let q=Math.max(0,b-3);q<=Math.min(nB-1,b+3);q++){const c=P[q]-.09*Math.abs(q-b);if(c>best){best=c;bi=q}}v.push(best+S[w][b]);bk.push(bi)}V.push(v);B.push(bk)}
  let b=0;V[nW-1].forEach((x,q)=>{if(x>V[nW-1][b])b=q});const path=[b];for(let w=nW-1;w>0;w--)path.unshift(b=B[w-1][b]);
  return t=>{const f=Math.max(0,Math.min(nW-1,t/hop)),i=Math.floor(f),u=f-i,A=lag[path[i]],Z=lag[path[Math.min(nW-1,i+1)]];return Math.abs(Math.log(A/Z))>.08?(u<.5?A:Z):A*(1-u)+Z*u}}
/* un compás de 7/8 deja un hueco de pulso y medio: se permite, pero tiene que valer la pena */
function beatTrack(o,per,JC){const N=o.length,C=new Float32Array(N),B=new Int32Array(N).fill(-1),tight=400;
  for(let t=0;t<N;t++){const p=per(t);let best=-1e9,bi=-1;const a=Math.max(0,Math.round(t-1.75*p)),z=Math.round(t-p*.6);for(let u=a;u<=z;u++){const r=(t-u)/p,l1=Math.log(r),l2=Math.log(r/1.5),s=C[u]-Math.min(tight*l1*l1,JC+tight*l2*l2);if(s>best){best=s;bi=u}}C[t]=o[t]+(bi>=0?Math.max(0,best):0);B[t]=bi>=0&&best>0?bi:-1}
  let t=N-1,bv=-1;for(let u=Math.max(0,Math.floor(N-per(N-1)));u<N;u++)if(C[u]>bv){bv=C[u];t=u}const out=[];while(t>=0){out.push(t);t=B[t]}return out.reverse()}
function beatsOf(x,sr){const E=onsetEnv(x,sr),p=tempoOf(E.o,E.fps),per=tempoPath(E.o,E.fps,p),mix=E.o.map((v,i)=>KO*v+KL*E.low[i]),fr=beatTrack(mix,per,KJ);let beats=fr.map(f=>f/E.fps+E.off+.022);
  const iv=p/E.fps;if(beats.length<4){beats=[];for(let t=E.off;t<x.length/sr;t+=iv)beats.push(t)}
  const i0=per(0)/E.fps,i1=per(E.o.length-1)/E.fps;while(beats[0]-i0>=0)beats.unshift(beats[0]-i0);const end=x.length/sr;while(beats[beats.length-1]+i1<end)beats.push(beats[beats.length-1]+i1);
  const lowAt=b=>{const f=Math.round((b-E.off)*E.fps);let s=0;for(let j=f-1;j<=f+1;j++)s+=E.low[j]||0;return s};
  // corcheas que dura cada pulso: 2 normalmente, 3 donde el compás es impar
  const e8=beats.slice(1).map((b,i)=>{const q=per(Math.max(0,((beats[i]+b)/2-E.off)*E.fps))/E.fps;return (b-beats[i])/q>1.27?3:2});e8.push(2);const D=[];for(let i=0;i+8<beats.length;i++){let n=0;for(let j=i;j<i+8;j++)n+=e8[j];D.push((beats[i+8]-beats[i])/n*2)}D.sort((a,b)=>a-b);
  const attAt=b=>{const f=Math.round((b-.022-E.off)*E.fps);let m=0;for(let q=f-2;q<=f+2;q++)m=Math.max(m,E.o[q]||0);return m};
  return {beats,bpm:Math.round(60/(D[D.length>>1]||iv)),lowAt,attAt,e8}}
function offbeat(B,x,sr){const F=chromaFrames(x,sr),G=[],P=[];B.beats.forEach((b,i)=>{const z=B.beats[i+1];if(z===undefined)return;for(let j=0;j<B.e8[i];j++){G.push(b+(z-b)*j/B.e8[i]);P.push(j?1:0)}});if(G.length<32)return {r:0,att:9,flip:false};
  const at=t=>Math.round((t-F.off)*F.fps),avg=(a,z)=>{const c=new Float32Array(12);for(let f=Math.max(0,at(a)+1);f<Math.min(F.ch.length,at(z)-1);f++)for(let k=0;k<12;k++)c[k]+=F.ch[f][k];let n=0;for(let k=0;k<12;k++){c[k]=Math.sqrt(c[k]);n+=c[k]*c[k]}n=Math.sqrt(n)||1;return c.map(v=>v/n)};
  const nov=G.map((t,i)=>{if(i<4||i>G.length-5)return 0;const a=avg(G[i-4],t),b=avg(t,G[i+4]);let d=0;for(let k=0;k<12;k++)d+=a[k]*b[k];return 1-d}),pk=nov.map((v,i)=>v>0&&[1,2].every(q=>v>=(nov[i-q]||0)&&v>(nov[i+q]||0))?v:0),srt=pk.filter(v=>v).sort((a,b)=>b-a),th=(srt[Math.floor(srt.length*.1)]||1)*.45,S=[0,0],O=[0,0],c=[0,0];
  G.forEach((t,i)=>{if(pk[i]>th)S[P[i]]+=pk[i];c[P[i]]++;O[P[i]]+=B.attAt(t)});const r=(S[0]-S[1])/(S[0]+S[1]||1),att=Math.log((O[0]/c[0]+.02)/(O[1]/c[1]+.02));return {r,att,flip:r<.15&&att<.8}}
function halfShift(B){const n=B.beats.length,mv=B.beats.map((b,i)=>i+1<n?b+(B.beats[i+1]-b)/B.e8[i]:0).slice(0,-1),e8=B.e8.slice(0,-1);const g=(B.beats[1]-B.beats[0])/B.e8[0];if(mv[0]-2*g>=0){mv.unshift(mv[0]-2*g);e8.unshift(2)}return {...B,beats:mv,e8}}
const KO=1,KL=1.4,KJ=9;

/* acordes: cromagrama sincronizado al pulso, plantillas y Viterbi */
function chromaFrames(x,sr){const n=4096,hop=1024,bins=[],bassB=[];for(let k=1;k<n/2;k++){const f=k*sr/n;if(f<40)continue;if(f>2000)break;const pc=((Math.round(69+12*Math.log2(f/440))%12)+12)%12;if(f>=55)bins.push([k,pc]);if(f<=260)bassB.push([k,pc])}
  const ch=[],bs=[],en=[];stftEach(x,n,hop,(f,mag)=>{const c=new Float32Array(12),b=new Float32Array(12);let e=0;for(const [k,pc] of bins){c[pc]+=mag[k];e+=mag[k]*mag[k]}for(const [k,pc] of bassB)b[pc]+=mag[k];ch.push(c);bs.push(b);en.push(e)});
  return {ch,bs,en,fps:sr/hop,off:n/2/sr}}
const NAMES=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];
function chordsOf(x,sr,beats){const F=chromaFrames(x,sr),nb=beats.length-1;if(nb<1)return [];const eMed=pctl(F.en,.5)||1e-9;
  const S=[];for(let i=0;i<nb;i++){const a=Math.max(0,Math.floor((beats[i]-F.off)*F.fps)),z=Math.min(F.ch.length,Math.max(a+1,Math.floor((beats[i+1]-F.off)*F.fps)));const c=new Float32Array(12),b=new Float32Array(12);let e=0,cnt=0;
    for(let f=a;f<z;f++){for(let k=0;k<12;k++){c[k]+=F.ch[f][k];b[k]+=F.bs[f][k]}e+=F.en[f];cnt++}
    let m=0;for(let k=0;k<12;k++){c[k]=Math.log(1+c[k]/(cnt||1)*20);m=Math.max(m,c[k])}let nn=0;for(let k=0;k<12;k++)nn+=c[k]*c[k];nn=Math.sqrt(nn)||1;for(let k=0;k<12;k++)c[k]/=nn;
    let bm=0;for(let k=0;k<12;k++)bm=Math.max(bm,b[k]);for(let k=0;k<12;k++)b[k]=bm?b[k]/bm:0;S.push({c,b,quiet:cnt===0||e/(cnt||1)<eMed*.04})}
  const T=[];for(let r=0;r<12;r++)for(const [q,iv,w] of [['',[0,4,7],[1,.85,.9]],['m',[0,3,7],[1,.85,.9]]]){const t=new Float32Array(12);iv.forEach((d,j)=>t[(r+d)%12]=w[j]);let n=0;for(const v of t)n+=v*v;n=Math.sqrt(n);for(let k=0;k<12;k++)t[k]/=n;T.push({r,q,t,name:NAMES[r]+q})}
  const K=T.length+1,emit=S.map(s=>{const e=new Float32Array(K);if(s.quiet){e.fill(-3);e[K-1]=0;return e}for(let j=0;j<T.length;j++){let d=0;for(let k=0;k<12;k++)d+=s.c[k]*T[j].t[k];e[j]=12*(d+.22*s.b[T[j].r])}e[K-1]=12*.55;return e});
  const stay=Math.log(.88),sw=Math.log(.12/(K-1));let V=emit[0].slice(),BP=[];for(let i=1;i<nb;i++){const nv=new Float32Array(K),bp=new Int16Array(K);let bestPrev=0;for(let j=1;j<K;j++)if(V[j]>V[bestPrev])bestPrev=j;
    for(let j=0;j<K;j++){const s1=V[j]+stay,s2=V[bestPrev]+sw;if(s1>=s2||bestPrev===j){nv[j]=s1+emit[i][j];bp[j]=j}else{nv[j]=s2+emit[i][j];bp[j]=bestPrev}}V=nv;BP.push(bp)}
  let j=0;for(let k=1;k<K;k++)if(V[k]>V[j])j=k;const lab=new Int16Array(nb);lab[nb-1]=j;for(let i=nb-1;i>0;i--){j=BP[i-1][j];lab[i-1]=j}
  for(let i=1;i<nb-1;i++)if(lab[i-1]===lab[i+1]&&lab[i]!==lab[i-1])lab[i]=lab[i-1];
  const segs=[];for(let i=0;i<nb;i++){const L=lab[i];if(L===K-1)continue;const last=segs[segs.length-1];if(last&&last.j===L&&Math.abs(last.t1-beats[i])<1e-6)last.t1=beats[i+1];else segs.push({j:L,t0:beats[i],t1:beats[i+1]})}
  return segs.map(s=>[+s.t0.toFixed(3),+s.t1.toFixed(3),T[s.j].name,T[s.j].r,T[s.j].q])}
function barsOf(beats,chords,lowAt,e8){const N=beats.length,ch=new Uint8Array(N);chords.forEach(c=>{const i=beats.findIndex(b=>Math.abs(b-c[0])<.02);if(i>=0)ch[i]=1});const lo=beats.map(lowAt),st=a=>{const m=a.reduce((x,y)=>x+y,0)/a.length,d=Math.sqrt(a.reduce((x,y)=>x+(y-m)**2,0)/a.length)||1;return a.map(v=>(v-m)/d)},zl=st(lo),zc=st([...ch]),sc=zl.map((v,i)=>.55*Math.max(-2,Math.min(2.5,v))+.85*zc[i]);
  const LEN={8:0,7:.9,6:.5,4:2.6,10:2.4,5:2.6,9:2.6},Ls=Object.keys(LEN).map(Number),V=Array.from({length:N+1},()=>({})),B=Array.from({length:N+1},()=>({}));
  for(let i=0;i<Math.min(N,6);i++)V[i][0]=i?-.3:0; // entrada: hasta seis pulsos antes del primer uno
  for(let i=0;i<N;i++){const from=Object.entries(V[i]);if(!from.length)continue;let s=0;for(let j=i;j<N&&s<10;j++){s+=e8[j];if(LEN[s]===undefined)continue;let best=-1e9,bl=0;for(const [l,v] of from){const c=v-(+l&&+l!==s?1.5:0);if(c>best){best=c;bl=+l}}const v=best+sc[i]-LEN[s];if(!(V[j+1][s]>=v)){V[j+1][s]=v;B[j+1][s]=[i,bl]}}}
  // final: el último compás puede quedar incompleto
  let bi=-1,bl=0,bv=-1e9;for(let i=Math.max(1,N-4);i<=N;i++)for(const [l,v] of Object.entries(V[i]))if(+l&&v>bv){bv=v;bi=i;bl=+l}
  if(bi<0)return beats.filter((_,i)=>i%4===0).map(t=>({t,e8:8}));const out=bi<N?[{t:beats[bi],e8:8}]:[];let i=bi,l=bl;while(l){const [p,pl]=B[i][l];out.unshift({t:beats[p],e8:l});i=p;l=pl}return out}
function downbeatPhase(beats,chords,lowAt){const sc=[0,0,0,0];beats.forEach((b,i)=>{sc[i%4]+=lowAt(b)});chords.forEach(c=>{const i=beats.findIndex(b=>Math.abs(b-c[0])<.02);if(i>=0)sc[i%4]+=1.5});let k=0;for(let i=1;i<4;i++)if(sc[i]>sc[k])k=i;return k}

/* notas de una sola voz (voz o bajo): YIN y segmentación */
async function yinTrack(x,sr,fmin,fmax,W,hop){const tmin=Math.max(2,Math.floor(sr/fmax)),tmax=Math.ceil(sr/fmin),nF=Math.max(0,Math.floor((x.length-W-tmax)/hop)),f0=new Float32Array(nF),rms=new Float32Array(nF),d=new Float32Array(tmax+2);
  for(let f=0;f<nF;f++){if(f%2000===1999)await sleep0();const s=f*hop;let e=0;for(let j=0;j<W;j++)e+=x[s+j]*x[s+j];rms[f]=Math.sqrt(e/W);if(rms[f]<1e-4)continue;
    for(let t=1;t<=tmax+1;t++){let sum=0;for(let j=0;j<W;j++){const dd=x[s+j]-x[s+j+t];sum+=dd*dd}d[t]=sum}
    let run=0;for(let t=1;t<=tmax+1;t++){run+=d[t];d[t]=run>0?d[t]*t/run:1}
    let best=-1,bv=1;for(let t=tmin;t<=tmax;t++){if(d[t]<.15){while(t+1<=tmax&&d[t+1]<d[t])t++;best=t;bv=d[t];break}}
    if(best<0){for(let t=tmin;t<=tmax;t++)if(d[t]<bv){bv=d[t];best=t}if(bv>.3)continue}
    const a=d[best-1],b=d[best],c=d[best+1],den=a-2*b+c;f0[f]=sr/(best+(den?.5*(a-c)/den:0))}
  return {f0,rms,dt:hop/sr,off:W/2/sr}}
function trackNotes(tr,o){const {f0,rms,dt,off}=tr,gate=pctl(rms.filter(v=>v>1e-4),.5)*o.gate,n=f0.length,m=new Float32Array(n).fill(NaN);
  for(let i=0;i<n;i++)if(f0[i]>0&&rms[i]>gate)m[i]=69+12*Math.log2(f0[i]/440);
  const med=new Float32Array(n).fill(NaN);for(let i=0;i<n;i++){const w=[];for(let j=i-2;j<=i+2;j++)if(j>=0&&j<n&&isFinite(m[j]))w.push(m[j]);if(isFinite(m[i])&&w.length>=3){w.sort((a,b)=>a-b);med[i]=w[w.length>>1]}}
  const notes=[];let cur=null,gap=0;const close=()=>{if(cur){const p=cur.ps.slice().sort((a,b)=>a-b)[cur.ps.length>>1],d=(cur.e-cur.s+1)*dt;if(d>=o.minDur)notes.push({m:Math.round(p),t:cur.s*dt+off,d,v:Math.min(127,40+Math.round(cur.r/cur.ps.length*900))});cur=null}};
  for(let i=0;i<n;i++){const v=med[i];if(!isFinite(v)){if(cur&&++gap>2)close();continue}gap=0;const att=i>=2&&rms[i]>Math.max(rms[i-1],rms[i-2])*1.35&&rms[i]-Math.min(rms[i-1],rms[i-2])>gate*.5&&cur&&i-cur.s>2;if(cur&&!att&&Math.abs(v-cur.ref)<.6){cur.ps.push(v);cur.e=i;cur.r+=rms[i];cur.ref=cur.ref*.8+v*.2}else{close();cur={s:i,e:i,ps:[v],ref:v,r:rms[i]}}}close();return notes}
function snapNotes(notes,beats,shift){if(!beats.length)return notes;const snap=t=>{let i=0;while(i<beats.length-2&&beats[i+1]<=t)i++;const b0=beats[i],b1=beats[i+1]||b0+.5,iv=b1-b0,q=Math.round((t-b0)/iv*4)/4;return b0+q*iv};
  const out=[];for(const n of notes){const t=snap(n.t);let e=snap(n.t+n.d);if(e-t<.06)e=t+(beats[1]-beats[0]||.5)/4;const last=out[out.length-1];if(last&&Math.abs(last.t-t)<1e-3){if(n.d>last.d)Object.assign(last,{m:n.m+shift,d:e-t});continue}if(last&&last.t+last.d>t)last.d=Math.max(.05,t-last.t);out.push({m:n.m+shift,t,d:e-t,v:n.v})}
  return out.filter(n=>n.d>.04)}

function normChroma(c){let n=0;const o=new Float32Array(12);for(let k=0;k<12;k++){o[k]=Math.log(1+c[k]*20);n+=o[k]*o[k]}n=Math.sqrt(n);if(n<1e-6)return null;for(let k=0;k<12;k++)o[k]/=n;return o}
function scoreChroma(notes,dur,dt,shift){const nF=Math.ceil(dur/dt)+1,raw=Array.from({length:nF},()=>new Float32Array(12));for(const n of notes){const a=Math.max(0,Math.floor(n.s/dt)),z=Math.min(nF-1,Math.ceil(n.e/dt)),pc=(((n.m+shift)%12)+12)%12;for(let f=a;f<=z;f++){const age=f*dt-n.s;raw[f][pc]+=age<.6?1:.55}}return raw.map(normChroma)}
function poolChroma(fr,k){const o=[];for(let i=0;i<fr.length;i+=k){const c=new Float32Array(12);let any=false;for(let j=i;j<Math.min(fr.length,i+k);j++)if(fr[j]){any=true;for(let q=0;q<12;q++)c[q]+=fr[j][q]}if(!any){o.push(null);continue}let n=0;for(const v of c)n+=v*v;n=Math.sqrt(n);for(let q=0;q<12;q++)c[q]/=n;o.push(c)}return o}
const cdist=(a,b)=>!a||!b?.55:1-(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]+a[4]*b[4]+a[5]*b[5]+a[6]*b[6]+a[7]*b[7]+a[8]*b[8]+a[9]*b[9]+a[10]*b[10]+a[11]*b[11]);
function bestShift(A,S){const pa=new Float32Array(12),ps=new Float32Array(12);A.forEach(c=>{if(c)for(let k=0;k<12;k++)pa[k]+=c[k]});S.forEach(c=>{if(c)for(let k=0;k<12;k++)ps[k]+=c[k]});
  const sc=[];for(let s=-6;s<6;s++){let v=0;for(let k=0;k<12;k++)v+=pa[(k+s+12)%12]*ps[k];sc.push([s,v])}return sc.sort((a,b)=>b[1]-a[1]).map(x=>x[0])}
async function dtw(A,B){const N=A.length,M=B.length,D=new Float32Array(N*M),P=new Uint8Array(N*M),INF=1e30,freeA=Math.floor(N*.35);
  for(let i=0;i<N;i++){if(i%200===199)await sleep0();for(let j=0;j<M;j++){const c=cdist(A[i],B[j]),x=i*M+j;let best,bp;
      if(j===0){best=i<=freeA?0:(i>0?D[x-M]+c:0);bp=i<=freeA?0:1}else if(i===0){best=D[x-1]+c;bp=2}
      else{const d=D[x-M-1]+c,u=D[x-M]+c*1.3,l=D[x-1]+c*1.3;if(d<=u&&d<=l){best=d;bp=3}else if(u<=l){best=u;bp=1}else{best=l;bp=2}}
      D[x]=best+(j===0&&i<=freeA?c:0);P[x]=bp}}
  let ie=N-1,bv=INF;for(let i=Math.floor(N*.6);i<N;i++){const v=D[i*M+M-1]/(i+M);if(v<bv){bv=v;ie=i}}
  const path=[];let i=ie,j=M-1,tc=0;while(i>=0&&j>=0){path.push([i,j]);tc+=cdist(A[i],B[j]);const bp=P[i*M+j];if(j===0)break;if(bp===3){i--;j--}else if(bp===1)i--;else j--;if(i<0)break}
  path.reverse();return {path,cost:tc/path.length}}
function warpFrom(path,M,dt,offA){const sum=new Float32Array(M),cnt=new Float32Array(M);for(const [i,j] of path){sum[j]+=i;cnt[j]++}
  const w=new Float32Array(M);let last=-1;for(let j=0;j<M;j++){if(cnt[j]){w[j]=sum[j]/cnt[j];last=j}else w[j]=NaN}
  for(let j=0;j<M;j++)if(isNaN(w[j])){let a=j-1;while(a>=0&&isNaN(w[a]))a--;let b=j+1;while(b<M&&isNaN(w[b]))b++;w[j]=a<0?(b<M?w[b]-(b-j):j):b>=M?w[a]+(j-a):w[a]+(w[b]-w[a])*(j-a)/(b-a)}
  const sm=new Float32Array(M);for(let j=0;j<M;j++){let s=0,c=0;for(let k=Math.max(0,j-2);k<=Math.min(M-1,j+2);k++){s+=w[k];c++}sm[j]=s/c}for(let j=1;j<M;j++)if(sm[j]<sm[j-1])sm[j]=sm[j-1];
  return ts=>{const x=ts/dt;if(x<=0)return sm[0]*dt+offA+x*dt;if(x>=M-1)return sm[M-1]*dt+offA+(x-M+1)*dt;const a=Math.floor(x),f=x-a;return (sm[a]+(sm[a+1]-sm[a])*f)*dt+offA}}
function snapGrid(t,beats,tol){let i=0,lo=0,hi=beats.length-2;while(lo<=hi){const mid=(lo+hi)>>1;if(beats[mid]<=t){i=mid;lo=mid+1}else hi=mid-1}const b0=beats[i],b1=beats[i+1]||b0+.5,q=b0+Math.round((t-b0)/(b1-b0)*4)/4*(b1-b0);return Math.abs(q-t)<=tol?q:t}
function chordsFromNotes(notes,beats){const out=[];const T=[];for(let r=0;r<12;r++)for(const [q,iv] of [['',[0,4,7]],['m',[0,3,7]]])T.push({r,q,iv});
  for(let i=0;i+1<beats.length;i++){const a=beats[i],z=beats[i+1],c=new Float32Array(12);let lowM=999,lowPc=-1,any=false;for(const n of notes){const ov=Math.min(z,n.t+n.d)-Math.max(a,n.t);if(ov<=0)continue;any=true;c[n.m%12]+=ov;if(n.m<lowM){lowM=n.m;lowPc=n.m%12}}
    if(!any){out.push(null);continue}let best=null,bv=-1;for(const t of T){const v=c[t.r]*1.1+c[(t.r+t.iv[1])%12]+c[(t.r+t.iv[2])%12]*.9+(lowPc===t.r?.25*(z-a):0)-c[(t.r+(t.q?4:3))%12]*.6;if(v>bv){bv=v;best=t}}out.push(best)}
  const segs=[];out.forEach((t,i)=>{if(!t)return;const nm=NAMES[t.r]+t.q,l=segs[segs.length-1];if(l&&l[2]===nm&&Math.abs(l[1]-beats[i])<1e-6)l[1]=beats[i+1];else segs.push([beats[i],beats[i+1],nm,t.r,t.q])});
  return segs.map(s=>[+s[0].toFixed(3),+s[1].toFixed(3),s[2],s[3],s[4]])}
function alignedSim(aFrames,off,parts){const nF=aFrames.length,raw=Array.from({length:nF},()=>new Float32Array(12));for(const p of parts)for(const n of p.notes){const a=Math.max(0,Math.round((n.t-off)/CDT)),z=Math.min(nF-1,Math.round((n.t+n.d-off)/CDT));for(let f=a;f<=z;f++){const age=(f-a)*CDT;raw[f][((n.m%12)+12)%12]+=age<.6?1:.55}}
  let s=0,c=0;for(let f=0;f<nF;f++){const b=normChroma(raw[f]),a=aFrames[f];if(!a||!b)continue;let d=0;for(let k=0;k<12;k++)d+=a[k]*b[k];s+=d;c++}return c?s/c:0}
function onsetSim(env,parts){const {o,fps,off}=env;let s=0,c=0;const seen=new Set();for(const p of parts)for(const n of p.notes){const f=Math.round((n.t-off)*fps);if(f<1||f>=o.length-1||seen.has(f))continue;seen.add(f);s+=Math.max(o[f-1],o[f],o[f+1]);c++}return c?s/c:0}
const shiftParts=(parts,d)=>parts.map(p=>({...p,notes:p.notes.map(n=>({...n,t:n.t+d}))}));
function roleOf(name,notes){const n=(name||'').toLowerCase();if(/voz|voice|vocal|cant|melod|lead|soprano/.test(n))return 'vocals';if(/bajo|bass|contrabajo/.test(n))return 'bass';const av=notes.reduce((a,x)=>a+x.m,0)/notes.length;return av<48?'bass':'other'}
function beatSimF(sb,notes,shift,aRaw,off){const sbC=[];for(let k=0;k+1<sb.length;k++){const c=new Float32Array(12),a=sb[k],z=sb[k+1];for(const n of notes){const ov=Math.min(z,n.e)-Math.max(a,n.s);if(ov>0)c[(((n.m+shift)%12)+12)%12]+=ov}sbC.push(normChroma(c))}sbC.push(null);
  return G=>{const gC=[];for(let j=0;j<G.length;j++){const a=Math.max(0,Math.round((G[j]-off)/CDT)),z=Math.min(aRaw.length,Math.max(a+1,Math.round(((G[j+1]??G[j]+.5)-off)/CDT))),c=new Float32Array(12);let any=false;for(let f=a;f<z;f++)if(aRaw[f]){any=true;for(let q=0;q<12;q++)c[q]+=aRaw[f][q]}gC.push(any?normChroma(c.map(v=>v/(z-a)*.05)):null)}
    return (k,j)=>{const x=sbC[k],y=gC[j];if(!x||!y)return .5;let d=0;for(let q=0;q<12;q++)d+=x[q]*y[q];return d}}}
function gridsFor(AB){const iv=AB.length>1?(AB[AB.length-1]-AB[0])/(AB.length-1):.5,half=[];for(let i=0;i<AB.length;i++){half.push(AB[i]);if(i+1<AB.length)half.push((AB[i]+AB[i+1])/2)}
  return [{G:AB,giv:iv},{G:half,giv:iv/2},{G:AB.filter((_,i)=>i%2===0),giv:iv*2},{G:AB.filter((_,i)=>i%2===1),giv:iv*2}]}
function beatLock(sb,warp,grid,simF){const W=sb.map(warp),G=grid.G,giv=grid.giv,K=sb.length;if(G.length<4||K<4)return null;const sim=simF?simF(G):null;
  const near=t=>{let lo=0,hi=G.length-1;while(lo<hi){const m=(lo+hi)>>1;if(G[m]<t)lo=m+1;else hi=m}if(lo>0&&Math.abs(G[lo-1]-t)<Math.abs(G[lo]-t))lo--;return lo};
  let dmin=1e9,dmax=-1e9;const cand=[];for(let k=0;k<K;k++){const j=near(W[k]);const c=[];for(let q=j-3;q<=j+3;q++)if(q>=0&&q<G.length){c.push(q-k);dmin=Math.min(dmin,q-k);dmax=Math.max(dmax,q-k)}cand.push(c)}
  const R=dmax-dmin+1,INF=1e9,lam=5,cost=(k,d)=>{const j=k+d;if(j<0||j>=G.length)return 3;const c=Math.min(3,Math.abs(G[j]-W[k])/giv);return sim?.5*c+2*(1-sim(k,j)):c};
  let V=new Float32Array(R).fill(INF);for(let d=0;d<R;d++)V[d]=cost(0,d+dmin);const BP=[];
  for(let k=1;k<K;k++){let bi=0;for(let d=1;d<R;d++)if(V[d]<V[bi])bi=d;const nv=new Float32Array(R),bp=new Int32Array(R);const cs=new Set(cand[k].map(x=>x-dmin));
    for(let d=0;d<R;d++){const stay=V[d],sw=V[bi]+lam;let from,v;if(stay<=sw){from=d;v=stay}else{from=bi;v=sw}nv[d]=v+(cs.has(d)?cost(k,d+dmin):3);bp[d]=from}V=nv;BP.push(bp)}
  let d=0;for(let q=1;q<R;q++)if(V[q]<V[d])d=q;const D=new Int32Array(K);D[K-1]=d;for(let k=K-1;k>0;k--){d=BP[k-1][d];D[k-1]=d}
  const A=new Float64Array(K);let ok=0;for(let k=0;k<K;k++){const j=k+D[k]+dmin;if(j>=0&&j<G.length){A[k]=G[j];if(Math.abs(G[j]-W[k])<1.5*giv)ok++}else A[k]=NaN}
  for(let k=0;k<K;k++)if(isNaN(A[k])){let a=k-1;while(a>=0&&isNaN(A[a]))a--;let b=k+1;while(b<K&&isNaN(A[b]))b++;A[k]=a>=0&&b<K?A[a]+(A[b]-A[a])*(k-a)/(b-a):a>=0?A[a]+(k-a)*giv:A[b]-(b-k)*giv}
  for(let k=1;k<K;k++)if(A[k]<=A[k-1])A[k]=A[k-1]+1e-3;
  return {f:t=>{if(t<=sb[0])return A[0]-(sb[0]-t)*((A[1]-A[0])/(sb[1]-sb[0]||1));if(t>=sb[K-1])return A[K-1]+(t-sb[K-1])*((A[K-1]-A[K-2])/(sb[K-1]-sb[K-2]||1));let lo=0,hi=K-2;while(lo<hi){const m=(lo+hi+1)>>1;if(sb[m]<=t)lo=m;else hi=m-1}return A[lo]+(A[lo+1]-A[lo])*(t-sb[lo])/((sb[lo+1]-sb[lo])||1)},locked:ok/K,map:A}}
// último ajuste, sin depender del pulso: cada compás se mueve hasta donde de verdad se oyen empezar sus notas
function settleBars(x,sr,notes,bars,f,dur){const N=bars.length,ND=33,st=.015,D=Array.from({length:ND},(_,i)=>(i-16)*st),W=Math.round(sr*.08),g=Math.round(sr*.008),E=Array.from({length:N},()=>new Float64Array(ND)),C=new Float64Array(N);if(N<6)return null;
  const pw=(a,w)=>{if(a<0||a+W>x.length)return 0;const c=2*Math.cos(w);let u=0,v=0;for(let i=a;i<a+W;i++){const y=x[i]+c*u-v;v=u;u=y}return u*u+v*v-c*u*v},seen=new Set(),per=Array.from({length:N},()=>[]);
  let b=0;for(const n of [...notes].sort((p,q)=>p.s-q.s)){while(b+1<N&&bars[b+1]<=n.s+.005)b++;const k=n.s.toFixed(2)+':'+n.m;if(seen.has(k))continue;seen.add(k);per[b].push(n)}
  per.forEach((L0,b)=>{const K=L0.filter(n=>n.k),L1=L0.filter(n=>!n.k),s1=Math.max(1,Math.ceil(L1.length/16)),L=[...L1.filter((_,i)=>i%s1===0),...K],s=1;for(let i=0;i<L.length;i+=s){const n=L[i],t=f(n.s);if(t<.5||t>dur-.6)continue;const w=2*Math.PI*(n.k?60:440*Math.pow(2,(n.m-69)/12))/sr,m=ND+2*Math.ceil((W+g)/(st*sr)),H=Math.ceil((W+g)/(st*sr));
    // energía de la nota en ventanas seguidas; el ataque es lo de después entre lo de antes
    const P=new Float64Array(m);for(let j=0;j<m;j++){const a=Math.round((t-(n.k?.05:0)+D[0]+(j-H)*st)*sr);P[j]=1e-3+pw(a,w)+(n.k?pw(a,w*1.5):w*2<2.8?pw(a,w*2):0)}
    for(let d=0;d<ND;d++)E[b][d]+=(n.k?2:1)*Math.max(-1.5,Math.min(2.5,Math.log(P[d+H]/P[d])));C[b]+=n.k?2:1}});
  // un compás solo engaña: cuenta con sus vecinos, y de uno a otro casi no cambia
  const Z=E.map((_,b)=>{const o=new Float64Array(ND);let c=0;for(let q=-2;q<=2;q++)if(E[b+q]){const w=q?1/(1+Math.abs(q)):1;c+=w*C[b+q];for(let d=0;d<ND;d++)o[d]+=w*E[b+q][d]}if(c)for(let d=0;d<ND;d++)o[d]/=Math.max(4,c);return o});
  let V=Z[0].map((v,d)=>v-.002*Math.abs(d-16)),B=[];for(let b=1;b<N;b++){const nv=new Float64Array(ND),bp=new Int16Array(ND);let top=0;for(let d=1;d<ND;d++)if(V[d]>V[top])top=d;for(let d=0;d<ND;d++){let best=V[top]-1.2,bi=top;for(let j=Math.max(0,d-3);j<=Math.min(ND-1,d+3);j++){const v=V[j]-.06*Math.abs(j-d);if(v>best){best=v;bi=j}}nv[d]=best+Z[b][d]-.002*Math.abs(d-16);bp[d]=bi}V=nv;B.push(bp)}
  let d=0;for(let i=1;i<ND;i++)if(V[i]>V[d])d=i;const O=new Array(N);O[N-1]=D[d];for(let b=N-1;b>0;b--){d=B[b-1][d];O[b-1]=D[d]}
  let a=0,z=0;for(let b=0;b<N;b++){a+=Z[b][Math.round((O[b]-D[0])/st)];z+=Z[b][16]}if(a<z+.02*N)return null;
  const M=bars.map((t,b)=>f(t)+O[b]);for(let b=1;b<N;b++)if(M[b]<=M[b-1])return null;
  return t=>{let lo=0,hi=N-1;while(lo<hi){const m=(lo+hi+1)>>1;if(bars[m]<=t)lo=m;else hi=m-1}const e=lo+1<N?Math.max(0,Math.min(1,(t-bars[lo])/(bars[lo+1]-bars[lo]))):0;return f(t)+O[lo]*(1-e)+(lo+1<N?O[lo+1]:O[lo])*e}}
// ¿cada nota escrita empieza a sonar justo ahí? compara su fuerza antes y después del ataque. Distingue una corchea de la siguiente
function attackFit(x,sr,ps){const all=ps.filter(p=>!p.drum).flatMap(p=>p.notes),st=Math.max(1,Math.floor(all.length/900)),W=Math.round(sr*.1),g=Math.round(sr*.012);let s=0,n=0;
  const pw=(a,w)=>{if(a<0||a+W>x.length)return 0;const c=2*Math.cos(w);let u=0,v=0;for(let i=a;i<a+W;i++){const y=x[i]+c*u-v;v=u;u=y}return u*u+v*v-c*u*v};
  for(let i=0;i<all.length;i+=st){const o=all[i],t=Math.round(o.t*sr);if(t<W||t+W+g>x.length)continue;const w=2*Math.PI*440*Math.pow(2,(o.m-69)/12)/sr;let a=1e-3,b=1e-3;for(const h of [1,2]){if(w*h>2.8)continue;a+=pw(t-W-g,w*h);b+=pw(t+g,w*h)}s+=Math.max(-1,Math.min(2,Math.log(b/a)));n++}return n?s/n:0}
// partitura y grabación, corchea contra corchea: así un 7/8 no corre lo que sigue. Puede saltar si a una le falta un pedazo
function gridLock(sb,G,simF,one,down){const K=sb.length,M=G.length,sim=simF(G),d0=-Math.floor(K*.35),R=Math.max(1,M-Math.floor(K*.35)-d0),lam=12,LS=2,out=2;let V=new Float32Array(R),BP=[];const cost=(k,d)=>{const j=k+d+d0;return j<0||j>=M-1?out:2*(1-sim(k,j))+(one&&one[k]?down[j]?-.35:.35:0)};
  for(let d=0;d<R;d++)V[d]=cost(0,d);for(let k=1;k<K;k++){let bi=0;for(let d=1;d<R;d++)if(V[d]<V[bi])bi=d;const nv=new Float32Array(R),bp=new Int32Array(R);for(let d=0;d<R;d++){let v=V[d],f=d;if(V[bi]+lam<v){v=V[bi]+lam;f=bi}for(let q=-3;q<=3;q++)if(q&&d+q>=0&&d+q<R&&V[d+q]+LS+.15*Math.abs(q)<v){v=V[d+q]+LS+.15*Math.abs(q);f=d+q}nv[d]=v+cost(k,d);bp[d]=f}V=nv;BP.push(bp)}
  let d=0;for(let i=1;i<R;i++)if(V[i]<V[d])d=i;const A=new Float64Array(K),iv=(G[M-1]-G[0])/(M-1),at=j=>j<0?G[0]+j*iv:j>=M?G[M-1]+(j-M+1)*iv:G[j];for(let k=K-1;k>=0;k--){A[k]=at(k+d+d0);if(k)d=BP[k-1][d]}for(let k=1;k<K;k++)if(A[k]<=A[k-1])A[k]=A[k-1]+1e-3;
  return t=>{let lo=0,hi=K-2;while(lo<hi){const m=(lo+hi+1)>>1;if(sb[m]<=t)lo=m;else hi=m-1}return A[lo]+(A[lo+1]-A[lo])*(t-sb[lo])/((sb[lo+1]-sb[lo])||1)}}
async function alignScore(rec,sc,audioMono,onStep,forced){const fr=chromaFrames(audioMono,11025);let aRaw=fr.ch.map(normChroma);
  // las notas de guitarra ya reconocidas pesan más que el sonido de la mezcla
  if(rec.gt&&rec.gt.length>20){const g=scoreChroma(rec.gt.map(n=>({s:n.t-fr.off,e:n.t+n.d-fr.off,m:n.m})),aRaw.length*CDT,CDT,0);aRaw=aRaw.map((a,i)=>{const b=g[i];if(!a||!b)return a;const o=new Float32Array(12);let n=0;for(let k=0;k<12;k++){o[k]=.35*a[k]+.65*b[k];n+=o[k]*o[k]}n=Math.sqrt(n)||1;for(let k=0;k<12;k++)o[k]/=n;return o})}
  const POOL=1,A=poolChroma(aRaw,POOL),dt=CDT*POOL;
  const all=sc.parts.filter(p=>!p.drum).flatMap(p=>p.notes),dur=Math.max(...all.map(n=>n.e));
  onStep('key');await sleep0();if(forced==null&&sc.beats&&sc.beats.length>15&&rec.beats.length>15){const sb=sc.beats,K=sb.length,G=rec.beats,r=((G[G.length-1]-G[0])/(G.length-1))/((sb[K-1]-sb[0])/(K-1)),V=[];for(let sh=-6;sh<6;sh++){const sim=beatSimF(sb,all,sh,aRaw,fr.off)(G);let b=0;for(let o=-Math.floor(K*.3);o<=G.length-Math.floor(K*.6);o++){let v=0,c=0;for(let k=0;k<K-1;k++){const j=k+o;if(j<0||j>=G.length-1)continue;v+=sim(k,j);c++}if(c>K*.6)b=Math.max(b,v/c*(.9+.1*c/K))}V.push([sh,b+(sh===0?.01:0)])}V.sort((a,b)=>b[1]-a[1]);if(r>.55&&r<1.8&&V[0][1]>V[1][1]+.015)forced=V[0][0]}
  onStep('key');await sleep0();const S0=poolChroma(scoreChroma(all,dur,CDT,0),POOL),rank=bestShift(A,S0),cands=forced!=null?[forced]:[...new Set([0,...rank.slice(0,3)])];
  let best=null;for(const sh of cands){const Ss=sh?poolChroma(scoreChroma(all,dur,CDT,sh),POOL):S0,r=await dtw(A,Ss),adj=r.cost-(sh===0?.015:0);if(!best||adj<best.adj)best={sh,S:Ss,path:r.path,cost:r.cost,adj}}
  const shift=best.sh,S=best.S;onStep('align');await sleep0();const {path,cost}=best,warp0=warpFrom(path,S.length,dt,fr.off),beats=rec.beats;
  const mk=(warp,tol)=>sc.parts.filter(p=>!p.drum&&p.notes.length).map(p=>{const role=roleOf(p.name,p.notes),hasH=p.notes.some(n=>n.h==='L');
    const ns=p.notes.map(n=>{const t=snapGrid(warp(n.s),beats,tol),e=snapGrid(warp(n.e),beats,tol);return {m:n.m+shift,t,d:Math.max(.06,e-t),h:n.h||(hasH?'R':(role==='bass'?'L':'R'))}}).filter(n=>n.t>=0&&n.t<rec.dur+1).sort((a,b)=>a.t-b.t||a.m-b.m);
    if(!hasH&&role!=='bass'&&role!=='vocals'){const lows=ns.filter(n=>n.m<60).length;if(lows>ns.length*.2&&lows<ns.length*.8)ns.forEach(n=>n.h=n.m<60?'L':'R')}
    return {name:p.name,role,notes:ns}});
  const opts=[];if(sc.beats&&sc.beats.length>3&&beats.length>3){const W=sc.beats.map(warp0),iv=(beats[beats.length-1]-beats[0])/(beats.length-1),ratio=(sc.beats.length-1)/Math.max(1,(W[W.length-1]-W[0])/iv),G=gridsFor(beats),use=ratio>1.5?[G[1]]:ratio<.7?[G[2],G[3]]:[G[0]];
    const simF=beatSimF(sc.beats,all,shift,aRaw,fr.off);for(const g of use){const bl=beatLock(sc.beats,warp0,g,simF);if(bl&&bl.locked>.5)opts.push({f:bl.f,tol:.03,how:'beat',locked:bl.locked})}}
  // segunda idea: la partitura completa corrida un número entero de pulsos, sin saltos
  if(sc.beats&&sc.beats.length>7&&beats.length>7){const sb=sc.beats,K=sb.length,simF=beatSimF(sb,all,shift,aRaw,fr.off),C=[];for(const g of gridsFor(beats)){const G=g.G,sim=simF(G),r=g.giv/((sb[K-1]-sb[0])/(K-1));if(r<.55||r>1.8)continue;for(let o=-Math.floor(K*.3);o<=G.length-Math.floor(K*.7);o++){let v=0,c=0;for(let k=0;k<K-1;k++){const j=k+o;if(j<0||j>=G.length-1)continue;v+=sim(k,j);c++}if(c>K*.6)C.push({v:v/c*(.9+.1*c/K),o,G,giv:g.giv})}}
    C.sort((x,y)=>y.v-x.v);for(const {o,G,giv} of C.slice(0,6)){const A2=Float64Array.from(sb,(_,k)=>{const j=k+o;return j<0?G[0]+j*giv:j>=G.length?G[G.length-1]+(j-G.length+1)*giv:G[j]});opts.push({tol:.03,how:'beat',locked:1,f:t=>{let lo=0,hi=K-2;while(lo<hi){const m=(lo+hi+1)>>1;if(sb[m]<=t)lo=m;else hi=m-1}return A2[lo]+(A2[lo+1]-A2[lo])*(t-sb[lo])/((sb[lo+1]-sb[lo])||1)}})}}
  if(sc.b8&&sc.b8.length>15&&beats.length>7){const G8=[];beats.forEach((b,i)=>{const z=beats[i+1];if(z===undefined)return void G8.push(b);const n=rec.e8?.[i]||2;for(let k=0;k<n;k++)G8.push(b+(z-b)*k/n)});const simF=beatSimF(sc.b8,all,shift,aRaw,fr.off),g4=G8.filter((_,i)=>i%2===0),r=((G8[G8.length-1]-G8[0])/(G8.length-1))/((sc.b8[sc.b8.length-1]-sc.b8[0])/(sc.b8.length-1)),dbl=[];G8.forEach((b,i)=>{dbl.push(b);if(i+1<G8.length)dbl.push((b+G8[i+1])/2)});
    await sleep0();const GG=r>1.5?dbl:r<.68?g4:G8,dn=GG.map(t=>rec.down.some(x=>Math.abs(x-t)<.03));if(rec.e8?.includes(3)||sc.odd)opts.length=0;opts.push({f:gridLock(sc.b8,GG,simF,sc.one,dn),tol:.03,how:'beat',locked:1});opts.push({f:gridLock(sc.b8,GG,simF,null,dn),tol:.03,how:'beat',locked:1})}
  const ones=f=>{if(!sc.one||rec.down.length<4)return 0;let a=0,n=0;sc.b8.forEach((t,k)=>{if(!sc.one[k])return;const x=f(t);if(x<0||x>rec.dur)return;n++;if(rec.down.some(d=>Math.abs(d-x)<.07))a++});return n?a/n:0};
  if(!opts.length)opts.push({f:warp0,tol:0,how:'dtw'});
  const env=onsetEnv(audioMono,11025),score=ps=>alignedSim(aRaw,fr.off,ps)+.25*Math.min(2,onsetSim(env,ps));
  let pick=null;const b8=sc.b8||[],try1=async(f,o,tol)=>{await sleep0();const ps=mk(f,tol),at=attackFit(audioMono,11025,ps),sim=score(ps)+(o.how==='beat'?.02:0)+.4*ps.reduce((a,p)=>a+p.notes.length,0)/Math.max(1,all.length)+.04*ones(f)+.6*at;if(globalThis.DBG)console.log('   ',at.toFixed(3),sim.toFixed(3));if(!pick||sim>pick.sim)pick={...o,f,tol,parts:ps,sim}};
  for(const o of opts){await try1(o.f,o,o.tol);
    // media vez antes y media después: si el pulso venía a contratiempo, la partitura no tiene por qué seguirlo
    if(o.how==='beat'&&b8.length>15)for(const h of [-1,1])await try1(t=>{let lo=0,hi=b8.length-2;while(lo<hi){const m=(lo+hi+1)>>1;if(b8[m]<=t)lo=m;else hi=m-1}return o.f(t+h*((b8[lo+1]-b8[lo])||.3))},o,.03)}

  if(pick.how==='beat'&&sc.one){await sleep0();const f=settleBars(audioMono,11025,[...all.map(n=>({s:n.s,m:n.m+shift})),...sc.parts.filter(p=>p.drum).flatMap(p=>p.notes).filter(n=>n.m===35||n.m===36).map(n=>({s:n.s,m:0,k:1}))],b8.filter((_,k)=>sc.one[k]),pick.f,rec.dur);if(f)pick={...pick,f,tol:0,parts:mk(f,0),fino:1}}
  const parts=pick.parts,warp=pick.f;
  const allN=parts.flatMap(p=>p.notes);let chords;if(sc.chords){chords=sc.chords.map(([s,e,r,q],k)=>{const t0=snapGrid(warp(s),beats,.05),t1=e!=null?snapGrid(warp(e),beats,.05):rec.dur;return [+t0.toFixed(3),+t1.toFixed(3),NAMES[(r+shift+12)%12]+q,(r+shift+12)%12,q]}).filter(c=>c[1]>c[0])}else chords=chordsFromNotes(allN,beats);
  onStep('cmp');await sleep0();const report=compareScore(rec,parts,chords),qs=[report.chords,report.bajo].filter(v=>v!=null),fit=qs.length?Math.round(qs.reduce((x,y)=>x+y,0)/qs.length):Math.round(clamp((1-cost-.3)/.55,0,1)*100);report.how=pick.how;report.fino=pick.fino||0;
  return {parts,chords,shift,quality:fit,report,at:t=>snapGrid(warp(t),beats,pick.tol),beatMap:warp}}
function compareScore(rec,parts,chords){const D=rec.down,barOf=t=>{let b=1;for(let i=0;i<D.length;i++){if(D[i]<=t+1e-3)b=i+1;else break}return b},nBars=Math.max(1,D.length);
  const secA=new Float32Array(Math.ceil(nBars/4)+1),secN=new Float32Array(secA.length),diffs=[],res={};
  const active=(ns,t)=>ns.filter(n=>n.t<=t+.05&&n.t+n.d>t+.02);
  if(rec.chords.length&&chords.length){let ok=0,tot=0;const at=(cs,t)=>{for(const c of cs)if(c[0]<=t+1e-3&&c[1]>t+1e-3)return c;return null};
    for(let i=0;i+1<rec.beats.length;i++){const t=(rec.beats[i]+rec.beats[i+1])/2,a=at(rec.chords,t),b=at(chords,t);if(!a||!b)continue;tot++;const m=a[2]===b[2];if(m)ok++;const s=Math.floor((barOf(t)-1)/4);secA[s]+=m?1:0;secN[s]++;if(!m){const l=diffs[diffs.length-1];if(l&&l.k==='ch'&&l.sc===b[2]&&l.de===a[2]&&barOf(t)-l.bar2<=1)l.bar2=barOf(t);else diffs.push({k:'ch',bar:barOf(t),bar2:barOf(t),sc:b[2],de:a[2]})}}
    res.chords=tot?Math.round(ok/tot*100):null}
  const pickNotes=role=>{const p=parts.find(x=>x.role===role);return p?p.notes:null};
  const mel=pickNotes('vocals')||(()=>{const ns=parts.filter(p=>p.role!=='bass').flatMap(p=>p.notes);return ns.length?ns:null})();
  if(mel&&rec.voz.length){let ok=0,pc=0;for(const [m,t] of rec.voz){const act=active(mel,t);if(!act.length)continue;const top=act.reduce((a,b)=>b.m>a.m?b:a);if(act.some(n=>n.m%12===m%12))pc++;if(top.m%12===m%12)ok++;else if(diffs.length<60)diffs.push({k:'mel',bar:barOf(t),sc:top.m,de:m})}res.voz=Math.round(pc/rec.voz.length*100)}
  const bassN=pickNotes('bass')||parts.flatMap(p=>p.notes);if(rec.bajo.length&&bassN.length){let ok=0,cnt=0;for(const [m,t] of rec.bajo){const act=active(bassN,t);if(!act.length)continue;cnt++;const low=act.reduce((a,b)=>b.m<a.m?b:a);if(low.m%12===m%12)ok++}res.bajo=cnt?Math.round(ok/cnt*100):null}
  res.sections=Array.from(secA,(v,i)=>secN[i]?Math.round(v/secN[i]*100):null);
  const melDiff={};diffs.filter(d=>d.k==='mel').forEach(d=>{(melDiff[d.bar]=melDiff[d.bar]||[]).push(d)});
  res.diffs=[...diffs.filter(d=>d.k==='ch').map(d=>({bar:d.bar,bar2:d.bar2,t:'ch',sc:d.sc,de:d.de})),...Object.entries(melDiff).filter(([,a])=>a.length>=2).map(([b,a])=>({bar:+b,t:'mel',n:a.length,sc:a[0].sc,de:a[0].de}))].sort((a,b)=>a.bar-b.bar).slice(0,40);return res}
/* ---------- audio: a la mitad de muestras, sin eco agudo ---------- */
const HB=(()=>{const n=31,h=new Float32Array(n),c=(n-1)/2;let s=0;for(let i=0;i<n;i++){const x=i-c;h[i]=(x?Math.sin(Math.PI*x/2)/(Math.PI*x):.5)*(.54-.46*Math.cos(2*Math.PI*i/(n-1)));s+=h[i]}for(let i=0;i<n;i++)h[i]/=s;return h})();
function half(x){const n=x.length>>1,o=new Float32Array(n),c=15;for(let i=0;i<n;i++){let y=HB[c]*x[2*i];for(let k=1;k<=c;k+=2){y+=HB[c+k]*((x[2*i-k]||0)+(x[2*i+k]||0))}o[i]=y}return o}
function dbl(x){const n=x.length,o=new Float32Array(2*n),c=15;for(let i=0;i<n;i++){o[2*i]=x[i];let y=0;for(let k=1;k<=c;k+=2){const a=i-((k-1)>>1),b=i+((k+1)>>1);y+=2*HB[c+k]*((x[a]||0)+(x[b]||0))}o[2*i+1]=y}return o}
const mono=(L,R)=>{const o=new Float32Array(L.length);for(let i=0;i<o.length;i++)o[i]=(L[i]+R[i])*.5;return o};

/* ---------- varias notas a la vez: Basic Pitch ---------- */
const BPN=43844,BPF=256,BPO=15;
async function pitchMaps(x,run,onP){const hop=BPN-30*BPF,nw=Math.max(1,Math.ceil(x.length/hop)),nF=Math.ceil(x.length/BPF)+2,on=new Float32Array(nF*88),fr=new Float32Array(nF*88);let pk=0;for(const v of x)pk=Math.max(pk,Math.abs(v));const g=pk>1e-4?.8/pk:1;
  for(let w=0;w<nw;w++){const s=w*hop-BPO*BPF,b=new Float32Array(BPN);for(let i=0;i<BPN;i++)b[i]=(x[s+i]||0)*g;const r=await run(b),base=Math.round(s/BPF);for(let f=BPO;f<172-BPO+1;f++){const F=base+f;if(F<0||F>=nF)continue;for(let k=0;k<88;k++){on[F*88+k]=Math.max(on[F*88+k],r.onset[f*88+k]);fr[F*88+k]=Math.max(fr[F*88+k],r.note[f*88+k])}}if(onP)onP((w+1)/nw)}
  return {on,fr,nF}}
function mapsToNotes({on,fr,nF},o={}){const TO=o.onset??.5,TF=o.frame??.3,ML=o.min??7,TOL=11,lo=(o.lo??39)-21,hi=(o.hi??86)-21,A=(m,f,k)=>m[f*88+k];
  const inf=new Float32Array(nF*88);let mo=0,md=0;for(let f=0;f<nF;f++)for(let k=lo;k<=hi;k++){mo=Math.max(mo,A(on,f,k));if(f>=2){const d=Math.min(A(fr,f,k)-A(fr,f-1,k),A(fr,f,k)-A(fr,f-2,k));if(d>0){inf[f*88+k]=d;md=Math.max(md,d)}}}
  const O=new Float32Array(nF*88);for(let i=0;i<O.length;i++)O[i]=Math.max(on[i],md?inf[i]*mo/md:0);const E=fr.slice(),out=[];
  const put=(a,z,k,ini)=>{let s=0;for(let f=a;f<z;f++)s+=A(fr,f,k);out.push({t:a*BPF/22050,d:(z-a)*BPF/22050,m:k+21,a:s/(z-a),o:ini})};
  for(let f=nF-2;f>0;f--)for(let k=hi;k>=lo;k--){const v=A(O,f,k);if(v<TO||v<=A(O,f-1,k)||v<=A(O,f+1,k))continue;let i=f+1,c=0;while(i<nF-1&&c<TOL){if(A(E,i,k)<TF)c++;else c=0;i++}i-=c;if(i-f<=ML)continue;for(let q=f;q<i;q++){E[q*88+k]=0;if(k<87)E[q*88+k+1]=0;if(k>0)E[q*88+k-1]=0}put(f,i,k,v)}
  return out.sort((a,b)=>a.t-b.t||a.m-b.m)}
/* limpia para guitarra: quita armónicos disfrazados de nota y marca lo dudoso */
function guitarNotes(raw,beats,o={}){let ns=raw.filter(n=>n.m>=40&&n.m<=86).map(n=>({...n,q:n.a*n.o})),out=[];const Q=ns.map(n=>n.q).sort((a,b)=>b-a),ref=Q[Math.floor(Math.min(Q.length*.25,beats&&beats.length?beats.length*.6:1e9))]||.6;ns=ns.filter(n=>n.q>=(o.cut??.5)*ref);
  for(const n of ns){let ghost=false;for(const h of ns){const iv=n.m-h.m;if(h===n||h.t>n.t+.05||h.t+h.d<n.t+(iv?.02:-.06))continue;const same=Math.abs(h.t-n.t)<.05;if((iv===12||iv===19||iv===24||iv===28||iv===31)&&(same?n.q<h.q*(iv===12?.5:.55):n.o<.86&&n.q<h.q*.8)){ghost=true;break}if(iv===0&&!same){const sim=ns.filter(x=>x!==n&&Math.abs(x.t-n.t)<.05),mx=Math.max(0,...sim.filter(x=>x.m!==n.m).map(x=>x.q));if(sim.length<3&&(n.o<.84&&n.q<h.q||n.q<.8*mx&&n.t-h.t-h.d<.06)){h.ext=Math.max(h.ext||0,n.t+n.d-h.t);ghost=true;break}}if((iv===-12||iv===-24)&&same&&n.q<h.q*.7){ghost=true;break}}if(!ghost)out.push(n)}for(const n of out)if(n.ext)n.d=Math.max(n.d,n.ext);
  // golpes: junta lo que empieza casi igual y acomódalo al dieciseisavo solo si está cerca
  const G=[];for(const n of out){const g=G[G.length-1];if(g&&n.t-g[0].t<.045)g.push(n);else G.push([n])}
  const res=[];for(const g of G){g.sort((a,b)=>b.a*b.o-a.a*a.o);const k=g.slice(0,6),w=k.reduce((s,n)=>s+n.o,0),t0=k.reduce((s,n)=>s+n.t*n.o,0)/w,t=beats&&beats.length>2?snapGrid(t0,beats,.035):t0;for(const n of k)res.push({t,d:Math.max(.08,n.d),m:n.m,v:Math.min(1,.35+n.a*.6),c:Math.round(100*Math.min(1,n.q/ref))})}
  // la misma nota no puede seguir sonando cuando se vuelve a tocar
  const last={};for(const n of res.sort((a,b)=>a.t-b.t||a.m-b.m)){const p=last[n.m];if(p&&p.t+p.d>n.t)p.d=Math.max(.06,n.t-p.t-.01);last[n.m]=n}return res}

/* ---------- una partitura de Púa en el formato que usa el cuadre ---------- */
function scoreOf(song){const beats=[],b8=[],one=[];song.bars.forEach((b,i)=>{const e=song.bars[i+1]?song.bars[i+1].t:song.len,n8=Math.max(1,Math.round(b.n*8/b.d));for(let k=0;k<n8;k++){b8.push(b.t+(e-b.t)*k/n8);one.push(!k)}if(b.d===8&&b.n%2&&b.n%3)for(let k=0;k<b.n-1;k+=2)beats.push(b.t+(e-b.t)*k/b.n);else if(b.d===8&&b.n%2===0&&b.n%3)for(let k=0;k<b.n;k+=2)beats.push(b.t+(e-b.t)*k/b.n);else for(let k=0;k<b.n;k++)beats.push(b.t+(e-b.t)*k/b.n)});return {parts:song.tracks.map(t=>({name:t.name,drum:t.drum,notes:t.notes.filter(n=>!n.x).map(n=>({s:n.t,e:n.t+n.d,m:n.m}))})),beats,b8,one,odd:song.bars.some(b=>b.d===8&&b.n%2),chords:null}}

/* acordes a partir de notas reconocidas: maps = [{fr,nF,g}] ; bajo = [{t,d,m}] */
function chordsFromMaps(maps,bajo,beats){const nb=beats.length-1;if(nb<1)return [];const S=[],tot=new Float32Array(12);
  for(let i=0;i<nb;i++){const c=new Float32Array(12),b=new Float32Array(12);let e=0;for(const M of maps){const a=Math.max(0,Math.round(beats[i]*22050/BPF)),z=Math.min(M.nF,Math.max(a+1,Math.round(beats[i+1]*22050/BPF)));for(let f=a;f<z;f++){let low=0;for(let k=15;k<=64;k++){const v=M.fr[f*88+k];if(v<.25)continue;const w=v*v*(M.g||1)/(z-a);c[(k+21)%12]+=w;e+=w;if(!low&&k<36){b[(k+21)%12]+=w*.8;low=1}}}}
    for(const n of bajo||[]){const ov=Math.min(beats[i+1],n.t+n.d)-Math.max(beats[i],n.t);if(ov>0){b[n.m%12]+=2*ov/(beats[i+1]-beats[i])*(n.t<=beats[i]+.12?1.4:1)}}
    for(let k=0;k<12;k++){c[k]=Math.sqrt(c[k]);tot[k]+=c[k]}S.push({c,b,e})}
  // tono general, para decidir mayor o menor cuando la tercera no se oye
  const MJ=[0,2,4,5,7,9,11];let key=0,kb=-1;for(let r=0;r<12;r++){let v=0;for(const d of MJ)v+=tot[(r+d)%12];v+=.3*(tot[r]+tot[(r+9)%12]);if(v>kb){kb=v;key=r}}const DIA=new Set([0,5,7].map(d=>((key+d)%12)+'').concat([2,4,9].map(d=>((key+d)%12)+'m')));
  const T=[];for(let r=0;r<12;r++)for(const [q,iv] of [['',[0,4,7]],['m',[0,3,7]]])T.push({r,q,iv});const K=T.length+1,med=pctl(S.map(x=>x.e),.5)||1e-6;
  // junta con los pulsos vecinos: un arpegio completa el acorde en dos pulsos
  const C=S.map((x,i)=>{const o=new Float32Array(12);for(let k=0;k<12;k++)o[k]=x.c[k]+.35*((S[i-1]?S[i-1].c[k]:0)+(S[i+1]?S[i+1].c[k]:0));let n=Math.hypot(...o)||1;for(let k=0;k<12;k++)o[k]/=n;return o});
  const em=S.map((x,i)=>{const e=new Float32Array(K);if(x.e<med*.03){e.fill(-3);e[K-1]=0;return e}const bm=Math.max(...x.b)||1;T.forEach((t,j)=>{let d=0;t.iv.forEach((q,h)=>d+=C[i][(t.r+q)%12]*(h===1?.75:1));const o=C[i][(t.r+(t.q?4:3))%12];e[j]=9*(d/1.62-.35*o+.42*x.b[t.r]/bm+.12*x.b[(t.r+7)%12]/bm+(DIA.has(t.r+t.q)?.06:0))});e[K-1]=9*.35;return e});
  const stay=Math.log(.8),sw=Math.log(.2/(K-1));let V=em[0].slice();const BP=[];for(let i=1;i<nb;i++){let b=0;for(let j=1;j<K;j++)if(V[j]>V[b])b=j;const nv=new Float32Array(K),bp=new Int16Array(K);for(let j=0;j<K;j++){const a=V[j]+stay,c=V[b]+sw;if(a>=c||b===j){nv[j]=a+em[i][j];bp[j]=j}else{nv[j]=c+em[i][j];bp[j]=b}}V=nv;BP.push(bp)}
  let j=0;for(let k=1;k<K;k++)if(V[k]>V[j])j=k;const lab=new Int16Array(nb);lab[nb-1]=j;for(let i=nb-1;i>0;i--){j=BP[i-1][j];lab[i-1]=j}
  const segs=[];for(let i=0;i<nb;i++){const L=lab[i];if(L===K-1)continue;const p=segs[segs.length-1];if(p&&p.j===L&&Math.abs(p.t1-beats[i])<1e-6)p.t1=beats[i+1];else segs.push({j:L,t0:beats[i],t1:beats[i+1]})}
  return segs.map(x=>[+x.t0.toFixed(3),+x.t1.toFixed(3),NAMES[T[x.j].r]+T[x.j].q,T[x.j].r,T[x.j].q])}
/* todo junto. src a 22050 Hz mono: {full, drums, bass, guitar, rest} o solo {full}; run = Basic Pitch */
async function analyse(src,run,step){const st=step||(()=>{}),sep=!!src.guitar;st('beat');await sleep0();
  const ry=sep?(()=>{const o=src.drums.slice();for(let i=0;i<o.length;i++)o[i]+=src.bass[i];return o})():src.full;let B=beatsOf(half(ry),11025);{let ar=src.full;if(sep){ar=src.full.slice();for(let i=0;i<ar.length;i++)ar[i]-=src.drums[i]+src.vocals[i]||0}if(offbeat(B,ar,22050).flip)B=halfShift(B)}
  let bajo=[];if(sep){const lo=half(half(half(src.bass))),tr=await yinTrack(lo,22050/8,35,330,192,55);bajo=snapNotes(trackNotes(tr,{gate:.35,minDur:.08}),B.beats,0).filter(n=>n.m>=26&&n.m<=62)}
  st('notes',B.bpm);const G=await pitchMaps(sep?src.guitar:src.full,run,p=>st('notes%',sep?p*.55:p)),maps=[{...G,g:1}];if(sep){const R=await pitchMaps(src.rest,run,p=>st('notes%',.55+p*.45));maps.push({...R,g:.8})}
  st('chords');await sleep0();const chords=chordsFromMaps(maps,bajo,B.beats),bars=barsOf(B.beats,chords,B.lowAt,B.e8),down=bars.map(b=>b.t);
  let gp=0;for(const v of sep?src.guitar:src.full)gp=Math.max(gp,Math.abs(v));const guitar=gp<.01?[]:guitarNotes(mapsToNotes(G),B.beats,{cut:sep?.5:.6});
  return {beats:B.beats,e8:B.e8,bpm:B.bpm,down,chords,v:3,bajo:bajo.map(n=>[n.m,n.t,n.d]),guitar}}

root.PuaLab={offbeat,halfShift,barsOf,half,dbl,mono,beatsOf,chordsOf,downbeatPhase,pitchMaps,mapsToNotes,guitarNotes,chordsFromMaps,alignScore,scoreOf,analyse,snapGrid,yinTrack,trackNotes};
})(typeof globalThis!=='undefined'?globalThis:self);
