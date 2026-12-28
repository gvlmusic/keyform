/* Keyform card — one frame of the shareable clip. Units: 360 wide, scaled to 1080 px */
(function(root){
'use strict';
var AC='#6FF0DC',SH=DSP.SH,mod=DSP.mod;
/* s: name,root,mode,modeName,scale[],bpm,code,parts[[kind,notes]],chords[],len,tall  t: seconds, loops over len */
function frame(c,k,form,s,t){
  var W=360,H=s.tall?640:450,L=20,R=340,top=s.tall?84:20,bot=H-(s.tall?112:20),on=t>=0,p=on?t%s.len:-1,vals=new Float64Array(12),bands=new Float32Array(64),lev=0,mel=0,hit=0,i;
  s.parts.forEach(function(q){q[1].forEach(function(n){
    if(p<n.s||p>n.e+.25)return;var a=p-n.s,v=Math.exp(-a*(q[0]==='chords'?.5:q[0]==='melody'?1:4))*(p>n.e?1-(p-n.e)/.25:1)*(q[0]==='melody'?1:q[0]==='bass'?.75:.6);
    vals[mod(n.m)]=Math.max(vals[mod(n.m)],v);lev=Math.max(lev,v);hit=Math.max(hit,Math.exp(-a*9)*v);if(q[0]==='melody'&&p<=n.e)mel=n.m;
    var x=(n.m-36)/48*63;for(i=Math.max(0,x-4|0);i<Math.min(64,x+5);i++)bands[i]=Math.max(bands[i],Math.exp(-(i-x)*(i-x)/3)*v*1.5);});});
  for(i=0;i<12;i++)vals[i]=Math.max(vals[i],s.scale.indexOf(i)>=0?.3:.06);
  c.setTransform(k,0,0,k,0,0);c.fillStyle='#000';c.fillRect(0,0,W,H);
  c.fillStyle='rgba(255,255,255,.2)';for(var y=H/2%20;y<H;y+=20)for(var x=10;x<W;x+=20)if(y<top||y>bot||x<L||x>R)c.fillRect(x-.5,y-.5,1,1);
  function line(x,y,w,h){c.fillStyle='#4a4a4a';c.fillRect(x,y,w,h);}
  function text(z,x,y,size,w,col,al){c.font=w+' '+size+'px Jost,Futura,sans-serif';c.textAlign=al||'left';c.textBaseline='alphabetic';c.fillStyle=col;c.fillText(z,x,y);return c.measureText(z).width;}
  var rollH=s.tall?84:70,y1=top+34,y3=bot-rollH,y2=y3-78,fh=y2-y1;
  c.save();c.beginPath();c.rect(L,y1,R-L,fh);c.clip();c.translate(L,y1);
  Forms.paint(c,R-L,fh,form,{vals:vals,scale:s.scale,root:s.root,found:true,level:lev*.7,cents:hit*32,rec:true,bands:bands,pitch:mel},Math.max(0,t));c.restore();
  line(L,top,R-L,1);line(L,y1,R-L,1);line(L,y2,R-L,1);line(L,y3,R-L,1);line(L,bot,R-L+1,1);line(L,top,1,bot-top);line(R,top,1,bot-top);
  var nm=s.name;c.font='600 15px Jost,Futura,sans-serif';while(nm.length>2&&c.measureText(nm).width>218)nm=nm.slice(0,-2)+'…';
  text(nm,L+12,top+22,15,600,'#fff');text('Keyform',R-12,top+22,13,500,'#9b9b9b','right');
  var w=text(SH[s.root],L+10,y2+61,68,500,AC);text(s.modeName,L+18+w,y2+61,18,400,'#fff');
  var fx=232,ch='';s.chords.forEach(function(q){if(p>=q.s&&p<q.e)ch=q.name;});line(fx,y2,1,78);line(fx,y2+39,R-fx,1);
  text(s.bpm?s.bpm+' BPM':s.code,fx+12,y2+26,17,500,'#fff');text(ch||(s.bpm?s.code:'Camelot'),fx+12,y2+65,17,500,ch?AC:'#fff');
  var lo=127,hi=0;s.parts.forEach(function(q){q[1].forEach(function(n){lo=Math.min(lo,n.m);hi=Math.max(hi,n.m);});});var N=Math.max(10,hi-lo+1),rh=(rollH-20)/N,pw=R-L-20;
  s.parts.slice().reverse().forEach(function(q){q[1].forEach(function(n){var act=p>=n.s&&p<n.e,m=q[0]==='melody';c.fillStyle=act?AC:m?'#fff':'rgba(255,255,255,.38)';
    var b=m?Math.max(3,Math.min(7,rh*1.3)):Math.max(1.5,Math.min(3,rh*.7));c.fillRect(L+10+n.s/s.len*pw,y3+10+(hi-n.m+(N-(hi-lo+1))/2+.5)*rh-b/2,Math.max(1.5,(n.e-n.s)/s.len*pw-1),b);});});
  if(on){c.fillStyle=AC;c.fillRect(L+10+p/s.len*pw,y3+4,1.2,rollH-8);}
}
root.CARD={frame:frame};
})(window);
