/* Keyform arranger — chords, bass and arp from a sung melody. Pure functions, same input → same output */
(function(root){
'use strict';
var D=root.DSP,mod=D.mod,SH=D.SH;
function rng(s){s=(s*7919+13)%2147483647||1;return function(){return(s=s*16807%2147483647)/2147483647;};}
function barsOf(notes,bpm){var e=0;notes.forEach(function(n){e=Math.max(e,n.e);});return Math.max(1,Math.ceil((e-30/bpm*.5)/(240/bpm)));}
/* tempo of a melody sung without a click: the one whose 1/8 and 1/16 grid the note starts sit on, close to the wanted tempo */
function tempo(notes,bpm){
  var o=notes.map(function(n){return n.s;}).sort(function(a,b){return a-b;}),best=null;if(o.length<3)return bpm;
  for(var r=.72;r<1.4;r*=1.004)for(var k=-2;k<=2;k++){
    var g=30/(bpm*r),c=0;o.forEach(function(t){var x=(t-o[0]+k*.015)/g,a=Math.abs(x-Math.round(x)),b=Math.abs(2*x-Math.round(2*x))/2;c+=Math.min(a,.18+b);});
    c=c/o.length+.05*Math.abs(Math.log(r)/Math.LN2);if(!best||c<best.c-1e-9)best={c:c,b:bpm*r};
  }
  return best.b;
}
var STAB=[[3,6,11],[2,7,10],[3,8,14],[6,14],[0,3,6,10]];
function harmony(notes,o,kind,seed){
  var set=D.SCALES[o.scale],bar=240/o.bpm,bars=barsOf(notes,o.bpm),R=rng(seed+1),i,d,s;
  function P(x){return set[x%7]+12*Math.floor(x/7);}
  var seg=kind===4?bars:kind===2?(bars>=4?2:1):bars===1?.5:1,N=Math.ceil(bars/seg-1e-9),C=[];
  for(d=0;d<7;d++){
    var t=P(d+2)-P(d),f=P(d+4)-P(d),v=P(d+6)-P(d),n9=P(d+8)-P(d)===14,st=[0,t,f],nm=t===3?'m':'';
    if(f===6)nm='dim';
    else if(kind===2||kind===4){st.push(v);nm=t===3?(v===10?'m7':'mM7'):(v===11?'maj7':'7');if(n9){st.push(14);nm=nm.replace('7','9');}
      if(kind===4&&seed%3===1)st=[0,f,n9?14:v,12+t];if(kind===4&&seed%3===2&&P(d+3)-P(d)===5){st=[0,5,v,12+t];nm=(t===3?'m':'')+'11';}}
    else if(kind===3&&n9){if((d+seed)%2){st=[0,2,f,12];nm='sus2';}else{st.push(14);nm+='add9';}}
    C.push({r:mod(o.root+set[d]),st:st,nm:nm,dim:f===6,w:d===0?.35:d===3?.2:.1,x:seed?R():0});
  }
  function fit(c,a,z){var g=0,tt=0,pcs=c.st.map(function(x){return mod(c.r+x);});
    notes.forEach(function(n){var l=Math.min(z,n.e)-Math.max(a,n.s);if(l<=0)return;if(n.s<=a+.05)l*=1.5;tt+=l;g+=l*(pcs.indexOf(mod(n.m))>=0?1:-.5);});return tt?g/tt:0;}
  var cost=null,back=[];
  for(i=0;i<N;i++){
    var a=i*seg*bar,z=Math.min(bars,(i+1)*seg)*bar,nx=[],bk=[];
    for(d=0;d<7;d++){
      var e=1.2*fit(C[d],a,z)+C[d].w+C[d].x-(C[d].dim?3:0);
      if(i===0)e+=d===0?(kind===3?-.5:.3):0;if(i===N-1&&d===0&&N>1)e+=.15;
      if(kind===4)e=d===0?9:-9;
      if(!cost){nx[d]=e;bk[d]=-1;continue;}
      var bv=-1e9,bi=0;for(s=0;s<7;s++){var q=cost[s]-(s===d?(kind===2?.5:.45):0);if(q>bv){bv=q;bi=s;}}
      nx[d]=bv+e;bk[d]=bi;
    }
    cost=nx;back.push(bk);
  }
  var path=[],b=0;for(d=1;d<7;d++)if(cost[d]>cost[b])b=d;
  for(i=N-1;i>=0;i--){path.unshift(b);b=back[i][b];}
  var prev=57,out=[];
  path.forEach(function(d,i){
    var c=C[d],v=null,bd=1e9;
    if(c.st.length>3){var base=c.r+36;while(base<45)base+=12;v=c.st.map(function(x){return base+x;});}   // stacked 7ths and 9ths move in parallel, the dub way
    else for(var inv=0;inv<3;inv++)for(var oc=36;oc<=60;oc+=12){ // triads: the inversion closest to the previous chord
      var w=c.st.map(function(x,j){return c.r+oc+x+(j<inv?12:0);}).sort(function(a,b){return a-b;}),m=(w[0]+w[1]+w[2])/3,e=Math.abs(m-prev)+Math.abs(m-57)*.3;if(e<bd){bd=e;v=w;}}
    if(v.length===3)prev=(v[0]+v[1]+v[2])/3;
    out.push({s:i*seg*bar,e:Math.min(bars,(i+1)*seg)*bar,r:c.r,f:mod(c.r+(c.dim?6:7)),name:SH[c.r]+c.nm,pcs:c.st.map(function(x){return mod(c.r+x);}),m:v});
  });
  return out;
}
function build(o){ // o: notes,bpm,root,scale,ch,stab,bass,arp,sc,sb,sa
  var notes=o.notes,T={chords:[],bass:[],arp:[]},st=15/o.bpm,bars=barsOf(notes,o.bpm),len=bars*16*st,i,k;
  if(!notes.length||!(o.ch||o.bass||o.arp))return{len:len,bars:bars,ch:[],t:T,any:false};
  var H=harmony(notes,o,o.ch||2,o.ch?o.sc:0);
  function at(t){for(var i=H.length-1;i>0;i--)if(t>=H[i].s-1e-6)return H[i];return H[0];}
  function add(tr,a,l,m,v){T[tr].push({s:a*st,e:Math.min(len,(a+l)*st),m:m,v:v});}
  if(o.ch)H.forEach(function(h){
    if(!o.stab)h.m.forEach(function(m){T.chords.push({s:h.s,e:h.e-st*.25,m:m,v:78});});});
  if(o.ch&&o.stab)for(i=0;i<bars;i++)STAB[o.sc%STAB.length].forEach(function(p,j){at((i*16+p)*st).m.forEach(function(m){add('chords',i*16+p,1.2,m,j?74:92);});});
  function low(pc){return 33+mod(pc-33);}
  var rb=rng(o.sb+3),ra=rng(o.sa+5);
  if(o.bass===1){var SP=[[[2,12]],[[2,6],[10,4]],[[2,4],[7,8]],[[3,11]]][o.sb%4];for(i=0;i<bars;i++)SP.forEach(function(p){add('bass',i*16+p[0],p[1],low(at((i*16+p[0])*st).r),104);});}
  if(o.bass===2)for(i=0;i<bars;i++)for(k=0;k<4;k++){var h=at((i*16+k*4+2)*st),up=o.sb&&(k*3+i+o.sb)%4===3;add('bass',i*16+k*4+2,1.6,low(up?h.f:h.r),k%2?94:106);}
  if(o.bass===3){ // rhythm of the voice, roots of the chords
    var on=[];notes.forEach(function(n){var q=Math.round(n.s/st);if(q<bars*16&&on.indexOf(q)<0&&(!o.sb||on.length===0||rb()>.22))on.push(q);});on.sort(function(a,b){return a-b;});
    on.forEach(function(q,j){var h=at(q*st),nx=j<on.length-1?on[j+1]:bars*16,src=null;notes.forEach(function(n){if(Math.round(n.s/st)===q)src=n;});add('bass',q,Math.min(4,nx-q)*.85,low(src&&mod(src.m)===h.f?h.f:h.r),q%4?96:108);});}
  if(o.arp){
    var dur={},ms=[];notes.forEach(function(n){dur[n.m]=(dur[n.m]||0)+n.e-n.s;ms.push(n.m);});ms.sort(function(a,b){return a-b;});
    var med=ms[ms.length>>1],used=Object.keys(dur).map(Number).sort(function(a,b){return dur[b]-dur[a];});
    var pools=[],shift=0;while(med+shift<62)shift+=12;while(med+shift>76)shift-=12;
    for(i=0;i<bars*4;i++){var c=at(i*4*st),p=used.filter(function(m){return c.pcs.indexOf(mod(m))>=0;}).slice(0,4); // sung notes first, chord tones fill the gaps
      for(k=0;k<13&&p.length<4;k++)[med+k,med-k].forEach(function(m){if(p.length<4&&c.pcs.indexOf(mod(m))>=0&&p.indexOf(m)<0)p.push(m);});
      pools.push(p.map(function(m){return m+shift;}).sort(function(a,b){return a-b;}));}
    var S=bars*16,rot=o.sa%4,EU=[[0,3,6,10,12],[0,3,6,8,11,14],[2,5,7,10,13],[0,2,5,8,10,13,15]][o.sa%4],pk=EU.map(function(){return ra()*4|0;});
    if(o.arp===1)for(i=0;i<S;i++){var u=pools[i>>2],z=o.sa%2?[0,1,2,3,2,1]:[0,1,2,3];add('arp',i,.8,u[z[(i+rot)%z.length]%u.length],i%4===0?100:i%2?66:80);}
    if(o.arp===2)for(i=0,k=0;i<S;i+=3,k++){u=pools[i>>2];add('arp',i,1.6,u[(k*(o.sa%3===1?3:1)+rot)%u.length],k%4?80:102);}
    if(o.arp===3)for(i=0;i<bars;i++)EU.forEach(function(p,j){u=pools[(i*16+p)>>2];add('arp',i*16+p,1.1,u[pk[j]%u.length]+(o.sa&&j===EU.length-1&&i%2?12:0),j%3?74:100);});
  }
  return{len:len,bars:bars,ch:o.ch?H:[],t:T,any:true};
}
/* Standard MIDI File, type 1: every part is its own named track */
function midi(parts,bpm){
  function ch(id,b){var L=b.length;return[id.charCodeAt(0),id.charCodeAt(1),id.charCodeAt(2),id.charCodeAt(3),L>>>24,L>>16&255,L>>8&255,L&255].concat(b);}
  function vl(v){var o=[v&127];while(v>>=7)o.unshift(v&127|128);return o;}
  var us=Math.round(6e7/bpm),out=ch('MThd',[0,1,0,parts.length+1,1,224]).concat(ch('MTrk',[0,255,0x51,3,us>>16&255,us>>8&255,us&255,0,255,0x58,4,4,2,24,8,0,255,0x2F,0]));
  parts.forEach(function(p,c){
    var ev=[],t=0,b=[0,255,3,p.name.length].concat(p.name.split('').map(function(x){return x.charCodeAt(0)&127;}));
    p.notes.forEach(function(n){var a=Math.max(0,Math.round(n.s*bpm*8)),z=Math.max(a+10,Math.round(n.e*bpm*8));ev.push([a,1,0x90|c,n.m,n.v]);ev.push([z,0,0x80|c,n.m,0]);});
    ev.sort(function(a,b){return a[0]-b[0]||a[1]-b[1];});
    ev.forEach(function(e){b=b.concat(vl(e[0]-t),[e[2],e[3],e[4]]);t=e[0];});out=out.concat(ch('MTrk',b.concat([0,255,0x2F,0])));
  });
  return new Uint8Array(out);
}
root.ARR={build:build,tempo:tempo,midi:midi,bars:barsOf};
})(typeof window!=='undefined'?window:globalThis);
