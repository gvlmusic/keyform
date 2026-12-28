/* Keyform visuals: one wireframe form per mode, every line is driven by the sound */
(function(root){
'use strict';
var AC='111,240,220',cv,g,W=0,H=0,DPR=1,B=[],still=matchMedia('(prefers-reduced-motion:reduce)').matches;
var mod=DSP.mod,SH=DSP.SH;
for(var i=0;i<20;i++)B.push([]);
// line segments are batched by brightness: 0–9 white, 10–19 accent
function seg(x,y,u,v,a,ac){if(a<=.03)return;var k=Math.min(9,a*10|0)+(ac?10:0);B[k].push(x,y,u,v);}
function flush(w){
  for(var k=0;k<20;k++){var b=B[k];if(!b.length)continue;
    g.strokeStyle='rgba('+(k>9?AC:'255,255,255')+','+((k%10+1)/10)+')';g.lineWidth=(w||1)*(k>9?1.5:1);
    g.beginPath();for(var i=0;i<b.length;i+=4){g.moveTo(b[i],b[i+1]);g.lineTo(b[i+2],b[i+3]);}g.stroke();b.length=0;}
}
function dot(x,y,r,a,ac){g.fillStyle='rgba('+(ac?AC:'255,255,255')+','+a+')';g.beginPath();g.arc(x,y,r,0,7);g.fill();}
var spin=0,tilt=-.35,vs=0;
function P(p,s){
  var c=Math.cos(spin),n=Math.sin(spin),x=p[0]*c+p[2]*n,z=p[2]*c-p[0]*n,ct=Math.cos(tilt),st=Math.sin(tilt),y=p[1]*ct-z*st;z=z*ct+p[1]*st;
  var k=3.4/(3.4-z);return[W/2+x*s*k,H*.48-y*s*k,z];
}
function norm(v){var l=Math.hypot(v[0],v[1],v[2])||1;return[v[0]/l,v[1]/l,v[2]/l];}
var rs=7;function rnd(){return(rs=rs*16807%2147483647)/2147483647;}

/* TRACK — 12 notes sit on the 12 corners of an icosahedron, in fifths, so a scale is one connected shape */
var V=[],E=[],order=[],node=[],sat=[];
(function(){
  var f=(1+Math.sqrt(5))/2,a,b;
  [[0,1,f],[1,f,0],[f,0,1]].forEach(function(p,q){[1,-1].forEach(function(s){[1,-1].forEach(function(t){
    var v=q===0?[0,s,t*f]:q===1?[s,t*f,0]:[s*f,0,t];V.push(norm(v));});});});
  function adj(a,b){return a!==b&&Math.hypot(V[a][0]-V[b][0],V[a][1]-V[b][1],V[a][2]-V[b][2])<1.1;}
  for(a=0;a<12;a++)for(b=a+1;b<12;b++)if(adj(a,b))E.push([a,b]);
  (function walk(path){if(path.length===12)return adj(path[11],path[0])?(order=path,true):false;
    for(var n=0;n<12;n++)if(path.indexOf(n)<0&&adj(path[path.length-1],n)&&walk(path.concat(n)))return true;return false;})([0]);
  for(a=0;a<12;a++)node[a*7%12]=V[order[a]];
  for(a=0;a<12;a++){sat[a]=[];for(b=0;b<15;b++){var v=node[a];sat[a].push({d:norm([v[0]+(rnd()-.5)*1.05,v[1]+(rnd()-.5)*1.05,v[2]+(rnd()-.5)*1.05]),k:.45+rnd()*.6,l:rnd()*11|0,r:.7+rnd()*1.1});}}
})();
var hist=[],e=new Float64Array(12);
function drawTrack(S,t,sc){
  var i,j,R=Math.min(W*.4,H*.41)*sc,lit=S.scale||[];
  for(i=0;i<12;i++){var want=S.vals?S.vals[i]:.18+.06*Math.sin(t*.9+i*1.7);e[i]+=(want-e[i])*.14;}
  hist.unshift(Array.from(e));if(hist.length>14)hist.pop();
  var O=P([0,0,0],R),tip=[];
  for(i=0;i<12;i++){
    var inS=lit.indexOf(i)>=0,ac=S.found&&i===S.root;
    for(j=0;j<sat[i].length;j++){
      var s=sat[i][j],h=hist[Math.min(hist.length-1,s.l)][i],len=(.5+.62*h)*s.k+S.level*.12*s.k,q=P([s.d[0]*len,s.d[1]*len,s.d[2]*len],R),dp=.55+.45*q[2];
      seg(O[0],O[1],q[0],q[1],(.1+.4*h)*dp,ac);
      s.x=q[0];s.y=q[1];dot(q[0],q[1],s.r*(.6+.8*h),Math.max(.12,(.3+.7*h)*dp),ac);
      if(j%3===0){var o=sat[(i+7)%12][j];if(o.x)seg(q[0],q[1],o.x,o.y,.1*dp);}
    }
    var l=.5+.62*e[i];tip[i]=P([node[i][0]*l,node[i][1]*l,node[i][2]*l],R);
    seg(O[0],O[1],tip[i][0],tip[i][1],(.25+.7*e[i])*(.6+.4*tip[i][2]),ac);
  }
  E.forEach(function(d){var a=order.indexOf(d[0])*7%12,b=order.indexOf(d[1])*7%12,on=S.found&&lit.indexOf(a)>=0&&lit.indexOf(b)>=0;
    var z=(tip[a][2]+tip[b][2])/2;if(on)seg(tip[a][0],tip[a][1],tip[b][0],tip[b][1],.65+.3*z,1);else if(!S.found)seg(tip[a][0],tip[a][1],tip[b][0],tip[b][1],.13+.08*z);});
  flush();
  g.textAlign='center';g.textBaseline='middle';
  for(i=0;i<12;i++){var p=tip[i],d=.6+.4*p[2],r=S.found&&i===S.root;
    dot(p[0],p[1],(2.4+4.5*e[i])*(.8+.3*p[2])*(r?1.4:1),d,r);
    var dx=p[0]-W/2,dy=p[1]-H*.48,m=Math.hypot(dx,dy)||1,x=p[0]+dx/m*17,y=p[1]+dy/m*15;
    g.font=(r?'600 19px':'500 14px')+' Jost,sans-serif';g.lineWidth=4;g.strokeStyle='rgba(0,0,0,.8)';g.strokeText(SH[i],x,y);
    g.fillStyle=r?'rgb('+AC+')':'rgba(255,255,255,'+Math.max(.1,(p[2]<-.15?.22:1)*d*(.5+.6*e[i]))+')';g.fillText(SH[i],x,y);}
}

/* NOTE — a torus: bulges are the 12 notes, the warp is how far the pitch is from the grid */
var dt=0;
function drawNote(S,t,sc){
  var i,j,U=48,N=14,R=Math.min(W*.3,H*.36)*sc,want=S.cents==null?.32+.1*Math.sin(t*.7):(Math.abs(S.cents)<=5?0:S.cents/50);
  dt+=(want-dt)*.09;
  for(i=0;i<12;i++)e[i]+=((S.vals?S.vals[i]:.15)-e[i])*.12;
  var G=[],w=Math.abs(dt);
  for(i=0;i<U;i++){
    var u=i/U*2*Math.PI,f=i/U*12,a=f|0,c=f-a,s=.5-.5*Math.cos(Math.PI*c),en=e[a%12]*(1-s)+e[(a+1)%12]*s;G[i]=[];
    for(j=0;j<N;j++){
      var v=j/N*2*Math.PI,r=(.22+.2*en+S.level*.05)*(1+w*.55*Math.sin(3*v+2*u+t*1.6)),q=1+w*.16*Math.sin(3*u-t),
        h=r*Math.sin(v)+dt*.55*Math.sin(2*u+t*.8);
      G[i][j]=P([Math.cos(u)*(q+r*Math.cos(v)),h,Math.sin(u)*(q+r*Math.cos(v))],R);
    }
  }
  for(i=0;i<U;i++){var hot=S.found&&(Math.round(i/4)%12)===S.root;
    for(j=0;j<N;j++){var p=G[i][j],a1=G[(i+1)%U][j],b1=G[i][(j+1)%N],z=.42+.4*p[2];
      seg(p[0],p[1],b1[0],b1[1],hot?.95:z*.95,S.found);seg(p[0],p[1],a1[0],a1[1],z*.6,S.found);}}
  flush();
}

/* HUM — terrain: pitch runs left to right, time runs away from you */
var RN=30,CN=64,T=[],tl=0;for(i=0;i<RN;i++)T.push(new Float32Array(CN));
function drawHum(S,t,sc){
  if(t-tl>.055||t<tl){tl=t;var r=T.pop();
    for(var c=0;c<CN;c++){var x=c/(CN-1),v=0;
      if(S.rec){if(S.bands)v=S.bands[c]*.45;if(S.pitch){var d=(x-(S.pitch-36)/48)*17;v+=Math.exp(-d*d)*(.5+S.level*.6);}}
      else v=.09+.08*Math.sin(x*9+t*.8)*Math.sin(x*4-t*.5);
      r[c]=v;}
    T.unshift(r);}
  var X=[],Y=[];
  for(var k=RN-1;k>=0;k--){
    var z=k/(RN-1),f=1/(1+z*1.25),w=W*.94*f,y=H*(.3+.57*(f-.444)/.556),h=H*.24*f*sc,row=T[k],xs=[],ys=[];
    for(c=0;c<CN;c++){xs.push(W/2+(c/(CN-1)-.5)*w);ys.push(y-row[c]*h*Math.sin(Math.PI*Math.min(1,c/5+.0)*.5)*Math.min(1,(CN-1-c)/5));}
    g.beginPath();g.moveTo(xs[0],y+3);for(c=0;c<CN;c++)g.lineTo(xs[c],ys[c]);g.lineTo(xs[CN-1],y+3);g.closePath();g.fillStyle='#000';g.fill();
    for(c=1;c<CN;c++)seg(xs[c-1],ys[c-1],xs[c],ys[c],(.2+.55*(1-z)+row[c]*.5)*sc,k===0&&S.rec&&S.pitch);
    if(k<RN-1)for(c=0;c<CN;c+=3)seg(xs[c],ys[c],X[c],Y[c],.2*(1-z*.6)*sc);
    flush();X=xs;Y=ys;
  }
  if(S.rec&&S.pitch){var i2=Math.max(0,Math.min(CN-1,Math.round((S.pitch-36)/48*(CN-1))));dot(X[i2],Y[i2],6,1,1);}
}

function grid(S){ // reference dots: grow with the level around the centre
  var s=28,ox=(W/2)%s,oy=(H*.48)%s;
  for(var y=oy;y<H;y+=s)for(var x=ox;x<W;x+=s){var d=Math.hypot(x-W/2,y-H*.48)/Math.max(W,H),r=.55+S.level*2.2*Math.exp(-d*4);g.fillStyle='rgba(255,255,255,'+(.2+S.level*.4)+')';g.fillRect(x-r,y-r,r*2,r*2);}
}
var F={
  init:function(c){cv=c;g=c.getContext('2d');new ResizeObserver(F.size).observe(c);F.size();
    var px=null;c.addEventListener('pointerdown',function(ev){px=ev.clientX;});
    addEventListener('pointermove',function(ev){if(px===null||c.classList.contains('roll'))return;vs=(ev.clientX-px)*.006;spin+=vs;px=ev.clientX;});
    ['pointerup','pointercancel'].forEach(function(n){addEventListener(n,function(){px=null;});});},
  size:function(){var r=cv.getBoundingClientRect();DPR=Math.min(2,devicePixelRatio||1);W=r.width;H=r.height;cv.width=W*DPR;cv.height=H*DPR;},
  begin:function(){g.setTransform(DPR,0,0,DPR,0,0);g.clearRect(0,0,W,H);return{g:g,W:W,H:H};},
  draw:function(mode,S,t,sc){
    F.begin();vs*=.95;spin+=vs+(still?0:.0032);
    if(mode!=='hum')grid(S);
    (mode==='track'?drawTrack:mode==='note'?drawNote:drawHum)(S,t,sc);
  },
  // draw a form into any other canvas area (the share card)
  paint:function(c,w,h,mode,S,t){var a=g,b=W,d=H;g=c;W=w;H=h;spin+=.0055;if(mode!=='hum')grid(S);(mode==='track'?drawTrack:mode==='note'?drawNote:drawHum)(S,t,1);g=a;W=b;H=d;},
  dot:dot
};
root.Forms=F;
})(window);
