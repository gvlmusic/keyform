(function(){
'use strict';
var $=function(i){return document.getElementById(i);},D=DSP,SH=D.SH,mod=D.mod;
var st={mode:'track',bpm:120,click:0,grid:0,snap:0,root:9,scale:'minor',take:null,ch:0,stab:0,bass:0,arp:0,sc:0,sb:0,sa:0,fit:1,cur:null,n:0,loop:0,clock:0,chn:[1,2,3,4],out:''};
var IK=['bpm','grid','snap','root','scale','ch','stab','bass','arp','sc','sb','sa','fit'],lib=[],libOpen=null,fixKey=null;
try{lib=JSON.parse(localStorage.getItem('keyform-lib')||'[]');}catch(e){}
try{var sv=JSON.parse(localStorage.getItem('keyform')||'null');if(sv)for(var k in sv)if(k in st)st[k]=sv[k];}catch(e){}
function save(){
  var o=idea(st.cur);if(o&&take&&o.t==='hum'){IK.forEach(function(k){o[k]=st[k];});o.take=take;o.cv=packC(contour);libSave();}
  st.take=null;try{localStorage.setItem('keyform',JSON.stringify(st));}catch(e){}
}
function libSave(){try{localStorage.setItem('keyform-lib',JSON.stringify(lib));}catch(e){toast('Storage is full. Delete some ideas or make a backup');}}
function idea(id){for(var i=0;i<lib.length;i++)if(lib[i].id===id)return lib[i];return null;}
function addIdea(o,after){o.id=Date.now().toString(36)+(Math.random()*1e6|0).toString(36);o.ts=Date.now();var i=after?lib.indexOf(after):0;lib.splice(Math.max(0,i),0,o);if(lib.length===1&&navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(function(){});return o;}
// the sung pitch line, thinned to 40 ms and whole tenths of a semitone
function packC(c){if(!c.length)return null;var v=[];for(var i=0;i<c.length;i+=2)v.push(Math.round(c[i][1]*10));return{a:c[0][0],d:c.length>2?(c[2][0]-c[0][0]):.04,v:v};}
function openC(o){return o?o.v.map(function(x,i){return[o.a+i*o.d,x/10];}):[];}
function txt(id,s){var el=typeof id==='string'?$(id):id;if(el.textContent!==s)el.textContent=s;}
function sgn(n){return(n>0?'+':n<0?'−':'')+Math.abs(n);}
function nm(m){return SH[mod(m)]+(Math.floor(m/12)-1);}
function hz(m){return 440*Math.pow(2,(m-69)/12);}
var MN={major:'major',minor:'minor',dorian:'Dorian',phrygian:'Phrygian',lydian:'Lydian',mixolydian:'Mixolydian'};
var tt;function toast(s,act,fn){txt('toast',s);if(act){var b=document.createElement('button');b.textContent=act;b.onclick=function(){$('toast').hidden=true;fn();};$('toast').appendChild(b);}$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(function(){$('toast').hidden=true;},act?7000:3200);}

/* ---------- audio in ---------- */
var ctx=null,A={on:false,busy:false,level:0,t0:0,lastA:0,lastK:0,err:''},en=new D.Engine(),pick=null;
function audio(){if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();if(ctx.state!=='running')ctx.resume();return ctx;}
var WK='class R extends AudioWorkletProcessor{process(i){const c=i[0][0];if(c)this.port.postMessage([currentFrame,c.slice()]);return true}}registerProcessor("rec",R)';
function start(){
  if(A.on||A.busy||st.mode==='lib')return;A.err='';stopSound();
  var md=navigator.mediaDevices;
  if(!md||!md.getUserMedia){A.err='The microphone needs a secure page (https)';ui();return;}
  try{audio();}catch(e){A.err='Audio is not supported in this browser';ui();return;}
  A.busy=true;session('play-and-record');if(st.mode==='track')pick=fixKey=null;if(st.mode!=='hum')en.reset();ui();
  var mode=st.mode;
  md.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(function(s){
    if(document.hidden||mode!==st.mode){s.getTracks().forEach(function(t){t.stop();});A.busy=false;ui();return;}
    A.stream=s;
    // some phones capture at another rate than the audio engine → pitch would read off; match them
    try{var q=s.getAudioTracks()[0].getSettings();A.lat=q.latency||0;if(q.sampleRate&&Math.abs(q.sampleRate-ctx.sampleRate)>1){ctx.close();try{ctx=new(window.AudioContext||window.webkitAudioContext)({sampleRate:q.sampleRate});}catch(e){ctx=null;audio();}master=null;}}catch(e){}
    audio();
    A.src=ctx.createMediaStreamSource(s);A.an=ctx.createAnalyser();A.an.fftSize=16384;A.an.smoothingTimeConstant=0;
    A.mute=ctx.createGain();A.mute.gain.value=0;A.src.connect(A.an);A.an.connect(A.mute);A.mute.connect(ctx.destination);
    A.tb=new Float32Array(16384);A.fb=new Float32Array(A.an.frequencyBinCount);
    return st.mode==='hum'?recorder():0;
  }).then(function(){
    if(!A.stream)return;
    A.busy=false;A.on=true;A.t0=A.heard=performance.now();A.lastK=0;ui();
  }).catch(function(e){A.busy=false;A.err=e&&(e.name==='NotAllowedError'||e.name==='SecurityError')?'Microphone access is blocked. Allow it in the browser settings':'Could not open the microphone';kill();ui();});
}
function kill(){
  if(A.stream)A.stream.getTracks().forEach(function(t){t.stop();});A.stream=null;
  [A.src,A.an,A.mute,A.rec].forEach(function(n){if(n)try{n.disconnect();}catch(e){}});A.src=A.rec=null;
  clearTimeout(A.maxT);A.level=0;session('playback');
}
function stop(){if(!A.on)return;A.on=false;if(st.mode==='hum')finish();kill();ui();}

/* ---------- synth: previews, drone, playback ---------- */
var master=null,voices=[],drone=null;
function out(){audio();if(!master){master=ctx.createGain();master.gain.value=1;var c=ctx.createDynamicsCompressor();c.threshold.value=-9;c.knee.value=6;c.ratio.value=12;c.attack.value=.002;c.release.value=.12;master.connect(c);c.connect(ctx.destination);master.end=c;}if(!A.on&&!A.busy)session('playback');return master;}
// iOS keeps the quiet "call" loudness after the mic was used, unless told that we are playing now
function session(t){try{if(navigator.audioSession&&navigator.audioSession.type!==t)navigator.audioSession.type=t;}catch(e){}}
function voice(c,dst,m,t,d,v){
  var o=c.createOscillator(),p=c.createOscillator(),f=c.createBiquadFilter(),a=c.createGain(),h=hz(m),g=.62*(.5+.5*(v||90)/127);
  o.type='triangle';p.type='sawtooth';p.detune.value=6;o.frequency.value=p.frequency.value=h;var pg=c.createGain();pg.gain.value=.5;
  f.type='lowpass';f.frequency.setValueAtTime(Math.max(2600,Math.min(9000,h*8)),t);f.frequency.exponentialRampToValueAtTime(Math.max(1400,Math.min(6000,h*4)),t+Math.max(.1,d));
  a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.008);a.gain.setTargetAtTime(g*.65,t+.02,.15);a.gain.setTargetAtTime(0,t+d,.035);
  o.connect(f);p.connect(pg);pg.connect(f);f.connect(a);a.connect(dst);o.start(t);p.start(t);o.stop(t+d+.3);p.stop(t+d+.3);return a.gain&&[o,p];
}
function ping(ms){if(A.on)stop();var o=out(),t=ctx.currentTime+.03;ms.forEach(function(m){voices=voices.concat(voice(ctx,o,m,t,.9,ms.length>1?20:100));});}
function droneOn(o){
  if(A.on)stop();var d=out(),t=ctx.currentTime,g=ctx.createGain(),f=ctx.createBiquadFilter(),n=[];f.type='lowpass';f.frequency.value=700;f.Q.value=1;
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.6,t+.8);f.connect(g);g.connect(d);
  var b=36+o.pc+en.off;[[b,-5],[b,5],[b+7,0],[b+12,4],[b+12,-4]].forEach(function(q){var s=ctx.createOscillator();s.type='sawtooth';s.frequency.value=hz(q[0]);s.detune.value=q[1];var a=ctx.createGain();a.gain.value=.22;s.connect(a);a.connect(f);s.start();n.push(s);});
  var l=ctx.createOscillator(),lg=ctx.createGain();l.frequency.value=.09;lg.gain.value=320;l.connect(lg);lg.connect(f.frequency);l.start();n.push(l);
  drone={g:g,n:n};ui();
}
function droneOff(){if(!drone)return;var d=drone,t=ctx.currentTime;drone=null;d.g.gain.cancelScheduledValues(t);d.g.gain.setTargetAtTime(0,t,.12);d.n.forEach(function(x){x.stop(t+.8);});}
var KD={chords:{w:['sawtooth','sawtooth'],d:[-7,7],f:1500,z:800,g:.1,a:.03,r:.12},stab:{w:['sawtooth','sawtooth'],d:[-9,9],f:2600,z:420,g:.17,a:.004,r:.08},
  bass:{w:['sine','triangle'],d:[0,0],f:1100,z:500,g:.5,a:.008,r:.05},arp:{w:['square','triangle'],d:[0,5],f:3400,z:900,g:.14,a:.003,r:.06}};
function tone(c,dst,fx,kind,x,t){
  var d=x.e-x.s;if(kind==='melody')return voice(c,dst,x.m,t,d,x.v);
  var K=KD[kind],f=c.createBiquadFilter(),a=c.createGain(),g=K.g*(.4+.6*x.v/127);f.type='lowpass';f.Q.value=2;
  f.frequency.setValueAtTime(K.f,t);f.frequency.exponentialRampToValueAtTime(K.z,t+Math.min(.5,Math.max(.08,d)));
  a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+K.a);a.gain.setTargetAtTime(0,t+Math.max(K.a,d),K.r);f.connect(a);a.connect(dst);if(fx&&(kind==='arp'||kind==='stab'))a.connect(fx);
  return K.w.map(function(w,i){var o=c.createOscillator();o.type=w;o.frequency.value=hz(x.m);o.detune.value=K.d[i];o.connect(f);o.start(t);o.stop(t+d+K.r*6);return o;});
}
function echo(c,dst,bpm){var i=c.createGain(),d=c.createDelay(2),f=c.createBiquadFilter(),b=c.createGain();i.gain.value=.45;b.gain.value=.52;d.delayTime.value=45/bpm;f.type='lowpass';f.frequency.value=1700;i.connect(d);d.connect(f);f.connect(b);b.connect(d);f.connect(dst);return i;}
function parts(o){var a=arr(o),p=[['melody',clean(o)]];if(a.any)p.push([o.stab?'stab':'chords',a.t.chords],['bass',a.t.bass],['arp',a.t.arp]);return p;}
var pl=null;
function stopSound(){droneOff();if(pl){clearInterval(pl.iv);if(pl.bus)pl.bus.disconnect();if(pl.mid)midiStop();}voices.forEach(function(v){try{v.stop();}catch(e){}});voices=[];if(pl){clearTimeout(pl.to);pl=null;}}

