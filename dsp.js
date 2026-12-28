/* Keyform DSP — pure functions, no DOM.
   Key/note engine is carried over from DT2 Tune (Listen); additions are marked NEW. */
(function(root){
'use strict';
var SH=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
var FL=['','Db','','Eb','','','Gb','','Ab','','Bb',''];
// Krumhansl–Kessler key profiles
var MAJ=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88];
var MIN=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
var GATE=0.0004;
var SCALES={major:[0,2,4,5,7,9,11],minor:[0,2,3,5,7,8,10],dorian:[0,2,3,5,7,9,10],phrygian:[0,1,3,5,7,8,10],lydian:[0,2,4,6,7,9,11],mixolydian:[0,2,4,5,7,9,10]};
function mod(n){return((n%12)+12)%12;}
function f64(n){return new Float64Array(n||12);}

// YIN pitch detector on the most recent samples
var yd=new Float32Array(2050);
function yin(buf,sr){
  var W=2048,tauMin=Math.max(2,Math.floor(sr/1600)),tauMax=Math.min(2048,Math.floor(sr/28));
  var off=buf.length-W-tauMax,d=yd,run=0,tau,best=-1;
  d[0]=1;
  for(tau=1;tau<=tauMax;tau++){
    var s=0;for(var j=0;j<W;j++){var x=buf[off+j]-buf[off+j+tau];s+=x*x;}
    run+=s;d[tau]=run>0?s*tau/run:1;
  }
  for(tau=tauMin;tau<tauMax;tau++){
    if(d[tau]<0.2){while(tau+1<tauMax&&d[tau+1]<d[tau])tau++;best=tau;break;}
  }
  if(best<0){var mn=1e9;for(tau=tauMin;tau<tauMax;tau++)if(d[tau]<mn){mn=d[tau];best=tau;}if(mn>0.4)return 0;}
  var x0=d[best-1],x1=d[best],x2=d[best+1],den=x0+x2-2*x1,sh=den>0?(x0-x2)/(2*den):0;
  if(Math.abs(sh)>1)sh=0;
  return sr/(best+sh);
}

function Engine(){this.reset();}
Engine.prototype.reset=function(){
  this.live=f64();this.fw=f64();this.fdev=f64();this.flow=f64();
  this.chroma=f64();this.recent=f64();this.frames=0;this.keys=null;
  this.pit=[];this.note=null;this.cur=0;
  this.ac=f64();this.nc=f64();this.ndev=f64();this.nw=f64();this.nlow=f64();this.nf=0;
  this.tx=0;this.ty=0;this.tw=0;this.off=0;this.cents=null; // NEW: track tuning
  this.chg=0;this.segs=[];this.segT=0;                       // NEW: key changes
};

// One spectrum frame → per-note weights (live, 0..1), tuning deviation, lowest octave per note.
Engine.prototype.spec=function(fb,sr,fft,bassBoost,track){
  var bin=sr/fft,k0=Math.max(2,Math.floor(55/bin)),k1=Math.min(fb.length-2,Math.ceil(5000/bin));
  var mx=-300,k,i,off=track?this.off:0;
  for(k=k0;k<=k1;k++)if(fb[k]>mx)mx=fb[k];
  if(mx<-125)return false;
  var floor=Math.max(mx-42,-130),c=this.live,any=0,PF=[],PW=[],PD=[],PN=[],PA=[];
  for(i=0;i<12;i++){c[i]=0;this.fw[i]=0;this.fdev[i]=0;this.flow[i]=0;}
  var tx=0,ty=0,tw=0;
  for(k=k0;k<=k1;k++){
    var v=fb[k];
    if(v<floor||v<fb[k-1]||v<fb[k+1])continue;
    var a=fb[k-1],b=fb[k+1],den=a-2*v+b,p=den<0?0.5*(a-b)/den:0,f=(k+p)*bin;
    var m0=69+12*Math.log(f/440)/Math.LN2,amp=Math.pow(10,(v-mx)/40);
    // NEW: circular mean of all deviations finds the pitch offset of the whole track (vinyl, 432 Hz)
    if(track&&f>110){var an=2*Math.PI*(m0-Math.round(m0)),w0=amp*amp;tx+=w0*Math.cos(an);ty+=w0*Math.sin(an);tw+=w0;}
    var m=m0-off,n=Math.round(m),dev=m-n,ad=Math.abs(dev);
    if(ad>0.35)continue;
    PF.push(f);PA.push(amp);PD.push(dev);PN.push(n);PW.push(1-ad*2);
  }
  if(track&&tw>0){this.tx=this.tx*0.995+tx/tw;this.ty=this.ty*0.995+ty/tw;this.tw=this.tw*0.995+1;}
  // overtone suppression: 3rd/5th/6th/7th partials belong to the lower note
  for(var q=0;q<PF.length;q++){
    for(var r=0;r<q;r++){
      if(PA[r]<PA[q]*0.7)continue;
      var ratio=PF[q]/PF[r],h=Math.round(ratio);
      if((h===3||h===5||h===6||h===7)&&Math.abs(ratio/h-1)<0.012){PW[q]*=0.25;break;}
    }
  }
  for(q=0;q<PF.length;q++){
    var w=PA[q]*PW[q];
    if(bassBoost)w/=Math.sqrt(1+PF[q]/250);
    var pc=mod(PN[q]);
    c[pc]+=w;this.fw[pc]+=w;this.fdev[pc]+=w*PD[q];
    if(w>0.2&&(!this.flow[pc]||PN[q]<this.flow[pc]))this.flow[pc]=PN[q];
    any++;
  }
  if(!any)return false;
  var cm=0;for(i=0;i<12;i++)if(c[i]>cm)cm=c[i];
  if(!cm)return false;
  for(i=0;i<12;i++)c[i]/=cm;
  return true;
};

function estimate(x){
  var mean=0,i,out=[];for(i=0;i<12;i++)mean+=x[i];mean/=12;
  [MAJ,MIN].forEach(function(P,mi){
    var pm=0;for(var i=0;i<12;i++)pm+=P[i];pm/=12;
    for(var t=0;t<12;t++){
      var sxy=0,sxx=0,syy=0;
      for(i=0;i<12;i++){var a=x[(t+i)%12]-mean,b=P[i]-pm;sxy+=a*b;sxx+=a*a;syy+=b*b;}
      out.push({pc:t,minor:mi===1,r:sxx>0?sxy/Math.sqrt(sxx*syy):0});
    }
  });
  out.sort(function(a,b){return b.r-a.r;});
  var z=0;out.forEach(function(o){o.e=Math.exp(18*o.r);z+=o.e;});
  out.forEach(function(o){o.p=o.e/z;});
  return out;
}

// NEW: mode of a detected key — looks only at the notes that tell the modes apart
function modeOf(o,x){
  var mx=0,i;for(i=0;i<12;i++)mx=Math.max(mx,x[i]);
  var base=o.minor?'minor':'major';if(!mx)return base;
  function g(d){return x[(o.pc+d)%12]/mx;}
  function wins(a,b){return g(a)>0.16&&g(a)>g(b)*1.6;}
  if(o.minor){if(wins(1,2)&&!wins(9,8))return'phrygian';if(wins(9,8)&&!wins(1,2))return'dorian';}
  else{if(wins(6,5)&&!wins(10,11))return'lydian';if(wins(10,11)&&!wins(6,5))return'mixolydian';}
  return base;
}

Engine.prototype.trackFrame=function(fb,sr,fft,rms,sec){
  if(rms<GATE)return;
  if(!this.spec(fb,sr,fft,false,true))return;
  var i,L=this;
  // NEW: once the offset is certain and large enough to hurt, re-tune the note grid to the track
  if(L.tw>12){
    var conc=Math.sqrt(L.tx*L.tx+L.ty*L.ty)/L.tw;
    L.cents=conc>0.35?100*Math.atan2(L.ty,L.tx)/(2*Math.PI):null;
    if(L.cents!==null){
      var want=Math.abs(L.cents)>12?L.cents/100:0,d=want-L.off;
      if(Math.abs(d)>0.08&&Math.abs(Math.abs(d)-1)>0.12){
        if(Math.abs(d)>0.12){L.chroma.fill(0);L.recent.fill(0);L.frames=0;L.keys=null;}
        L.off=want;return;
      }
    }
  }
  for(i=0;i<12;i++){L.chroma[i]+=L.live[i];L.recent[i]=L.recent[i]*0.985+L.live[i];}
  L.frames++;
  L.keys=estimate(L.chroma);
  // NEW: the last seconds clearly disagree with the whole → the track (or its key) changed
  if(L.frames>70){
    var R=estimate(L.recent),t=R[0],k=L.keys[0],was=0;
    for(i=0;i<24;i++)if(R[i].pc===k.pc&&R[i].minor===k.minor)was=R[i].r;
    var rel=t.minor!==k.minor&&(t.minor?mod(t.pc+3)===k.pc:mod(k.pc+3)===t.pc);
    if((t.pc!==k.pc||t.minor!==k.minor)&&!rel&&t.r-was>0.15)L.chg++;else L.chg=Math.max(0,L.chg-2);
    if(L.chg>30){
      L.segs.push({pc:k.pc,minor:k.minor,mode:modeOf(k,L.chroma),from:L.segT,to:sec});
      L.segT=sec;L.chroma.set(L.recent);L.frames=60;L.chg=0;L.keys=estimate(L.chroma);
    }
  }
};

Engine.prototype.noteFrame=function(tb,fb,sr,fft,rms,now){
  var L=this,i;
  if(rms<GATE){L.cur=0;return;}
  // 1) pitch tracker — exact for single notes
  var f=yin(tb,sr);
  if(f>25&&f<1700)L.pit.push({t:now,m:69+12*Math.log(f/440)/Math.LN2});else f=0;
  while(L.pit.length&&now-L.pit[0].t>900)L.pit.shift();
  L.cur=f;
  // 2) spectrum — chords, pads, noisy samples. nc = short memory, ac = long memory (arps)
  if(L.spec(fb,sr,fft,true,false)){
    for(i=0;i<12;i++){
      L.nc[i]=L.nc[i]*0.88+L.live[i];L.nw[i]=L.nw[i]*0.97+L.fw[i];L.ndev[i]=L.ndev[i]*0.97+L.fdev[i];
      L.ac[i]=L.ac[i]*0.985+L.live[i];
      if(L.flow[i]&&(!L.nlow[i]||L.flow[i]<L.nlow[i]||L.nf%40===0))L.nlow[i]=L.flow[i];
    }
    L.nf++;
  }
  if(f)L.ac[mod(Math.round(69+12*Math.log(f/440)/Math.LN2))]+=0.6;
  var yn=null;
  if(L.pit.length>=4){
    var ms=L.pit.map(function(o){return o.m;}).sort(function(a,b){return a-b;});
    var med=ms[ms.length>>1],sum=0,c=0;
    for(i=0;i<L.pit.length;i++)if(Math.abs(L.pit[i].m-med)<0.5){sum+=L.pit[i].m;c++;}
    if(c>=4&&c>=L.pit.length*0.65)yn={mm:sum/c};
  }
  // 3) arpeggio / chord / riff: match the long memory against chord shapes → root
  if(!yn&&L.nf>=8){
    var mxa=0;for(i=0;i<12;i++)mxa=Math.max(mxa,L.ac[i]);
    if(mxa>0){
      var A=[],tot2=0;for(i=0;i<12;i++){A.push(L.ac[i]/mxa);tot2+=A[i];}
      var SHAPES=[{n:'',t:[0,4,7]},{n:'m',t:[0,3,7]},{n:'5',t:[0,7]}],res=[];
      for(var r=0;r<12;r++){
        var bestS=-9,bestN='';
        SHAPES.forEach(function(S){
          var inS=0;S.t.forEach(function(x,j){inS+=A[(r+x)%12]*(j===0?1.2:1);});
          var out=(tot2-S.t.reduce(function(s,x){return s+A[(r+x)%12];},0))/(12-S.t.length);
          var sc=inS/S.t.length-out*1.1+(S.t.length===2?-0.08:0);
          if(sc>bestS){bestS=sc;bestN=S.n;}
        });
        res.push({pc:r,s:bestS*(0.35+0.65*A[r]),q:bestN});
      }
      res.sort(function(a,b){return b.s-a.s;});
      var sp=0;for(i=0;i<3;i++)sp+=Math.max(0.01,res[i].s);
      var mk=function(o){
        var dv=L.nw[o.pc]>0?L.ndev[o.pc]/L.nw[o.pc]:0,midi=L.nlow[o.pc]||(48+o.pc);
        return{midi:midi,pc:o.pc,cents:Math.round(dv*100),hz:440*Math.pow(2,(midi+dv-69)/12),p:Math.max(0.01,o.s)/sp,src:'chord',chord:SH[o.pc]+o.q};
      };
      var cm=mk(res[0]);cm.alts=[mk(res[1]),mk(res[2])];L.note=cm;return;
    }
  }
  var rank=[],tot=0;
  if(L.nf>=3){for(i=0;i<12;i++){rank.push(i);tot+=L.nc[i];}rank.sort(function(a,b){return L.nc[b]-L.nc[a];});}
  function specNote(pc){
    var dv=L.nw[pc]>0?L.ndev[pc]/L.nw[pc]:0,midi=L.nlow[pc]||(60+pc);
    return{midi:midi,pc:pc,cents:Math.round(dv*100),hz:440*Math.pow(2,(midi+dv-69)/12),p:tot?L.nc[pc]/tot:0,src:'spectrum'};
  }
  var main=null;
  if(yn){
    var near=Math.round(yn.mm),ypc=mod(near);
    if(L.nlow[ypc]&&Math.abs(L.nlow[ypc]-near)>=6){var sh=12*Math.round((L.nlow[ypc]-near)/12);near+=sh;yn.mm+=sh;}
    if(!rank.length||ypc===rank[0]||L.nc[ypc]>=0.6*L.nc[rank[0]])
      main={midi:near,pc:ypc,cents:Math.round((yn.mm-near)*100),hz:440*Math.pow(2,(yn.mm-69)/12),p:tot?L.nc[ypc]/tot:1,src:'pitch'};
  }
  if(!main&&rank.length)main=specNote(rank[0]);
  if(main){
    main.alts=[];
    for(i=0;i<rank.length&&main.alts.length<2;i++)if(rank[i]!==main.pc)main.alts.push(specNote(rank[i]));
    L.note=main;
  }
};

/* ---------- NEW: voice → notes (whole take, offline) ---------- */
function decimate(x,k){
  if(k<2)return x;
  var T=8*k+1,h=[],s=0,i,j,mid=(T-1)/2;
  for(i=0;i<T;i++){var t=i-mid,v=(t?Math.sin(Math.PI*t/k*0.9)/(Math.PI*t):0.9/k)*(0.5-0.5*Math.cos(2*Math.PI*(i+1)/(T+1)));h.push(v);s+=v;}
  var n=Math.floor(x.length/k),o=new Float32Array(n);
  for(i=0;i<n;i++){var a=0,c=i*k-mid;for(j=0;j<T;j++){var q=c+j;if(q>=0&&q<x.length)a+=h[j]*x[q];}o[i]=a/s;}
  return o;
}
function pitchTrack(pcm,sr0){
  var k=Math.max(1,Math.round(sr0/16000)),x=decimate(pcm,k),sr=sr0/k,hop=sr/100,W=Math.round(sr*0.032);
  var t0=Math.floor(sr/1300),t1=Math.ceil(sr/65),n=Math.max(0,Math.floor((x.length-W-t1-2)/hop)),P=new Float32Array(n),E=new Float32Array(n),d=new Float32Array(t1+2),i,j,t;
  var peak=0;
  for(i=0;i<n;i++){var o=Math.round(i*hop),e=0;for(j=0;j<W;j++)e+=x[o+j]*x[o+j];E[i]=Math.sqrt(e/W);if(E[i]>peak)peak=E[i];}
  var gate=Math.max(0.0012,peak*0.05);
  for(i=0;i<n;i++){
    if(E[i]<gate)continue;
    o=Math.round(i*hop);var run=0,best=-1;d[0]=1;
    for(t=1;t<=t1+1;t++){var s=0;for(j=0;j<W;j++){var z=x[o+j]-x[o+j+t];s+=z*z;}run+=s;d[t]=run>0?s*t/run:1;}
    for(t=t0;t<=t1;t++)if(d[t]<0.18){while(t<t1&&d[t+1]<d[t])t++;best=t;break;}
    if(best<0){var mn=0.35;for(t=t0;t<=t1;t++)if(d[t]<mn){mn=d[t];best=t;}}
    if(best<0)continue;
    var a=d[best-1],b=d[best],c=d[best+1],den=a+c-2*b,sh=den>0?(a-c)/(2*den):0;if(Math.abs(sh)>1)sh=0;
    P[i]=69+12*Math.log(sr/(best+sh)/440)/Math.LN2;
  }
  // median of 5 removes single-frame octave slips
  var M=new Float32Array(n);
  for(i=0;i<n;i++){if(!P[i])continue;var w=[];for(j=Math.max(0,i-2);j<=Math.min(n-1,i+2);j++)if(P[j])w.push(P[j]);w.sort(function(a,b){return a-b;});M[i]=w[w.length>>1];}
  return{p:M,e:E,peak:peak,dt:0.01};
}
function voiceToNotes(pcm,sr){
  var T=pitchTrack(pcm,sr),P=T.p,E=T.e,n=P.length,i,j,s,lo=200,hi=0,x=0,y=0,c=0;
  for(i=0;i<n;i++)if(P[i]){
    lo=Math.min(lo,P[i]);hi=Math.max(hi,P[i]);
    // average over ~a vibrato cycle; skip places where the pitch is on the move
    if(i<9||i+9>=n)continue;
    var g0=0,mnp=999,mxp=0;for(j=i-9;j<=i+9;j++){var pj=P[j];if(!pj){mxp=999;break;}g0+=pj;mnp=Math.min(mnp,pj);mxp=Math.max(mxp,pj);}
    if(mxp-mnp<1.5){var a=2*Math.PI*g0/19;x+=Math.cos(a);y+=Math.sin(a);c++;}
  }
  if(!hi)return{notes:[],curve:[],offset:0};
  // singers drift from A=440: shift the whole take so its own notes sit on the grid
  var off=c>20&&Math.sqrt(x*x+y*y)/c>0.25?Math.atan2(y,x)/(2*Math.PI):0;
  lo=Math.floor(lo-off)-1;var S=Math.ceil(hi-off)+1-lo+1,CH=4,INF=1e9;
  // Viterbi: states = semitones + silence (last). Ignores vibrato and glides, keeps real steps
  var cost=new Float64Array(S+1),prev=[],nx;for(s=0;s<S;s++)cost[s]=CH;
  for(i=0;i<n;i++){
    var bi=0,bv=INF;for(s=0;s<=S;s++)if(cost[s]<bv){bv=cost[s];bi=s;}
    nx=new Float64Array(S+1);var pr=new Uint8Array(S+1);
    for(s=0;s<=S;s++){
      var o;if(s===S)o=P[i]?1.5:0;else if(!P[i])o=1;else{var q=Math.min(1.5,Math.abs(P[i]-off-lo-s));o=q*q;}
      if(cost[s]<=bv+CH){nx[s]=cost[s]+o;pr[s]=s;}else{nx[s]=bv+CH+o;pr[s]=bi;}
    }
    prev.push(pr);cost=nx;
  }
  var path=new Int16Array(n),st=0;for(s=0;s<=S;s++)if(cost[s]<cost[st])st=s;
  for(i=n-1;i>=0;i--){path[i]=st;st=prev[i][st];}
  var env=new Float32Array(n);for(i=0;i<n;i++){var k=0,w=0;for(j=Math.max(0,i-1);j<=Math.min(n-1,i+1);j++){w+=E[j];k++;}env[i]=w/k;}
  var out=[];
  for(i=0;i<n;){
    j=i;while(j<n&&path[j]===path[i])j++;
    if(path[i]!==S){
      // repeated notes: split where the loudness dips and comes back
      var a0=i;
      for(var m=i+7;m<j-7;m++){
        if(env[m]>env[m-1]||env[m]>env[m+1])continue;
        var l=0,r=0;for(var u=1;u<=16;u++){if(m-u>=a0)l=Math.max(l,env[m-u]);if(m+u<j)r=Math.max(r,env[m+u]);}
        if(env[m]<0.5*Math.min(l,r)&&m-a0>=7){out.push([a0,m,path[i]+lo]);a0=m;m+=6;}
      }
      out.push([a0,j,path[i]+lo]);
    }
    i=j;
  }
  var notes=[];
  out.forEach(function(o){
    if(o[1]-o[0]<7)return;
    var mx=0,v=0;for(var i=o[0];i<o[1];i++){mx=Math.max(mx,E[i]);if(P[i])v++;}
    if(v<5)return;
    var e=o[1];while(e>o[0]+7&&!P[e-1])e--;
    var db=20*Math.log(mx/T.peak)/Math.LN10;
    notes.push({s:o[0]*T.dt,e:e*T.dt,m:o[2],v:Math.round(Math.max(30,Math.min(118,112+db*3)))});
  });
  // short passing notes made by a glide join the note they lead to
  for(i=0;i<notes.length;i++){
    var N=notes[i],A=notes[i-1],B=notes[i+1],len=N.e-N.s;
    var ta=A&&N.s-A.e<0.025,tb=B&&B.s-N.e<0.025;
    if(len<0.13&&ta&&tb&&(N.m-A.m)*(B.m-N.m)>0){B.s=N.s;notes.splice(i--,1);}
    else if(len<0.1&&ta&&A.m===N.m){A.e=N.e;notes.splice(i--,1);}
    else if(len<0.1&&tb&&Math.abs(B.m-N.m)<=1&&!ta){B.s=N.s;notes.splice(i--,1);}
  }
  notes.forEach(function(o){o.s+=0.016;o.e+=0.016;});
  var curve=[];for(i=0;i<n;i+=2)curve.push([i*T.dt+0.016,P[i]?P[i]-off:0]);
  return{notes:notes,curve:curve,offset:off};
}
function snapPitch(m,root,scale){
  var set=SCALES[scale];
  for(var d=0;d<3;d++){if(set.indexOf(mod(m-d-root))>=0)return m-d;if(set.indexOf(mod(m+d-root))>=0)return m+d;}
  return m;
}

/* ---------- NEW: Standard MIDI File, type 0 ---------- */
function midiFile(notes,bpm,name){
  var PPQ=480,ev=[],b=[],i;
  notes.forEach(function(n){
    var a=Math.max(0,Math.round(n.s*bpm/60*PPQ)),z=Math.max(a+10,Math.round(n.e*bpm/60*PPQ));
    ev.push([a,1,0x90,n.m,n.v]);ev.push([z,0,0x80,n.m,0]);
  });
  ev.sort(function(a,b){return a[0]-b[0]||a[1]-b[1];});
  function vl(v){var o=[v&127];while(v>>=7)o.unshift(v&127|128);return o;}
  var us=Math.round(6e7/bpm),nm=[];for(i=0;i<name.length;i++)nm.push(name.charCodeAt(i)&127);
  b=b.concat([0,0xFF,3],vl(nm.length),nm,[0,0xFF,0x51,3,us>>16&255,us>>8&255,us&255,0,0xFF,0x58,4,4,2,24,8]);
  var t=0;ev.forEach(function(e){b=b.concat(vl(e[0]-t),[e[2],e[3],e[4]]);t=e[0];});
  b=b.concat([0,0xFF,0x2F,0]);
  var L=b.length;
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,PPQ>>8,PPQ&255,77,84,114,107,L>>>24,L>>16&255,L>>8&255,L&255].concat(b));
}
/* melody ⇄ URL-safe string: version, bpm×10, then per note start(10ms) len(10ms) pitch vel */
function pack(notes,bpm){
  var b=[1],B=Math.round(bpm*10);b.push(B>>8,B&255);
  notes.forEach(function(n){var s=Math.round(n.s*100),l=Math.max(1,Math.round((n.e-n.s)*100));b.push(s>>8&255,s&255,l>>8&255,l&255,n.m,n.v);});
  return btoa(String.fromCharCode.apply(null,b)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function unpack(str){
  try{
    var r=atob(str.replace(/-/g,'+').replace(/_/g,'/')),b=[],i,o=[];for(i=0;i<r.length;i++)b.push(r.charCodeAt(i));
    if(b[0]!==1||(b.length-3)%6)return null;
    var bpm=(b[1]*256+b[2])/10;if(!(bpm>=20&&bpm<=400))return null;
    for(i=3;i<b.length;i+=6){var s=(b[i]*256+b[i+1])/100;o.push({s:s,e:s+(b[i+2]*256+b[i+3])/100,m:Math.min(127,b[i+4]),v:Math.max(1,Math.min(127,b[i+5]))});}
    return o.length?{bpm:bpm,notes:o}:null;
  }catch(e){return null;}
}
function camelot(pc,minor){return((mod((minor?pc+3:pc)*7)+7)%12+1)+(minor?'A':'B');}
root.DSP={SH:SH,FL:FL,SCALES:SCALES,mod:mod,yin:yin,Engine:Engine,estimate:estimate,modeOf:modeOf,voiceToNotes:voiceToNotes,snapPitch:snapPitch,midiFile:midiFile,pack:pack,unpack:unpack,camelot:camelot};
})(typeof window!=='undefined'?window:globalThis);
