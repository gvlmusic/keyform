(function(){
'use strict';
var $=function(i){return document.getElementById(i);},D=DSP,SH=D.SH,mod=D.mod;
var st={mode:'track',bpm:120,click:0,grid:0,snap:0,root:9,scale:'minor',take:null};
try{var sv=JSON.parse(localStorage.getItem('keyform')||'null');if(sv)for(var k in sv)if(k in st)st[k]=sv[k];}catch(e){}
function save(){try{localStorage.setItem('keyform',JSON.stringify(st));}catch(e){}}
function txt(id,s){var el=typeof id==='string'?$(id):id;if(el.textContent!==s)el.textContent=s;}
function sgn(n){return(n>0?'+':n<0?'−':'')+Math.abs(n);}
function nm(m){return SH[mod(m)]+(Math.floor(m/12)-1);}
function hz(m){return 440*Math.pow(2,(m-69)/12);}
var MN={major:'major',minor:'minor',dorian:'Dorian',phrygian:'Phrygian',lydian:'Lydian',mixolydian:'Mixolydian'};
var tt;function toast(s){txt('toast',s);$('toast').hidden=false;clearTimeout(tt);tt=setTimeout(function(){$('toast').hidden=true;},3200);}

/* ---------- audio in ---------- */
var ctx=null,A={on:false,busy:false,level:0,t0:0,lastA:0,lastK:0,err:''},en=new D.Engine(),pick=null;
function audio(){if(!ctx)ctx=new(window.AudioContext||window.webkitAudioContext)();if(ctx.state!=='running')ctx.resume();return ctx;}
var WK='class R extends AudioWorkletProcessor{process(i){const c=i[0][0];if(c)this.port.postMessage([currentFrame,c.slice()]);return true}}registerProcessor("rec",R)';
function start(){
  if(A.on||A.busy)return;A.err='';stopSound();
  var md=navigator.mediaDevices;
  if(!md||!md.getUserMedia){A.err='The microphone needs a secure page (https)';ui();return;}
  try{audio();}catch(e){A.err='Audio is not supported in this browser';ui();return;}
  A.busy=true;session('play-and-record');if(st.mode==='track')pick=null;if(st.mode!=='hum')en.reset();ui();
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
function out(){audio();if(!master){master=ctx.createGain();master.gain.value=1;var c=ctx.createDynamicsCompressor();c.threshold.value=-9;c.knee.value=6;c.ratio.value=12;c.attack.value=.002;c.release.value=.12;master.connect(c);c.connect(ctx.destination);}if(!A.on&&!A.busy)session('playback');return master;}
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
var pl=null;
function stopSound(){droneOff();voices.forEach(function(v){try{v.stop();}catch(e){}});voices=[];if(pl){clearTimeout(pl.to);pl=null;}}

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
    setTake(r.notes);
  },30);
}
function guess(ns){var h=new Float64Array(12);ns.forEach(function(n){h[mod(n.m)]+=Math.min(1,n.e-n.s);});if(ns.length)h[mod(ns[ns.length-1].m)]+=.3;
  // few notes: a key that leaves sung notes outside its scale loses; first and last note hint at the root
  var tot=0,b=null;h.forEach(function(x){tot+=x;});
  D.estimate(h).forEach(function(o){var md=D.modeOf(o,h),s=D.SCALES[md],q=0;for(var i=0;i<12;i++)if(s.indexOf(mod(i-o.pc))<0)q+=h[i];
    var sc=o.r-1.6*q/(tot||1)+(ns.length&&mod(ns[0].m)===o.pc?.06:0);if(!b||sc>b.s)b={s:sc,pc:o.pc,scale:md};});
  return{pc:b.pc,scale:b.scale};}
function setTake(ns){
  take=ns;st.take=ns;undo=[];sel=-1;var tk=curKey();humKey=tk?{pc:tk.pc,scale:tk.mode,from:'the track'}:guess(ns);
  st.root=humKey.pc;st.scale=humKey.scale;
  save();ui();
}
// what is shown, played and exported: raw notes with grid and key applied
function view(){
  if(!take)return[];var q=st.grid?240/st.bpm/st.grid:0;
  return take.map(function(n){
    var s=n.s,e=n.e,m=n.m;
    if(q){s=Math.round(s/q)*q;e=Math.max(s+q,Math.round(e/q)*q);}
    if(st.snap&&!n.lk)m=D.snapPitch(m,st.root,st.scale);
    return{s:s,e:e,m:m,v:n.v};
  });
}
function clean(){ // for export: no overlaps of the same line
  var v=view().sort(function(a,b){return a.s-b.s;}),o=[];
  v.forEach(function(n){var p=o[o.length-1];if(p&&p.e>n.s){if(n.s-p.s<.02)return;p.e=n.s;}o.push(n);});return o;
}
function mark(){undo.push(JSON.stringify(take));if(undo.length>40)undo.shift();}
function play(){
  if(pl){stopSound();ui();return;}stopSound();
  var v=clean(),o=out(),t=ctx.currentTime+.08,end=0;v.forEach(function(n){end=Math.max(end,n.e);voices=voices.concat(voice(ctx,o,n.m,t+n.s,n.e-n.s,n.v));});
  pl={t:t,to:setTimeout(function(){pl=null;ui();},end*1000+300)};ui();
}