/* ---------- hum: record ---------- */
var take=null,contour=[],sel=-1,undo=[],humKey=null,cap=null,thinking=false;
function recorder(){
  cap={buf:[],n:0,f0:null};
  function push(fr,c){if(!cap)return;if(cap.f0===null)cap.f0=fr;cap.buf.push(c);cap.n+=c.length;}
  var p=ctx.audioWorklet?ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([WK],{type:'text/javascript'}))).then(function(){
    A.rec=new AudioWorkletNode(ctx,'rec');A.rec.port.onmessage=function(e){push(e.data[0],e.data[1]);};}):Promise.reject();
  return p.catch(function(){A.rec=ctx.createScriptProcessor(2048,1,1);A.rec.onaudioprocess=function(e){push(Math.round(e.playbackTime*ctx.sampleRate)-2048,new Float32Array(e.inputBuffer.getChannelData(0)));};})
  .then(function(){
    A.src.connect(A.rec);A.rec.connect(A.mute);
    cap.at=null;
    if(st.click){
      var b=60/st.bpm,t=ctx.currentTime+.25;cap.at=t+4*b;
      for(var i=0;i<4+Math.ceil(60/b);i++){var o=ctx.createOscillator(),g=ctx.createGain(),q=t+i*b;o.frequency.value=i%4?1300:2000;g.gain.setValueAtTime(.35,q);g.gain.exponentialRampToValueAtTime(.001,q+.035);o.connect(g);g.connect(out());o.start(q);o.stop(q+.05);voices.push(o);}
    }
    A.maxT=setTimeout(stop,60000+(st.click?240000/st.bpm:0));
  });
}
function finish(){
  var c=cap;cap=null;voices.forEach(function(v){try{v.stop();}catch(e){}});voices=[];
  if(!c||!c.n)return;
  thinking=true;var sr=ctx.sampleRate,x=new Float32Array(c.n),o=0;c.buf.forEach(function(b){x.set(b,o);o+=b.length;});
  if(c.at!==null){ // time zero = first beat after the count-in, minus speaker + mic delay
    var lat=(ctx.outputLatency||0)+(ctx.baseLatency||0)+(A.lat||0),z=Math.round((c.at+lat)*sr-c.f0);
    x=x.subarray(Math.max(0,Math.min(x.length,z-Math.round(sr*.08))));o=.08;
  }else o=0;
  setTimeout(function(){
    var r=D.voiceToNotes(x,sr);thinking=false;
    if(!r.notes.length){A.err='No clear notes heard. Sing louder or closer to the mic';ui();return;}
    var sh=c.at!==null?o:r.notes[0].s;
    r.notes.forEach(function(n){n.s=Math.max(0,n.s-sh);n.e-=sh;});
    contour=r.curve.map(function(q){return[q[0]-sh,q[1]];});
    setTake(r.notes,c.at!==null);toast('Saved to Library as Idea '+st.n);
  },30);
}
function guess(ns){var h=new Float64Array(12);ns.forEach(function(n){h[mod(n.m)]+=Math.min(1,n.e-n.s);});if(ns.length)h[mod(ns[ns.length-1].m)]+=.3;
  // few notes: a key that leaves sung notes outside its scale loses; first and last note hint at the root
  var tot=0,b=null;h.forEach(function(x){tot+=x;});
  D.estimate(h).forEach(function(o){var md=D.modeOf(o,h),s=D.SCALES[md],q=0;for(var i=0;i<12;i++)if(s.indexOf(mod(i-o.pc))<0)q+=h[i];
    var sc=o.r-1.6*q/(tot||1)+(ns.length&&mod(ns[0].m)===o.pc?.06:0);if(!b||sc>b.s)b={s:sc,pc:o.pc,scale:md};});
  return{pc:b.pc,scale:b.scale};}
