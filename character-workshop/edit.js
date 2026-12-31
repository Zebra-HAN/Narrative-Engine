async function startEdit(x,n){
await bounds(x);const source=await loadImage(getURL(x));active=x.id;
root.innerHTML='<div class="editor"><div class="etop"><div class="row">'+b('leave','','close','round','조형실 닫기')+'<span class="etitle">조형 작업실</span></div><h2>'+esc(x.name)+'</h2><div class="row">'+b('original','','eye','etof round out','편집 전 보기')+b('save','시안 저장','save','gilt')+'</div></div><div class="stage paper"><canvas id="art"></canvas><div class="float left">'+b('focus:0','전신')+b('focus:1','얼굴')+(x.rects[4]?b('focus:4','전완'):'')+'</div><div class="float right">'+b('plus','','add','','확대')+b('minus','','minus','','축소')+b('focus:0','','fit','','화면 맞춤')+'</div><div id="ring"></div><div id="tip">바꾸고 싶은 선을 살짝 당겨 봐</div></div><div class="ebot"><div class="row">'+b('drag','당기기','brush','on')+b('pan','이동','move')+b('mirror','대칭','sym')+b('reset','초기화')+'</div><label>범위<input type="range" min="2" max="20" step="1" value="8" id="radius"><span id="rv">8%</span></label><div class="row">'+b('undo','','undo','round','실행 취소')+b('redo','','redo','round','다시 실행')+b('download','','down','round','PNG로 저장')+'</div></div></div>';
let c=$('#art'),g=c.getContext('2d',{willReadFrequently:true}),s=$('.stage'),w=c.width=source.width,h=c.height=source.height;
g.drawImage(source,0,0);
let orig=g.getImageData(0,0,w,h);
ed={x,c,g,s,w,h,orig,cur:orig,steps:[],future:[],pan:false,mirror:false,show:false,points:new Map(),focus:n,scale:1};focusAt(n);syncEd();
s.onpointerdown=begin;s.onpointermove=moving;s.onpointerup=e=>end(e,false);s.onpointercancel=e=>end(e,true);s.onlostpointercapture=e=>{if(ed?.points.has(e.pointerId))end(e,true)};
s.onpointerleave=()=>{if(ed&&!ed.gesture)$('#ring').style.display='none'};
s.onwheel=e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.002),loc(e))};
$('#radius').oninput=e=>{$('#rv').textContent=e.target.value+'%';let p={x:s.clientWidth/2,y:s.clientHeight/2};ring(p);clearTimeout(ed.rt);ed.rt=setTimeout(()=>{if(ed&&!ed.gesture)$('#ring').style.display='none'},750)};
ed.resize=new ResizeObserver(()=>{if(ed&&!ed.gesture)focusAt(ed.focus)});ed.resize.observe(s)}
function place(){let {c,X,Y,scale}=ed;c.style.transform='translate('+X+'px,'+Y+'px) scale('+scale+')';$('#ring').style.display='none'}
function focusAt(n){let a=ed,r=a.x.rects[n]||a.x.rects[0],sw=a.s.clientWidth,sh=a.s.clientHeight,p=n?.59:.92;a.scale=Math.min(sw*p/r[2],sh*(n?.72:.91)/r[3]);a.X=sw/2-(r[0]+r[2]/2)*a.scale;a.Y=sh/2-(r[1]+r[3]/2)*a.scale;a.focus=n;place();document.querySelectorAll('.float.left button').forEach(t=>t.classList.toggle('on',t.dataset.a==='focus:'+n));$('#radius').value=n===4?6:n?4:8;$('#rv').textContent=$('#radius').value+'%'}
function zoom(f,p){let a=ed;p=p||{x:a.s.clientWidth/2,y:a.s.clientHeight/2};let z=Math.min(24,Math.max(.12,a.scale*f))/a.scale;a.X=p.x+(a.X-p.x)*z;a.Y=p.y+(a.Y-p.y)*z;a.scale*=z;place()}
function loc(e){let r=ed.s.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}
function rad(){return Math.max(4,ed.x.rects[0][3]*Number($('#radius').value)/100)}
function ring(p){let r=$('#ring');Object.assign(r.style,{display:ed.pan||ed.show?'none':'block',left:p.x+'px',top:p.y+'px',width:rad()*ed.scale*2+'px',height:rad()*ed.scale*2+'px'})}
function pinch(){let [p,q]=ed.points.values();return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,d:Math.max(1,Math.hypot(q.x-p.x,q.y-p.y))}}
function begin(e){if(e.target.closest('button')||e.button!==0||(e.pointerType==='touch'&&e.clientX<=24&&!ed.points.size))return;e.preventDefault();let a=ed,p=loc(e);a.s.setPointerCapture(e.pointerId);a.points.set(e.pointerId,p);$('#tip').hidden=true;
if(a.points.size>1){a.g.putImageData(a.show?a.orig:a.cur,0,0);a.gesture={type:'pinch',p:pinch()};$('#ring').style.display='none';return}
let type=a.pan||a.show?'pan':'warp';a.gesture={type,p,X:a.X,Y:a.Y,x:(p.x-a.X)/a.scale,y:(p.y-a.Y)/a.scale,r:rad(),mir:a.mirror};ring(p)}
function moving(e){let a=ed,t=a.gesture,p=loc(e);if(!a.points.has(e.pointerId)){if(!t&&e.pointerType==='mouse'&&!e.target.closest('button'))ring(p);return}
a.points.set(e.pointerId,p);if(!t)return;
if(t.type==='pinch'&&a.points.size>=2){let q=pinch();zoom(q.d/t.p.d,t.p);a.X+=q.x-t.p.x;a.Y+=q.y-t.p.y;t.p=q;place();return}
if(t.type==='pan'){a.X=t.X+p.x-t.p.x;a.Y=t.Y+p.y-t.p.y;place();return}
if(t.type!=='warp')return;ring(p);let u=(p.x-t.p.x)/a.scale,v=(p.y-t.p.y)/a.scale,k=Math.max(1,Math.hypot(u,v)/(t.r*.57));t.dx=u/k;t.dy=v/k;
if(!a.raf)a.raf=requestAnimationFrame(()=>{a.raf=null;if(ed===a&&a.gesture===t)drawWarp(t)})}
// Each gesture samples an unchanged image. A taper around the brush protects nearby lines.
function patch(src,dst,cx,cy,r,dx,dy){
let {w,h}=ed,x0=Math.max(0,Math.floor(cx+dx-r)),x1=Math.min(w,Math.ceil(cx+dx+r)),y0=Math.max(0,Math.floor(cy+dy-r)),y1=Math.min(h,Math.ceil(cy+dy+r));
for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
let a=x-cx-dx,b=y-cy-dy,k=1-(a*a+b*b)/(r*r);
if(k<=0)continue;k*=k;
let u=Math.min(w-1,Math.max(0,x-dx*k)),v=Math.min(h-1,Math.max(0,y-dy*k)),i=Math.floor(u),j=Math.floor(v),fu=u-i,fv=v-j;
let m=(j*w+i)*4,n=m+(i<w-1?4:0),d=j<h-1?4*w:0,o=(y*w+x)*4;
for(let c=0;c<3;c++)dst[o+c]=((1-fu)*src[m+c]+fu*src[n+c])*(1-fv)+((1-fu)*src[m+d+c]+fu*src[n+d+c])*fv
}}
function drawWarp(t){let {cur,g,w,x}=ed;if(!t.out)t.out=new ImageData(new Uint8ClampedArray(cur.data),cur.width,cur.height);else t.out.data.set(cur.data);
patch(cur.data,t.out.data,t.x,t.y,t.r,t.dx,t.dy);
if(t.mir&&Math.abs(t.x-x.axis*w)>t.r*.45)patch(cur.data,t.out.data,2*x.axis*w-t.x,t.y,t.r,-t.dx,t.dy);
g.putImageData(t.out,0,0)}
function end(e,cancel){let a=ed,t=a.gesture;if(!a.points.has(e.pointerId))return;a.points.delete(e.pointerId);cancelAnimationFrame(a.raf);a.raf=null;
if(t?.type==='warp'){if(!cancel&&Math.hypot(t.dx,t.dy)>.3){drawWarp(t);remember(t.out)}else a.g.putImageData(a.cur,0,0)}
a.gesture=null;$('#ring').style.display='none'}
function remember(out){let a=ed;a.steps.push(a.cur);if(a.steps.length>Math.min(24,Math.max(3,Math.floor(36000000/a.cur.data.length))))a.steps.shift();a.cur=out;a.future=[];syncEd()}
function syncEd(){let a=ed;a.g.putImageData(a.show?a.orig:a.cur,0,0);for(let [k,on] of Object.entries({mirror:a.mirror,pan:a.pan,drag:!a.pan,original:a.show})){let z=$('[data-a="'+k+'"]');z.classList.toggle('on',on);z.setAttribute('aria-pressed',String(on))}
a.s.style.cursor=a.pan?'grab':'crosshair';$('[data-a=undo]').disabled=!a.steps.length;$('[data-a=redo]').disabled=!a.future.length}
function finish(){ed.resize.disconnect();clearTimeout(ed.rt);cancelAnimationFrame(ed.raf);ed=null;dlg.close()}
function editorAction(k,arg){let a=ed;if(!a||a.gesture)return;
if(k==='leave'&&a.cur!==a.orig){modal('조형을 마칠까?','<p>저장하지 않은 변형이 있어.</p><div class="actions">'+b('exit','저장 없이 닫기','','out')+b('save','시안 저장','','gilt')+'</div>');return}
if(k==='leave'||k==='exit'){finish();render();return}
if(k==='original'){a.show=!a.show;$('#tip').hidden=!a.show;$('#tip').textContent='편집 전 모습 · 눈 버튼을 눌러 돌아가기';syncEd();return}
if(a.show){a.show=false;$('#tip').hidden=true;syncEd()}
if(k==='focus')focusAt(+arg);
if(k==='plus'||k==='minus')zoom(k==='plus'?1.3:1/1.3);
if(k==='mirror')a.mirror=!a.mirror;
if(k==='drag'||k==='pan')a.pan=k==='pan';
if(k==='undo'&&a.steps.length){a.future.push(a.cur);a.cur=a.steps.pop()}
if(k==='redo'&&a.future.length){a.steps.push(a.cur);a.cur=a.future.pop()}
if(k==='reset'&&a.cur!==a.orig)remember(a.orig);
if(k==='download'){let l=document.createElement('a');l.download=a.x.name+'.png';l.href=a.c.toDataURL('image/png');l.click()}
if(k==='save'){modal('새 시안 저장',fields({...a.x,name:a.x.name+' 시안'})+'<p class="muted">원본을 유지하고 현재 모습을 이 브라우저에 별도 그림으로 보관해.</p><div class="actions">'+b('close','취소','','out')+b('commit','저장','save','gilt')+'</div>');return}
if(k==='commit'){let src=a.c.toDataURL('image/png'),newArt={...a.x,...data(),parent:a.x.id,id:uid(),measured:true,rects:newBounds(a.cur,a.x.rects),src,time:Date.now()};finish();storeArt(newArt);return}syncEd()}
window.addEventListener('keydown',e=>{if(!ed||dlg.open)return;if(e.key==='Escape')editorAction('leave');if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();editorAction(e.shiftKey?'redo':'undo')}})