/* ---------- piano roll ---------- */
var R=null,drag=null,lastTap=0;
function rollGeo(W,H){
  if(drag&&R)return R;
  var v=view(),lo=127,hi=0,end=0;v.forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);end=Math.max(end,n.e);});
  if(!v.length){lo=57;hi=69;end=4;}
  lo-=2;hi+=2;while(hi-lo<13){hi++;if(hi-lo<13)lo--;}
  var bar=240/st.bpm;end=Math.max(bar,Math.ceil((end+.05)/(bar/4))*(bar/4));
  return R={x:36,w:W-48,y:8,h:(H-34)/(hi-lo+1),lo:lo,hi:hi,end:end};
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
  if(pl){var t=ctx.currentTime-pl.t;if(t>=0&&t<=G.end){g.fillStyle='#6FF0DC';g.fillRect(X(t)-1,G.y,2,N*G.h);}}
  g.globalAlpha=1;
}
function pos(ev){var r=$('cv').getBoundingClientRect();return{x:ev.clientX-r.left,y:ev.clientY-r.top};}
function rolling(){return st.mode==='hum'&&take&&!A.on&&!A.busy&&!thinking;}
$('cv').addEventListener('pointerdown',function(ev){
  if(!rolling()||!R)return;ev.preventDefault();
  var p=pos(ev),v=view(),best=-1,bd=1e9;
  v.forEach(function(n,i){var x0=R.x+n.s/R.end*R.w,x1=R.x+n.e/R.end*R.w,y=R.y+(R.hi-n.m+.5)*R.h,dx=Math.max(0,x0-p.x,p.x-x1),dy=Math.max(0,Math.abs(p.y-y)-R.h/2),d=dx+dy;if(d<bd){bd=d;best=i;}});
  if(bd>12)best=-1;
  var now=performance.now();
  if(best<0){
    if(now-lastTap<350){mark();var q=60/st.bpm/(st.grid===16?4:2),s=Math.max(0,Math.floor((p.x-R.x)/R.w*R.end/q)*q),m=Math.max(R.lo,Math.min(R.hi,R.hi-Math.floor((p.y-R.y)/R.h)));
      take.push({s:s,e:s+q,m:m,v:95,lk:1});sel=take.length-1;ping([m]);save();}
    else sel=-1;
    lastTap=now;ui();return;
  }
  sel=best;var n=v[best],x1=R.x+n.e/R.end*R.w;
  drag={p:p,n:n,ed:p.x>x1-Math.min(14,(n.e-n.s)/R.end*R.w*.35),b:JSON.stringify(take),mv:false,m:n.m};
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
  $('app').classList.toggle('found',f);
  document.querySelectorAll('#tabs button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m);});
  ['track','note','hum'].forEach(function(x){$('p-'+x).hidden=x!==m;});
  txt('sub',m==='track'?'Key of a track':m==='note'?'Note of a sample':'Voice to MIDI');
  go.classList.toggle('on',A.on);go.disabled=A.busy||thinking;
  $('prog').style.transform='scaleX('+(m==='track'&&A.on?Math.min(1,el/15):0)+')';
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
    ['click','grid','snap'].forEach(function(k){document.querySelectorAll('#'+k+' button').forEach(function(b){b.classList.toggle('on',+b.dataset.v===st[k]);b.disabled=A.on;});});
    if(document.activeElement!==$('bpm'))$('bpm').value=st.bpm;$('bpm').disabled=A.on;
    $('kRoot').value=st.root;$('kScale').value=st.scale;
    txt('keyL',humKey&&humKey.pc===st.root&&humKey.scale===st.scale?(humKey.from?'Key, taken from the track':'Key, guessed from your melody'):'Key');
  }
  if(m!=='hum')$('cv').classList.remove('roll');
  txt('st',A.err||(A.busy?'Waiting for the microphone':s));$('st').classList.toggle('err',!!A.err);
}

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
function fname(x){return'Keyform_'+SH[st.root].replace('#','s')+'_'+st.scale+'_'+st.bpm+'bpm.'+x;}
function midFile(){return new File([D.midiFile(clean(),st.bpm,'Keyform '+SH[st.root]+' '+MN[st.scale])],fname('mid'),{type:'audio/midi'});}
function dl(f){var a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=f.name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},20000);toast('Saved '+f.name);}
function sheet(f){
  if(navigator.canShare&&navigator.canShare({files:[f]}))navigator.share({files:[f]}).catch(function(e){if(e.name!=='AbortError')dl(f);});
  else dl(f);
}
function link(){return location.href.split('#')[0]+'#m='+D.pack(clean(),st.bpm);}
function web(){if(/^https?:/.test(location.protocol))return true;toast('Links work once the app is online, not from a file');return false;}
function wav(){
  var v=clean(),sr=44100,end=v.reduce(function(a,n){return Math.max(a,n.e);},0)+.5,o=new(window.OfflineAudioContext||window.webkitOfflineAudioContext)(1,Math.ceil(end*sr),sr);
  v.forEach(function(n){voice(o,o.destination,n.m,n.s,n.e-n.s,n.v);});
  return o.startRendering().then(function(b){
    var x=b.getChannelData(0),d=new DataView(new ArrayBuffer(44+x.length*2)),i;function S(p,s){for(var i=0;i<s.length;i++)d.setUint8(p+i,s.charCodeAt(i));}
    S(0,'RIFF');d.setUint32(4,36+x.length*2,true);S(8,'WAVEfmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,sr,true);d.setUint32(28,sr*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);S(36,'data');d.setUint32(40,x.length*2,true);
    var pk=.001,k;for(i=0;i<x.length;i++)pk=Math.max(pk,Math.abs(x[i]));k=.9/pk;
    for(i=0;i<x.length;i++)d.setInt16(44+i*2,x[i]*k*32767,true);
    return new File([d],fname('wav'),{type:'audio/wav'});});
}
var wavF=null;
$('share').onclick=function(){wavF=null;wav().then(function(f){wavF=f;});$('sMid').innerHTML=chromium?'Save MIDI, .mid<small>To your files, then drag into Ableton or attach in any chat</small>':'MIDI file, .mid<small>Send it to any app</small>';$('dlg').showModal();};
$('sMid').onclick=function(){var f=midFile();$('dlg').close();chromium?dl(f):sheet(f);};
$('sWav').onclick=function(){if(!wavF){toast('Rendering, try again in a second');return;}$('dlg').close();sheet(wavF);};
$('sTg').onclick=function(){if(!web())return;$('dlg').close();window.open('https://t.me/share/url?url='+encodeURIComponent(link())+'&text='+encodeURIComponent('Melody, '+SH[st.root]+' '+MN[st.scale]+', '+st.bpm+' BPM'),'_blank');};
$('sLink').onclick=function(){if(!web())return;$('dlg').close();var u=link();function cp(){navigator.clipboard.writeText(u).then(function(){toast('Link copied');},function(){prompt('Copy the link',u);});}
  if(navigator.share)navigator.share({title:'Keyform melody',url:u}).catch(function(e){if(e.name!=='AbortError')cp();});else cp();};
$('sX').onclick=function(){$('dlg').close();};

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
function setBpm(v){if(!(v>=40&&v<=240))return;if(pl)stopSound();st.bpm=Math.round(v*10)/10;save();ui();}
$('bpm').oninput=function(){setBpm(parseFloat(this.value.replace(',','.')));};$('bpm').onblur=ui;
document.querySelector('.bpm').onclick=function(e){if(e.target.dataset.d)setBpm(Math.max(40,Math.min(240,Math.round(st.bpm)+ +e.target.dataset.d)));};
$('play').onclick=play;
$('undo').onclick=function(){if(undo.length){take=st.take=JSON.parse(undo.pop());sel=-1;save();ui();}};
function del(){if(sel<0||!take)return;mark();take.splice(sel,1);sel=-1;save();ui();}
$('del').onclick=del;
function oct(d){if(!take||take.some(function(n){return n.m+d<12||n.m+d>115;}))return;mark();take.forEach(function(n){n.m+=d;});contour=contour.map(function(q){return[q[0],q[1]?q[1]+d:0];});save();ui();}
$('octD').onclick=function(){oct(-12);};$('octU').onclick=function(){oct(12);};
addEventListener('keydown',function(e){
  if(/INPUT|SELECT/.test(e.target.tagName)||$('dlg').open)return;
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();rolling()?play():$('go').click();}
  else if((e.key==='Backspace'||e.key==='Delete')&&st.mode==='hum')del();
  else if((e.metaKey||e.ctrlKey)&&e.key==='z'&&st.mode==='hum'){e.preventDefault();$('undo').click();}
});
document.addEventListener('visibilitychange',function(){if(document.hidden){stop();stopSound();ui();}});
function fromHash(){var m=location.hash.match(/^#m=([\w-]+)/);if(!m)return false;var t=D.unpack(m[1]);if(!t){toast('This link is damaged');return false;}
  A.on&&stop();st.mode='hum';st.bpm=t.bpm;st.grid=0;st.snap=0;contour=[];setTake(t.notes);history.replaceState(null,'',location.pathname+location.search);toast('Melody opened. Play it or save as MIDI');return true;}
addEventListener('hashchange',fromHash);
Forms.init($('cv'));
if(!fromHash()&&Array.isArray(st.take)&&st.take.length)take=st.take;
shown=st.mode;ui();requestAnimationFrame(loop);
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(function(){});
})();