function setTake(ns,fitted){
  take=ns;undo=[];sel=-1;var tk=curKey();humKey=fixKey||(tk?{pc:tk.pc,scale:tk.mode,from:'the track'}:guess(ns));
  ['ch','stab','bass','arp','sc','sb','sa'].forEach(function(k){st[k]=0;});st.fit=fitted?1:0;
  st.cur=addIdea({t:'hum',name:'Idea '+(++st.n)}).id;
  st.root=humKey.pc;st.scale=humKey.scale;
  save();ui();
}
// what is shown, played and exported: raw notes with grid and key applied
function view(o){
  o=o||st;var tk=o===st?take:o.take;if(!tk)return[];var q=o.grid?240/o.bpm/o.grid:0;
  return tk.map(function(n){
    var s=n.s,e=n.e,m=n.m;
    if(q){s=Math.round(s/q)*q;e=Math.max(s+q,Math.round(e/q)*q);}
    if(o.snap&&!n.lk)m=D.snapPitch(m,o.root,o.scale);
    return{s:s,e:e,m:m,v:n.v};
  });
}
var memo={};
function arr(o){o=o||st;var q={notes:clean(o),bpm:o.bpm,root:o.root,scale:o.scale,ch:o.ch,stab:o.stab,bass:o.bass,arp:o.arp,sc:o.sc,sb:o.sb,sa:o.sa},s=JSON.stringify(q);if(memo.s!==s)memo={s:s,r:ARR.build(q)};return memo.r;}
function clean(o){ // for export: no overlaps of the same line
  var v=view(o).sort(function(a,b){return a.s-b.s;}),o=[];
  v.forEach(function(n){var p=o[o.length-1];if(p&&p.e>n.s){if(n.s-p.s<.02)return;p.e=n.s;}o.push(n);});return o;
}
function shot(){return JSON.stringify({t:take,c:contour,f:st.fit,b:st.bpm});}
function stretch(k){take.forEach(function(n){n.s*=k;n.e*=k;});contour=contour.map(function(q){return[q[0]*k,q[1]];});}
function mark(){undo.push(shot());if(undo.length>40)undo.shift();}
function play(){
  if(pl){stopSound();ui();return;}stopSound();
  begin(st,st.cur);
}
function begin(o,id){
  var P=parts(o),a=arr(o),end=0;P[0][1].forEach(function(n){end=Math.max(end,n.e);});if(!end)return;
  var lp=!!st.loop,len=a.any||lp?Math.max(a.len,lp?0:end):end+.3,d=out(),me=pl={t:ctx.currentTime+.1,len:len,id:id,lp:lp};
  if(port()){me.mid=1;midiPlay(P,o,me);ui();return;}
  var bus=me.bus=ctx.createGain();bus.connect(d);var fx=echo(ctx,bus,o.bpm),next=me.t;
  function pass(){if(pl!==me)return;voices=voices.slice(-400);P.forEach(function(p){p[1].forEach(function(x){voices=voices.concat(tone(ctx,bus,fx,p[0],x,next+x.s));});});next+=len;
    me.to=setTimeout(lp?pass:done,(next-ctx.currentTime-(lp?.25:-.05))*1000+(a.any&&!lp?1200:0));}
  function done(){if(pl===me){stopSound();ui();}}
  pass();ui();
}
/* ---------- MIDI out: DAW or hardware over USB ---------- */
var MA=null,live={};
function ports(){return MA?Array.from(MA.outputs.values()):[];}
function port(){return ports().filter(function(p){return p.name===st.out;})[0]||null;}
function midiOn(){navigator.requestMIDIAccess().then(function(m){MA=m;m.onstatechange=ui;var p=ports();if(!port()&&p.length)st.out=p[0].name;save();ui();},function(){toast('MIDI access is blocked. Allow it in the browser settings');});}
function midiPlay(P,o,me){
  var out=port(),t0=performance.now()+120,ev=[],lms=me.len*1000,ck=60000/o.bpm/24,n=0,i=0,k=0;me.t=ctx.currentTime+.12;
  P.forEach(function(p,c){var ch=st.chn[c]-1;p[1].forEach(function(x){ev.push([x.s*1000,1,0x90|ch,x.m,x.v]);ev.push([Math.max(x.s*1000+5,x.e*1000-3),0,0x80|ch,x.m,0]);});});
  ev.sort(function(a,b){return a[0]-b[0]||a[1]-b[1];});live={};
  if(st.clock)out.send([0xFA],t0);
  // a worker keeps the time even when the browser is behind the DAW window
  me.w=new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},30)'],{type:'text/javascript'})));
  function pump(){
    var to=performance.now()+180;if(pl!==me)return;
    if(st.clock)while(t0+k*ck<to){out.send([0xF8],t0+k*ck);k++;}
    for(;;){var e=ev[i],at=t0+n*lms+(e?e[0]:lms);if(at>=to)break;
      if(e){out.send([e[2],e[3],e[4]],at);live[(e[2]&15)+':'+e[3]]=e[1];i++;}
      else if(me.lp){n++;i=0;}else{stopSound();ui();return;}}
  }
  me.w.onmessage=pump;pump();
}
function midiStop(){
  pl.w.terminate();var p=port();if(!p)return;var t=performance.now()+200;
  Object.keys(live).forEach(function(k){var q=k.split(':');p.send([0x80|+q[0],+q[1],0],t);});st.chn.forEach(function(c){p.send([0xB0|(c-1),123,0],t);});if(st.clock)p.send([0xFC],t);
}

/* ---------- piano roll ---------- */
var R=null,drag=null,lastTap=0;
function rollGeo(W,H){
  if(drag&&R)return R;
  var v=view(),lo=127,hi=0,end=0;v.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);end=Math.max(end,n.e);});
  if(!v.length){lo=57;hi=69;end=4;}
  var a=arr(),ln=[];if(a.any)[['chords',st.ch],['bass',st.bass],['arp',st.arp]].forEach(function(q){if(q[1])ln.push(q[0]);});
  lo-=2;hi+=2;while(hi-lo<13){hi++;if(hi-lo<13)lo--;}
  var bar=240/st.bpm;end=Math.max(bar,Math.ceil((end+.05)/(bar/4))*(bar/4));if(a.any||st.loop)end=Math.max(a.len,end);
  return R={x:36,w:W-48,y:8,h:(H-34-ln.length*40)/(hi-lo+1),lo:lo,hi:hi,end:end,ln:ln,a:a};
}
function drawRoll(fade){
  var c=Forms.begin(),g=c.g,G=rollGeo(c.W,c.H),i,v=view(),set=D.SCALES[st.scale],b=60/st.bpm,N=G.hi-G.lo+1;
  function X(t){return G.x+t/G.end*G.w;}function Y(m){return G.y+(G.hi-m)*G.h;}
  g.globalAlpha=fade;g.textAlign='right';g.textBaseline='middle';g.font='500 '+Math.min(13,Math.max(9,G.h))+'px Jost,sans-serif';
  for(i=0;i<N;i++){var m=G.hi-i,inK=set.indexOf(mod(m-st.root))>=0;
    if(inK){g.fillStyle='rgba(255,255,255,'+(mod(m)===st.root?.13:.055)+')';g.fillRect(G.x,Y(m),G.w,G.h-1);}
    if(G.h>12||mod(m)===st.root||mod(m)===0){g.fillStyle=mod(m)===st.root?'#fff':'#9b9b9b';g.fillText(nm(m),G.x-6,Y(m)+G.h/2);}}
  var div=st.grid?4/st.grid:1;
  if(G.end/(b*div)>90)div=1;
  for(i=0;i*b*div<=G.end+.001;i++){var bt=i*div,x=X(bt*b);g.fillStyle='rgba(255,255,255,'+(bt%4===0?.45:bt%1===0?.2:.08)+')';g.fillRect(x,G.y,1,N*G.h);}
  v.forEach(function(n,i){var x=X(n.s),w=Math.max(4,X(n.e)-x-1),y=Y(n.m);
    g.fillStyle=i===sel?'#6FF0DC':'rgba(255,255,255,'+(.55+.45*n.v/127)+')';g.fillRect(x,y+1,w,Math.max(3,G.h-3));});
  if(contour.length){g.globalCompositeOperation='difference';for(var ps=1;ps<2;ps++){g.beginPath();var up=true;contour.forEach(function(q){if(!q[1]||q[1]<G.lo-.5||q[1]>G.hi+.5||q[0]<0||q[0]>G.end){up=true;return;}var x=X(q[0]),y=Y(q[1])+G.h/2;up?g.moveTo(x,y):g.lineTo(x,y);up=false;});g.lineWidth=1.3;g.strokeStyle='#ddd';g.stroke();}g.globalCompositeOperation='source-over';}
  G.ln.forEach(function(k,j){
    var y=G.y+N*G.h+6+j*40,q=G.a.t[k],lo=127,hi=0;q.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);});
    var top=k==='chords'?14:0,hh=34-top,s=Math.max(4,hi-lo+1);
    g.fillStyle='rgba(255,255,255,.18)';g.fillRect(G.x,y-3,G.w,1);g.textAlign='right';g.font='500 12px Jost,sans-serif';g.fillStyle='#9b9b9b';g.fillText(k==='chords'?'Chd':k==='bass'?'Bass':'Arp',G.x-5,y+17);
    g.fillStyle='rgba(255,255,255,.8)';q.forEach(function(n){g.fillRect(X(n.s),y+top+(hi-n.m+(s-(hi-lo+1))/2)/s*hh,Math.max(2,X(n.e)-X(n.s)-1),Math.max(1.5,Math.min(4,hh/s-.5)));});
    if(top){g.textAlign='left';g.fillStyle='#fff';G.a.ch.forEach(function(c){if(g.measureText(c.name).width<X(c.e)-X(c.s)-2)g.fillText(c.name,X(c.s)+2,y+6);});}
  });
  if(pl&&pl.id===st.cur){var t=ctx.currentTime-pl.t;if(pl.lp&&t>0)t%=pl.len;if(t>=0&&t<=G.end){g.fillStyle='#6FF0DC';g.fillRect(X(t)-1,G.y,2,N*G.h+G.ln.length*40);}}
  g.globalAlpha=1;
}
function pos(ev){var r=$('cv').getBoundingClientRect();return{x:ev.clientX-r.left,y:ev.clientY-r.top};}
function rolling(){return st.mode==='hum'&&take&&!A.on&&!A.busy&&!thinking;}
$('cv').addEventListener('pointerdown',function(ev){
  if(!rolling()||!R)return;ev.preventDefault();
  var p=pos(ev),v=view(),best=-1,bd=1e9;
  v.forEach(function(n,i){var x0=R.x+n.s/R.end*R.w,x1=R.x+n.e/R.end*R.w,y=R.y+(R.hi-n.m+.5)*R.h,dx=Math.max(0,x0-p.x,p.x-x1),dy=Math.max(0,Math.abs(p.y-y)-R.h/2),d=dx+dy;if(d<bd){bd=d;best=i;}});
  if(bd>12)best=-1;if(p.y>R.y+(R.hi-R.lo+1)*R.h+4)return;
  var now=performance.now();
  if(best<0){
    if(now-lastTap<350){mark();var q=60/st.bpm/(st.grid===16?4:2),s=Math.max(0,Math.floor((p.x-R.x)/R.w*R.end/q)*q),m=Math.max(R.lo,Math.min(R.hi,R.hi-Math.floor((p.y-R.y)/R.h)));
      take.push({s:s,e:s+q,m:m,v:95,lk:1});sel=take.length-1;ping([m]);save();}
    else sel=-1;
    lastTap=now;ui();return;
  }
  sel=best;var n=v[best],x1=R.x+n.e/R.end*R.w;
  drag={p:p,n:n,ed:p.x>x1-Math.min(14,(n.e-n.s)/R.end*R.w*.35),b:shot(),mv:false,m:n.m};
  try{$('cv').setPointerCapture(ev.pointerId);}catch(e){}ping([n.m]);ui();
});
$('cv').addEventListener('pointermove',function(ev){
  if(!drag)return;var p=pos(ev),dx=p.x-drag.p.x,dy=p.y-drag.p.y;if(!drag.mv&&Math.hypot(dx,dy)<5)return;
  if(!drag.mv){drag.mv=true;undo.push(drag.b);}
  var t=take[sel],n=drag.n,d=dx/R.w*R.end;
  if(drag.ed)t.e=Math.max(t.s+.05,n.e+d);
  else{var ax=Math.abs(dx)>10?d:0,len=n.e-n.s;t.s=Math.max(0,n.s+ax);t.e=t.s+len;var m=Math.max(R.lo,Math.min(R.hi,n.m-Math.round(dy/R.h)));t.m=m;t.lk=1;if(m!==drag.m){drag.m=m;ping([m]);}}
});
['pointerup','pointercancel'].forEach(function(e){$('cv').addEventListener(e,function(){if(drag){drag=null;save();ui();}});});

/* ---------- track result ---------- */
function ready(){return en.keys&&en.frames>=8;}
function decorate(o){return{pc:o.pc,minor:o.minor,p:o.p,mode:o.p<.1?(o.minor?'minor':'major'):D.modeOf(o,en.chroma)};}
function curKey(){if(!ready())return null;if(pick){for(var i=0;i<24;i++){var o=en.keys[i];if(o.pc===pick.pc&&o.minor===pick.minor)return decorate(o);}}return decorate(en.keys[0]);}
function list(){var L=en.keys,t=L[0],l=[L[0],L[1],L[2]],i;for(i=1;i<24;i++)if(L[i].pc===t.pc&&L[i].minor!==t.minor){if(l.indexOf(L[i])<0)l[2]=L[i];break;}return l.map(decorate);}
function found(){
  if(st.mode==='track')return!!(ready()&&en.frames>=55&&(pick||en.keys[0].p>=.5));
  if(st.mode==='note')return!!(en.note&&Math.abs(en.note.cents)<=5&&en.note.src!=='chord');
  return false;
}
function chordsOf(o){var s=D.SCALES[o.mode],RO=['I','II','III','IV','V','VI','VII'];return s.map(function(d,i){
  var a=s[i],b=s[(i+2)%7]+(i>4?12:0),c=s[(i+4)%7]+(i>2?12:0),t=b-a,f=c-a,r=mod(o.pc+a),q=f===6?'°':f===8?'+':t===3?'m':'';
  return{n:SH[r]+q,r:t===3?RO[i].toLowerCase()+(f===6?'°':''):RO[i],m:[48+r,48+r+t,48+r+f]};});}
var lastSig='';
function trackPanel(){
  var ok=ready();$('tRes').hidden=!ok;$('tEmpty').hidden=!!ok;if(!ok){lastSig='';return;}
  var l=list(),c=curKey(),sig=JSON.stringify([l.map(function(o){return[o.pc,o.mode,Math.round(o.p*100)];}),c.pc,c.mode,en.segs.length,!!drone]);
  if(sig===lastSig)return;lastSig=sig;
  $('tC').innerHTML=l.map(function(o,i){var par=i&&o.pc===l[0].pc,rel=o.minor?SH[mod(o.pc+3)]+' major':SH[mod(o.pc+9)]+' minor';
    return'<button data-i="'+i+'" class="'+(o.pc===c.pc&&o.minor===c.minor?'on':'')+'" style="--p:'+Math.round(o.p*100)+'%"><b>'+SH[o.pc]+' '+MN[o.mode]+'</b><i>'+Math.round(o.p*100)+'%</i><small>'+D.camelot(o.pc,o.minor)+', relative '+rel+(par?', same root':'')+'</small></button>';}).join('');
  var set=D.SCALES[c.mode];txt('scT','Scale and chords of '+SH[c.pc]+' '+MN[c.mode]);
  $('scale').innerHTML=SH.map(function(n,i){var d=mod(i-c.pc);return'<button data-n="'+i+'" class="'+(set.indexOf(d)>=0?'in ':'')+(d?'':'root')+'">'+n+'</button>';}).join('');
  $('chords').innerHTML=chordsOf(c).map(function(h){return'<button data-m="'+h.m+'">'+h.n+'<small>'+h.r+'</small></button>';}).join('');
  var M=c.minor,x=[[c.pc,M,'Same'],[mod(c.pc+7),M,'Lift'],[mod(c.pc+5),M,'Calm'],[M?mod(c.pc+3):mod(c.pc+9),!M,'Mood']];
  $('mix').innerHTML=x.map(function(q){return'<div><b>'+D.camelot(q[0],q[1])+'</b>'+SH[q[0]]+(q[1]?'m':'')+'<br>'+q[2]+'</div>';}).join('');
  $('drone').classList.toggle('live',!!drone);txt('drone',drone?'Stop drone':'Drone');
  txt('droneT','Plays '+SH[c.pc]+' and its fifth'+(en.off?', tuned to the track':'')+'. If it melts into the music, the key is right.');
  $('histS').hidden=!en.segs.length;
  $('hist').innerHTML=en.segs.map(function(s){return'<div><span>'+clock(s.from)+'–'+clock(s.to)+'</span>'+SH[s.pc]+' '+MN[s.mode]+'</div>';}).join('')+'<div><span>'+clock(en.segT)+'–now</span>'+SH[en.keys[0].pc]+' '+MN[decorate(en.keys[0]).mode]+'</div>';
}
function clock(s){s=Math.floor(s);return Math.floor(s/60)+':'+('0'+s%60).slice(-2);}
function notePanel(){
  var n=en.note;$('nEmpty').hidden=!!n;
  $('needle').style.left=(50+(n?Math.max(-50,Math.min(50,n.cents)):0))+'%';
  var h=!n?'':[n].concat(n.alts||[]).map(function(o,i){
    var tune=Math.abs(o.cents)<=5?'in tune':(o.cents>0?'sharp ':'flat ')+Math.abs(o.cents)+' cents, fine-tune '+sgn(-o.cents);
    return'<button data-m="'+o.midi+'" class="'+(i?'':'on')+'" style="--p:'+Math.round(o.p*100)+'%"><b>'+SH[o.pc]+(D.FL[o.pc]?' / '+D.FL[o.pc]:'')+'</b><i>'+Math.round(o.p*100)+'%</i><small>'+(i?(o.src==='chord'?'if it is '+o.chord:'also strong in the sound'):(o.src==='chord'?'root of '+o.chord+' arp or chord, ':'')+tune)+'. Tap to hear</small></button>';}).join('');
  if($('nC')._h!==h){$('nC')._h=h;$('nC').innerHTML=h;}
}
function facts(a){for(var i=0;i<3;i++){txt('f'+(i+1)+'l',a[i][0]);txt('f'+(i+1),a[i][1]);}}
var QUIET=.0012;
function ui(){
  var m=st.mode,el=A.on?(performance.now()-A.t0)/1000:0,s='',go=$('go'),f=found();
  $('app').classList.toggle('found',f);$('app').classList.toggle('lib',m==='lib');
  document.querySelectorAll('#tabs button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m);});
  ['track','note','hum','lib'].forEach(function(x){$('p-'+x).hidden=x!==m;});
  txt('sub',m==='track'?'Key of a track':m==='note'?'Note of a sample':m==='lib'?'Your ideas':'Voice to MIDI');
  go.classList.toggle('on',A.on);go.disabled=A.busy||thinking;
  $('prog').style.transform='scaleX('+(m==='track'&&A.on?Math.min(1,el/15):0)+')';
  if(m==='lib'){libPanel();return;}
  if(m==='track'){
    var c=curKey();txt('big',c?SH[c.pc]:'–');txt('bigs',c?MN[c.mode]:A.on?'Collecting notes':'Key');
    var ce=en.cents;facts([['Camelot',c?D.camelot(c.pc,c.minor):'–'],['Sure',c?Math.round(c.p*100)+'%':'–'],['Tuning',ce===null||!c?'–':Math.abs(ce)<4?'A 440':sgn(Math.round(ce))+' cents']]);
    txt(go,A.on?'Stop':c?'Listen again':'Listen');
    s=A.on?(A.level<QUIET?'Too quiet, turn it up or move closer':el<10?'Listening '+Math.floor(el)+' s, 10–20 s is best':'Listening '+Math.floor(el)+' s, good to stop'):'';
    trackPanel();
  }else if(m==='note'){
    var n=en.note;txt('big',n?(n.src==='chord'?SH[n.pc]:nm(n.midi)):'–');txt('bigs',n?(n.src==='chord'?n.chord+' arp or chord':Math.abs(n.cents)<=5?'In tune':n.cents>0?'Sharp':'Flat'):A.on?'Waiting for a stable pitch':'Note');
    facts([['Off by',n?sgn(n.cents)+' ¢':'–'],['Pitch',n?n.hz.toFixed(1)+' Hz':'–'],['MIDI',n?String(n.midi):'–']]);
    txt(go,A.on?'Stop':n?'Listen again':'Listen');
    s=A.on?(A.level<QUIET?'Too quiet, turn it up or move closer':n?(n.src==='pitch'?'Locked on pitch':n.src==='chord'?'Notes are moving, reading the root':'Reading the root of the sound'):'Listening'):'';
    notePanel();
  }else{
    var t=take&&!A.on,v=t?view():[],live=A.on&&en.cur?Math.round(69+12*Math.log(en.cur/440)/Math.LN2):0,sl=t&&v[sel];
    var pre=A.on&&cap&&cap.at!==null?cap.at-ctx.currentTime:0;
    txt('big',pre>0?String(Math.min(4,Math.ceil(pre/(60/st.bpm)))):live?nm(live):sl?nm(sl.m):t?SH[st.root]:'–');
    txt('bigs',pre>0?'Count-in':A.on?'Recording':sl?'Selected note':t?MN[st.scale]:'Melody');
    var dur=v.reduce(function(a,n){return Math.max(a,n.e);},0);
    facts([['Notes',t?String(v.length):'–'],['Length',A.on?clock(Math.max(0,el-(cap&&cap.at!==null?240/st.bpm:0))):t?(dur/(240/st.bpm)).toFixed(1)+' bars':'–'],['Tempo',String(st.bpm)]]);
    txt(go,A.on?'Stop':take?'Record again':'Record');
    s=thinking?'Turning your voice into notes':A.on?(pre>0?'':performance.now()-A.heard>2500?'No voice heard, sing closer':''):'';
    $('takeS').hidden=!t;$('humTip').hidden=!!t;$('cv').classList.toggle('roll',!!t);
    $('undo').disabled=!undo.length;$('del').disabled=!(sel>=0);$('share').disabled=!v.length;txt('play',pl?'Stop':'Play');$('play').disabled=!v.length;
    ['click','grid','snap','ch','stab','bass','arp','loop','clock'].forEach(function(k){document.querySelectorAll('#'+k+' button').forEach(function(b){b.classList.toggle('on',+b.dataset.v===st[k]);b.disabled=A.on;});});
    $('loopB').classList.toggle('on',!!st.loop);$('buildS').hidden=!t;$('stabF').hidden=!st.ch;$('midS').hidden=!t;$('ideaN').hidden=!t;var io=idea(st.cur);txt('ideaN',io?io.name:'');
    var has=!!navigator.requestMIDIAccess,ps=ports();$('midNo').hidden=has;$('midC').hidden=!has||!!MA;$('midF').hidden=!MA;$('midE').hidden=!MA||ps.length>0;
    if(MA){var os='<option value="">App sound</option>'+ps.map(function(p){return'<option>'+esc(p.name)+'</option>';}).join('');if($('midO')._h!==os){$('midO')._h=os;$('midO').innerHTML=os;}$('midO').value=port()?st.out:'';document.querySelectorAll('#chn select').forEach(function(s,i){s.value=st.chn[i];});}
    if(document.activeElement!==$('bpm'))$('bpm').value=st.bpm;$('bpm').disabled=A.on;
    $('kRoot').value=st.root;$('kScale').value=st.scale;
    txt('keyL',humKey&&humKey.pc===st.root&&humKey.scale===st.scale?(humKey.from?'Key, taken from '+humKey.from:'Key, guessed from your melody'):'Key');
  }
  if(m!=='hum')$('cv').classList.remove('roll');
  txt('st',A.err||(A.busy?'Waiting for the microphone':s));$('st').classList.toggle('err',!!A.err);
}

/* ---------- library ---------- */
function esc(s){return String(s).replace(/[&<>"']/g,function(c){return'&#'+c.charCodeAt(0)+';';});}
function thumb(o){
  var s='';if(o.t==='key'){var set=D.SCALES[o.scale];for(var i=0;i<12;i++){var on=set.indexOf(mod(i-o.root))>=0;s+='<rect x="'+(i*8.33+.8)+'" y="'+(on?8:18)+'" width="6.6" height="'+(on?20:10)+'" fill="'+(i===o.root?'#6FF0DC':on?'#fff':'#444')+'"/>';}}
  else{var v=view(o),lo=127,hi=0,e=.1;v.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);e=Math.max(e,n.e);});var h=Math.max(6,hi-lo+1);v.forEach(function(n){s+='<rect x="'+(n.s/e*100).toFixed(1)+'" y="'+(3+(hi-n.m+(h-(hi-lo+1))/2)/h*30).toFixed(1)+'" width="'+Math.max(1.2,(n.e-n.s)/e*100-.8).toFixed(1)+'" height="'+Math.min(5,30/h).toFixed(1)+'" fill="#fff"/>';});}
  return'<svg viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">'+s+'</svg>';
}
function meta(o){var a=[SH[o.root]+' '+MN[o.scale]];if(o.t==='key'){a.push(D.camelot(o.root,o.minor));if(o.cents)a.push(sgn(o.cents)+' cents');}
  else{a.push(o.bpm+' BPM');if(o.ch)a.push('chords');if(o.bass)a.push('bass');if(o.arp)a.push('arp');}
  a.push(new Date(o.ts).toLocaleDateString('en-GB',{day:'numeric',month:'short'}));return a.join(', ');}
var libSig='';
function libPanel(){
  var sig=JSON.stringify([lib.map(function(o){return[o.id,o.name];}),libOpen,pl&&pl.id]);txt('st','');if(sig===libSig)return;libSig=sig;
  $('libE').hidden=!!lib.length;
  $('libL').innerHTML=lib.map(function(o){var op=o.id===libOpen,hum=o.t==='hum',on=pl&&pl.id===o.id;
    return'<div class="idea'+(op?' op':'')+'" data-id="'+o.id+'"><div class="top"><button class="head" data-a="toggle" aria-expanded="'+op+'">'+thumb(o)+'<span><b>'+esc(o.name)+'</b><small>'+meta(o)+'</small></span></button>'+
      (hum?'<button class="cell pb'+(on?' live':'')+'" data-a="play">'+(on?'Stop':'Play')+'</button>':'')+'</div>'+
      (op?'<div class="acts">'+(hum?[['open','Edit'],['copy','Copy'],['share','Share'],['card','Video'],['name','Rename'],['del','Delete']]:[['sing','Sing in this key'],['card','Video'],['name','Rename'],['del','Delete']]).map(function(q){return'<button class="cell" data-a="'+q[0]+'">'+q[1]+'</button>';}).join('')+'</div>':'')+'</div>';}).join('');
}
function openIdea(o){
  stopSound();A.err='';IK.forEach(function(k){st[k]=o[k];});take=o.take;contour=openC(o.cv);st.cur=o.id;humKey=null;undo=[];sel=-1;st.mode='hum';save();ui();scrollTo(0,0);
}
function copyIdea(o){
  var c=JSON.parse(JSON.stringify(o)),b=o.name.replace(/ copy( \d+)?$/,''),n=1,nm;do{nm=b+' copy'+(n>1?' '+n:'');n++;}while(lib.some(function(x){return x.name===nm;}));
  c.name=nm;return addIdea(c,o);
}
function dropIdea(o){
  var i=lib.indexOf(o),was=st.cur===o.id;lib.splice(i,1);if(pl&&pl.id===o.id)stopSound();if(was){take=null;st.cur=null;contour=[];}libOpen=null;libSave();save();ui();
  toast('Deleted '+o.name,'Undo',function(){lib.splice(i,0,o);if(was&&!take){st.cur=o.id;take=o.take;contour=openC(o.cv);}libSave();save();ui();});
}
$('libL').onclick=function(e){
  var b=e.target.closest('[data-a]');if(!b)return;var o=idea(b.closest('.idea').dataset.id),a=b.dataset.a;if(!o)return;
  if(a==='toggle')libOpen=libOpen===o.id?null:o.id;
  else if(a==='play'){var on=pl&&pl.id===o.id;stopSound();if(!on)begin(o,o.id);}
  else if(a==='open'){openIdea(o);return;}
  else if(a==='copy'){var c=copyIdea(o);libSave();libOpen=c.id;toast('Copied. Edit the copy, the original stays');}
  else if(a==='share'){share(o);return;}
  else if(a==='card'){card(o);return;}
  else if(a==='del'){dropIdea(o);return;}
  else if(a==='sing'){fixKey={pc:o.root,scale:o.scale,from:o.name};st.root=o.root;st.scale=o.scale;st.snap=1;take=null;st.cur=null;contour=[];humKey=fixKey;st.mode='hum';save();}
  else if(a==='name'){
    var w=b.closest('.idea').querySelector('.head span'),i=document.createElement('input');i.value=o.name;i.maxLength=40;i.setAttribute('aria-label','Name');b.closest('.idea').querySelector('.top').replaceChildren(i);i.focus();i.select();var end=0;
    i.onblur=function(){if(end++)return;o.name=i.value.trim()||o.name;libSave();libSig='';ui();};i.onkeydown=function(k){if(k.key==='Enter')i.blur();if(k.key==='Escape'){i.value=o.name;i.blur();}};return;
  }
  ui();
};
$('libB').onclick=function(){if(!lib.length){toast('Nothing to back up yet');return;}var f=new File([JSON.stringify({keyform:1,ideas:lib})],'Keyform_backup.json',{type:'application/json'});chromium?dl(f):sheet(f);};
$('libR').onchange=function(){var f=this.files[0];this.value='';if(!f)return;f.text().then(function(t){
  var n=0;JSON.parse(t).ideas.forEach(function(o){if(!o||!/^[a-z0-9]+$/.test(o.id)||idea(o.id)||!D.SCALES[o.scale]||!(o.root>=0&&o.root<12)||(o.t==='hum'?!(Array.isArray(o.take)&&o.bpm>=20):o.t!=='key'))return;lib.push(o);n++;});
  lib.sort(function(a,b){return b.ts-a.ts;});libSave();libSig='';ui();toast(n?'Restored '+n+(n>1?' ideas':' idea'):'Everything from this backup is already here');}).catch(function(){toast('This is not a Keyform backup');});};
$('keySave').onclick=function(){var c=curKey();if(!c)return;addIdea({t:'key',name:'Track '+(++st.n),root:c.pc,scale:c.mode,minor:c.minor,cents:Math.abs(en.cents||0)<4?0:Math.round(en.cents)});libSave();save();toast('Saved to Library as Track '+st.n);};

/* ---------- main loop ---------- */
var shown=st.mode,sw=1,lv=0,bands=new Float32Array(64),rf=0;
function norm12(x){var m=0,i,o=[];for(i=0;i<12;i++)m=Math.max(m,x[i]);if(!m)return null;for(i=0;i<12;i++)o.push(Math.pow(x[i]/m,1.7));return o;}
function loop(now){
  requestAnimationFrame(loop);
  if(document.hidden)return;
  if(A.on&&now-A.lastA>=30){
    A.lastA=now;A.an.getFloatTimeDomainData(A.tb);var N=16384,r=0,i;for(i=N-2048;i<N;i++)r+=A.tb[i]*A.tb[i];A.level=Math.sqrt(r/2048);
    var sr=ctx.sampleRate;
    if(st.mode==='note'){A.an.getFloatFrequencyData(A.fb);en.noteFrame(A.tb,A.fb,sr,N,A.level,now);}
    else if(st.mode==='track'){if(now-A.lastK>=90){A.lastK=now;A.an.getFloatFrequencyData(A.fb);en.trackFrame(A.fb,sr,N,A.level,(now-A.t0)/1000);}}
    else{var f=A.level>.002?D.yin(A.tb,sr):0;en.cur=f>60&&f<1400?f:0;if(en.cur||cap&&cap.at>ctx.currentTime)A.heard=now;A.an.getFloatFrequencyData(A.fb);
      for(i=0;i<64;i++){var h=hz(36+i/63*48),b=h*N/sr,v=Math.max(A.fb[Math.floor(b)],A.fb[Math.ceil(b)]);bands[i]=Math.max(0,Math.min(1,(v+85)/55));}}
    ui();
  }
  lv+=((A.on?Math.min(1,Math.sqrt(A.level)*2.6):0)-lv)*.2;
  if(cd){cardTick();return;}
  if(st.mode==='lib')return;
  if(shown!==st.mode){sw-=.09;if(sw<=0){shown=st.mode;sw=0;}}else if(sw<1)sw=Math.min(1,sw+.05);
  var e=sw*sw*(3-2*sw),t=now/1000;
  if(shown==='hum'&&rolling()){rf=Math.min(1,rf+.05);drawRoll(rf*e);return;}
  rf=0;
  var S={level:lv,found:found()&&shown===st.mode};
  if(shown==='track'){var c=curKey();S.vals=en.frames?norm12(en.chroma):null;if(c){S.root=c.pc;S.scale=D.SCALES[c.mode].map(function(d){return mod(c.pc+d);});}}
  else if(shown==='note'){S.vals=en.nf?norm12(en.nc):null;if(en.note){S.cents=en.note.cents;S.root=en.note.pc;}}
  else{S.rec=A.on;S.bands=bands;S.pitch=A.on&&en.cur?69+12*Math.log(en.cur/440)/Math.LN2:0;}
  Forms.draw(shown,S,t,e);
}

/* ---------- sharing ---------- */
// Chromium outside iOS refuses .mid in the share sheet (fixed list of file types); every iOS browser is WebKit and has no such list
var chromium=/Chrome\//.test(navigator.userAgent)||!!navigator.userAgentData;
var so=st;
function fname(x){var i=idea(so===st?st.cur:so.id);return(i?i.name.replace(/[^\w\- ]+/g,'').trim().replace(/ +/g,'_')||'Keyform':'Keyform')+'_'+SH[so.root].replace('#','s')+'_'+so.scale+'_'+so.bpm+'bpm.'+x;}
function midFile(){var a=arr(so),P=parts(so).filter(function(p){return p[1].length;}).map(function(p){return{name:{melody:'Melody',chords:'Chords',stab:'Chords',bass:'Bass',arp:'Arp'}[p[0]],notes:p[1]};});
  return new File([a.any?ARR.midi(P,so.bpm):D.midiFile(clean(so),so.bpm,'Keyform '+SH[so.root]+' '+MN[so.scale])],fname('mid'),{type:'audio/midi'});}
function dl(f){var a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},20000);toast('Saved '+f.name);}
function sheet(f){
  if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f]}).catch(function(e){if(e.name!=='AbortError')dl(f);});
  else dl(f);
}
function link(){return location.href.split('#')[0]+'#m='+D.pack(clean(so),so.bpm)+'&a='+[so.ch,so.stab,so.bass,so.arp,so.sc,so.sb,so.sa,so.root,Object.keys(MN).indexOf(so.scale)].join('.');}
function web(){if(/^https?:/.test(location.protocol))return true;toast('Links work once the app is online, not from a file');return false;}
function wav(){
  var v=clean(so),P=parts(so),ar=arr(so),sr=44100,end=ar.any?ar.len+2:v.reduce(function(a,n){return Math.max(a,n.e);},0)+.5,o=new(window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,Math.ceil(end*sr),sr);
  var fx=echo(o,o.destination,so.bpm);P.forEach(function(p){p[1].forEach(function(n){tone(o,o.destination,fx,p[0],n,n.s);});});
  return o.startRendering().then(function(b){
    var x=b.getChannelData(0),d=new DataView(new ArrayBuffer(44+x.length*2)),i;function S(p,s){for(var i=0;i<s.length;i++)d.setUint8(p+i,s.charCodeAt(i));}
    S(0,'RIFF');d.setUint32(4,36+x.length*2,true);S(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);S(36,'data');d.setUint32(40,x.length*2,true);
    var pk=.001,k;for(i=0;i<x.length;i++)pk=Math.max(pk,Math.abs(x[i]));k=.9/pk;
    for(i=0;i<x.length;i++)d.setInt16(44+i*2,x[i]*k*32767,true);
    return new File([d],fname('wav'),{type:'audio/wav'});});
}
var wavF=null;
$('share').onclick=function(){share(st);};
function share(o){so=o;var pt=arr(o).any;wavF=null;wav().then(function(f){wavF=f;});$('sMid').innerHTML=chromium?'Save MIDI, .mid<small>'+(pt?'Melody and parts on separate tracks, drag it into Ableton':'To your files, then drag into Ableton or attach in any chat')+'</small>':'MIDI file, .mid<small>'+(pt?'Melody and parts on separate tracks':'Send it to any app')+'</small>';$('dlg').showModal();}
$('sMid').onclick=function(){var f=midFile();$('dlg').close();chromium?dl(f):sheet(f);};
$('sWav').onclick=function(){if(!wavF){toast('Rendering, try again in a second');return;}$('dlg').close();sheet(wavF);};
$('sTg').onclick=function(){if(!web())return;$('dlg').close();window.open('https://t.me/share/url?url='+encodeURIComponent(link())+'&text='+encodeURIComponent('Melody, '+SH[so.root]+' '+MN[so.scale]+', '+so.bpm+' BPM'),'_blank');};
$('sLink').onclick=function(){if(!web())return;$('dlg').close();var u=link();function cp(){navigator.clipboard.writeText(u).then(function(){toast('Link copied');},function(){prompt('Copy the link',u);});}
  if(navigator.share)navigator.share({title:'Keyform melody',url:u}).catch(function(e){if(e.name!=='AbortError')cp();});else cp();};
$('sX').onclick=function(){$('dlg').close();};

/* ---------- video card ---------- */
var cd=null,cf={tall:1,form:'track'};
function card(o){
  stopSound();var key=o.t==='key',P,a,len,b;
  if(key){ // a saved track key has no melody: let its own chord and an arp speak
    b=110;a=ARR.build({notes:[{s:0,e:240/b*3.9,m:48+o.root,v:90}],bpm:b,root:o.root,scale:o.scale,ch:4,stab:0,bass:0,arp:2,sc:0,sb:0,sa:0});P=[['chords',a.t.chords],['arp',a.t.arp]];len=a.len;
  }else{P=parts(o);a=arr(o);len=a.len;if(!P[0][1].length)return;P[0][1].forEach(function(n){len=Math.max(len,n.e);});}
  var i=o===st?idea(st.cur):o,mn=/minor|dorian|phrygian/.test(o.scale);
  cd={P:P,bpm:o.bpm||b,t0:performance.now()+400,s:{name:i?i.name:'Keyform',root:o.root,modeName:MN[o.scale],scale:D.SCALES[o.scale].map(function(d){return mod(o.root+d);}),bpm:key?0:o.bpm,code:D.camelot(o.root,mn),parts:P,chords:key?[]:a.ch,len:len}};
  cardUi();$('cardD').showModal();
}
function cardUi(){
  cd.s.tall=cf.tall;var c=$('cardC');if(!cd.rec){c.width=1080;c.height=cf.tall?1920:1350;}c.style.aspectRatio=cf.tall?'9/16':'4/5';
  document.querySelectorAll('#cSize button').forEach(function(b){b.classList.toggle('on',+b.dataset.v===cf.tall);b.disabled=!!cd.rec;});
  document.querySelectorAll('#cForm button').forEach(function(b){b.classList.toggle('on',b.dataset.v===cf.form);b.disabled=!!cd.rec;});
  $('cImg').disabled=!!cd.rec;txt('cGo',cd.rec?'Stop':cd.file?'Share video':'Record video');$('cSave').hidden=!cd.file;
  txt('cT',cd.rec?'Recording, keep this screen open':cd.file?'Ready, '+(cd.file.size/1048576).toFixed(1)+' MB':'With sound, '+Math.round(cardLen())+' seconds');
}
// short loops repeat to fill at least 7 seconds, long ones are cut at 45
function cardLen(){var l=cd.s.len;return Math.min(45,l*Math.max(1,Math.ceil(7/l)))+1;}
function cardTick(){
  var t=cd.rec?ctx.currentTime-cd.rec.t0:(performance.now()-cd.t0)/1000;
  CARD.frame($('cardC').getContext('2d',{alpha:false}),3,cf.form,cd.s,t);
  if(cd.rec){$('cP').style.transform='scaleX('+Math.max(0,Math.min(1,t/cd.rec.len))+')';if(t>=cd.rec.len)cardStop();}
}
function cardRec(){
  var T=['video/mp4;codecs=avc1.640028,mp4a.40.2','video/mp4;codecs=avc1.42E028,mp4a.40.2','video/mp4;codecs=avc1.640028,opus','video/mp4','video/webm;codecs=vp9,opus','video/webm'].filter(function(m){return window.MediaRecorder&&MediaRecorder.isTypeSupported(m);})[0],c=$('cardC');
  if(!T||!c.captureStream){toast('This browser cannot record video. Save the image instead');return;}
  var d=out(),sd=ctx.createMediaStreamDestination(),bus=ctx.createGain(),n=cardLen(),t0=ctx.currentTime+.35,fx,k,s=cd.s;bus.connect(d);d.end.connect(sd);fx=echo(ctx,bus,cd.bpm);
  for(k=0;k*s.len<n-1.01;k++)cd.P.forEach(function(p){p[1].forEach(function(x){var q=k*s.len+x.s;if(q<n-1)voices=voices.concat(tone(ctx,bus,fx,p[0],x,t0+q));});});
  bus.gain.setValueAtTime(1,t0+n-1);bus.gain.linearRampToValueAtTime(0,t0+n-.05);
  var vs=c.captureStream(30),mr=new MediaRecorder(new MediaStream(vs.getVideoTracks().concat(sd.stream.getAudioTracks())),{mimeType:T,videoBitsPerSecond:9e6,audioBitsPerSecond:192000}),ch=[],me=cd,job;
  mr.ondataavailable=function(e){if(e.data.size)ch.push(e.data);};
  mr.onstop=function(){
    vs.getTracks().forEach(function(x){x.stop();});try{d.end.disconnect(sd);bus.disconnect();}catch(e){}
    if(cd!==me)return;if(!job.bad&&ch.length){var mp=/mp4/.test(T);so=st;me.file=new File(ch,(me.s.name.replace(/[^\w\- ]+/g,'').trim().replace(/ +/g,'_')||'Keyform')+'_card.'+(mp?'mp4':'webm'),{type:mp?'video/mp4':'video/webm'});}
    $('cP').style.transform='scaleX(0)';me.t0=performance.now();cardUi();};
  job=cd.rec={mr:mr,t0:t0,len:n};cd.file=null;mr.start(1000);cardUi();
}
function cardStop(why){var j=cd.rec;if(!j)return;cd.rec=null;j.bad=!!why;voices.forEach(function(v){try{v.stop();}catch(e){}});voices=[];if(j.mr.state!=='inactive')j.mr.stop();if(why)toast(why);}
$('cGo').onclick=function(){if(cd.rec)cardStop('Recording cancelled');else if(cd.file)sheet(cd.file);else cardRec();cd&&cardUi();};
$('cSave').onclick=function(){dl(cd.file);};
$('cImg').onclick=function(){var n=cd.s.name.replace(/[^\w\- ]+/g,'').trim().replace(/ +/g,'_')||'Keyform';$('cardC').toBlob(function(b){sheet(new File([b],n+'_card.png',{type:'image/png'}));},'image/png');};
$('cSize').onclick=function(e){if(!e.target.dataset.v||cd.rec)return;cf.tall=+e.target.dataset.v;cd.file=null;cardUi();};
$('cForm').onclick=function(e){if(!e.target.dataset.v||cd.rec)return;cf.form=e.target.dataset.v;cd.file=null;cardUi();};
$('cX').onclick=function(){$('cardD').close();};$('cardD').onclose=function(){if(cd&&cd.rec)cardStop('Recording cancelled');cd=null;ui();};
$('sCard').onclick=function(){$('dlg').close();card(so);};

/* ---------- controls ---------- */
$('go').onclick=function(){A.on?stop():start();};
$('tabs').onclick=function(e){var m=e.target.dataset.m;if(!m||m===st.mode)return;A.on&&stop();stopSound();A.err='';st.mode=m;save();ui();};
$('tC').onclick=function(e){var b=e.target.closest('button');if(!b)return;var o=list()[+b.dataset.i];pick={pc:o.pc,minor:o.minor};if(drone){droneOff();droneOn(curKey());}ui();};
$('scale').onclick=function(e){if(e.target.dataset.n)ping([60+ +e.target.dataset.n+en.off]);ui();};
$('chords').onclick=function(e){var b=e.target.closest('button');if(b)ping(b.dataset.m.split(',').map(function(x){return+x+en.off;}));ui();};
$('drone').onclick=function(){if(drone)droneOff();else droneOn(curKey());ui();};
$('nC').onclick=function(e){var b=e.target.closest('button');if(b)ping([+b.dataset.m]);ui();};
['click','grid','snap'].forEach(function(k){$(k).onclick=function(e){if(!e.target.dataset.v)return;st[k]=+e.target.dataset.v;pl&&stopSound();save();ui();};});
SH.forEach(function(n,i){$('kRoot').add(new Option(n,i));});Object.keys(MN).forEach(function(k){$('kScale').add(new Option(MN[k],k));});
$('kRoot').onchange=function(){st.root=+this.value;save();ui();};$('kScale').onchange=function(){st.scale=this.value;save();ui();};
function setBpm(v){if(!(v>=40&&v<=240))return;if(pl)stopSound();v=Math.round(v*10)/10;if(take&&st.fit&&v!==st.bpm)stretch(st.bpm/v);st.bpm=v;save();ui();}
$('bpm').oninput=function(){setBpm(parseFloat(this.value.replace(',','.')));};$('bpm').onblur=ui;
document.querySelector('.bpm').onclick=function(e){if(e.target.dataset.d)setBpm(Math.max(40,Math.min(240,Math.round(st.bpm)+ +e.target.dataset.d)));};
$('play').onclick=play;
['ch','bass','arp','stab'].forEach(function(k){$(k).onclick=function(e){
  var v=e.target.dataset.v;if(!v||!take)return;v=+v;var sd={ch:'sc',bass:'sb',arp:'sa'}[k],was=pl&&pl.id===st.cur;
  if(sd&&v&&v===st[k])st[sd]=(st[sd]+1)%60;else{st[k]=v;if(sd)st[sd]=0;}
  if(v&&!st.fit){ // sung freely: move it onto the project tempo so the parts lock in
    mark();stretch(ARR.tempo(take,st.bpm)/st.bpm);st.fit=1;if(!st.grid)st.grid=16;toast('Melody fitted to '+st.bpm+' BPM and the 1/16 grid');}
  stopSound();save();if(v||was)begin(st,st.cur);ui();};});
$('loopB').onclick=function(){st.loop=st.loop?0:1;var was=pl;stopSound();save();if(was)begin(st,st.cur);ui();};
$('clock').onclick=function(e){if(!e.target.dataset.v)return;stopSound();st.clock=+e.target.dataset.v;save();ui();};
$('dup').onclick=function(){var o=idea(st.cur);if(!o)return;save();openIdea(copyIdea(o));libSave();toast('You are editing '+idea(st.cur).name);};
$('midC').onclick=midiOn;$('midO').onchange=function(){stopSound();st.out=this.value;save();ui();};
document.querySelectorAll('#chn select').forEach(function(s,i){for(var c=1;c<17;c++)s.add(new Option(c,c));s.onchange=function(){stopSound();st.chn[i]=+s.value;save();ui();};});
$('undo').onclick=function(){if(undo.length){stopSound();var u=JSON.parse(undo.pop());take=u.t;contour=u.c;st.fit=u.f;st.bpm=u.b;sel=-1;save();ui();}};
function del(){if(sel<0||!take)return;mark();take.splice(sel,1);sel=-1;save();ui();}
$('del').onclick=del;
function oct(d){if(!take||take.some(function(n){return n.m+d<12||n.m+d>115;}))return;mark();take.forEach(function(n){n.m+=d;});contour=contour.map(function(q){return[q[0],q[1]?q[1]+d:0];});save();ui();}
$('octD').onclick=function(){oct(-12);};$('octU').onclick=function(){oct(12);};
addEventListener('keydown',function(e){
  if(/INPUT|SELECT/.test(e.target.tagName)||$('dlg').open||cd)return;
  if(st.mode==='lib')return;
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();rolling()?play():$('go').click();}
  else if((e.key==='Backspace'||e.key==='Delete')&&st.mode==='hum')del();
  else if((e.metaKey||e.ctrlKey)&&e.key==='z'&&st.mode==='hum'){e.preventDefault();$('undo').click();}
});
document.addEventListener('visibilitychange',function(){if(document.hidden){if(cd&&cd.rec)cardStop('Recording stopped because the app was hidden. Try again');stop();if(!(pl&&pl.mid))stopSound();ui();}});
function fromHash(){var m=location.hash.match(/^#m=([\w-]+)(?:&a=([\d.]+))?/);if(!m)return false;var t=D.unpack(m[1]);if(!t){toast('This link is damaged');return false;}
  A.on&&stop();st.mode='hum';st.bpm=t.bpm;st.grid=0;st.snap=0;contour=[];fixKey=null;setTake(t.notes,!!m[2]);
  if(m[2]){var q=m[2].split('.').map(Number),sc=Object.keys(MN)[q[8]];if(q.length===9&&sc&&q[7]<12){st.ch=Math.min(4,q[0]);st.stab=q[1]?1:0;st.bass=Math.min(3,q[2]);st.arp=Math.min(3,q[3]);st.sc=q[4];st.sb=q[5];st.sa=q[6];st.root=q[7];st.scale=sc;save();ui();}}history.replaceState(null,'',location.pathname+location.search);toast('Melody opened. Play it or save as MIDI');return true;}
addEventListener('hashchange',fromHash);
Forms.init($('cv'));
var old=st.take;st.take=null;
if(!fromHash()){var co=idea(st.cur);if(co&&co.take){take=co.take;contour=openC(co.cv);}
  else if(Array.isArray(old)&&old.length){take=old;st.fit=0;st.cur=addIdea({t:'hum',name:'Idea '+(++st.n)}).id;save();}else st.cur=null;}
shown=st.mode;ui();requestAnimationFrame(loop);
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(function(){});
})();
