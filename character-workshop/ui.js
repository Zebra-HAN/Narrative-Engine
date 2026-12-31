const $=s=>document.querySelector(s), root=$('#root'),dlg=$('#dlg'), upload=$('#upload');
const icons={
book:'M12 6Q8 2 2 5v15q6-3 10 1 4-4 10-1V5q-6-3-10 1v15',
parts:'M12 2 2 7l10 5L22 7zM2 12l10 5 10-5M2 17l10 5 10-5',
pen:'m4 16 12-12q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4M4 16l4 4',
add:'M12 5v14M5 12h14', grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
star:'m12 2 3.1 6.25 6.9 1-5 4.87 1.2 6.88-6.2-3.25L5.8 21 7 14.12 2 9.25l6.9-1z',
copy:'M9 8h11v13H9zM5 16H3V3h11v2',cmp:'M3 4h6v16H3zM15 4h6v16h-6zM12 2v20',
close:'m6 6 12 12M18 6 6 18',filter:'M3 7h5m4 0h9M3 17h9m4 0h5M8 4h4v6H8zM12 14h4v6h-4z',
tag:'M3 4v8l9 9 9-9-9-9H3zM8 8h.1',
folder:'M3 5h7l2 2h9v13H3zM3 10h18', info:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5m0-9v.3',
undo:'m8 4-5 5 5 5M4 9h10a6 6 0 1 1 0 12h-2',
redo:'m16 4 5 5-5 5m4-5H10a6 6 0 1 0 0 12h2',eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
down:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',minus:'M5 12h14',move:'M3 12h18M12 3v18M9 6l3-3 3 3m-6 12 3 3 3-3M6 9l-3 3 3 3m12-6 3 3-3 3',
sym:'M12 2v20M8 5 2 18h6zM16 5l6 13h-6z',fit:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
save:'M4 3h13l4 4v14H3V3h1M7 3v6h9V3M7 21v-8h10v8',brush:'M8 16C7 10 18 1 21 3s-5 14-11 14M8 15c-6-1-3 5-6 6 5 0 9 0 8-5z',
};
const logo='<svg viewBox="0 0 48 52" fill="none" stroke="currentColor" stroke-linejoin="round"><path d="M24 2 45 25 24 50 3 25Z" opacity=".65"/><path d="M8 43Q22 22 40 7C29 7 19 12 17 21l-2 8 6-2-6 5 5 1C30 31 32 25 33 21l-5 1 7-5Z" fill="#f2cf89"/><path stroke="#0b1930" stroke-width="1.5" d="M13 37Q24 21 38 10"/><path fill="currentColor" d="m10 6 1 4 4 1-4 1-1 4-1-4-4-1 4-1ZM37 33l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/></svg>';
function ic(i){return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[i]+'"/></svg>'}
function esc(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function b(action,label,icon='',cls='',title=''){return '<button type="button" data-a="'+action+'" class="'+cls+'" '+(title?'title="'+esc(title)+'" aria-label="'+esc(title)+'"':'')+'>'+(icon?ic(icon):'')+label+'</button>'}
function msg(s){$('#toast').textContent=s;clearTimeout(msg.t);msg.t=setTimeout(()=>$('#toast').textContent='',2700)}
const parts=['얼굴','눈','헤어','전완','손'];
const base=[
{id:'luna',name:'루나',tags:['긴 다리','가는 체형'],src:'luna.webp',axis:.497,rects:[[36,49,244,723],[54,46,189,185],[108,130,100,40],[48,42,207,241],[30,333,75,126],[31,427,56,91]]},
{id:'bruno',name:'브루노',tags:['넓은 어깨','짧은 다리','굵은 전완'],src:'bruno.webp',axis:.495,rects:[[90,49,458,793],[183,42,267,284],[260,168,116,43],[195,40,230,183],[81,464,121,151],[108,578,103,132]]}
];
let items=base.slice(),db, filter='all',view=0,part=0,page=['gallery','parts','studio'].includes(location.hash.slice(1))?location.hash.slice(1):'gallery',active='bruno', compareIds=[], storage=true,tagList=[], prevPage='gallery', pending, pickTag;
let fav=new Set(),pics=new Map(),ed;
const lookup=id=>items.find(x=>x.id===id),uid=()=>crypto.randomUUID(), key='sculpt-atlas-2d', getURL=x=>x.preview||x.src;
function loadImage(src){if(!pics.has(src))pics.set(src,new Promise((res,rej)=>{let i=new Image();i.onload=()=>res(i);i.onerror=rej;i.src=src}));return pics.get(src)}
function openDB(){return new Promise((resolve,reject)=>{let a=indexedDB.open(key,1);a.onupgradeneeded=()=>a.result.createObjectStore('art',{keyPath:'id'});a.onsuccess=()=>{db=a.result;let q=db.transaction('art').objectStore('art').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=reject};a.onerror=reject})}
async function persist(x,remove=false){if(!db)return false;return new Promise(resolve=>{try{let tx=db.transaction('art','readwrite'),s=tx.objectStore('art');if(remove)s.delete(x.id);else s.put(x);tx.oncomplete=()=>resolve(true);tx.onerror=tx.onabort=()=>resolve(false)}catch{resolve(false)}})}
async function boot(){try{fav=new Set(JSON.parse(localStorage.getItem(key)||'[]'));let saved=await openDB();saved.sort((a,b)=>b.time-a.time);for(let x of saved){let i=items.findIndex(t=>t.id===x.id);if(i>=0)items[i]=x;else items.push(x)}}catch{storage=false}
 render()}
function modal(t,html){dlg.innerHTML='<div class="row"><h2>'+t+'</h2>'+b('close','','close','round','닫기')+'</div>'+html;if(!dlg.open)dlg.showModal()}
function showHead(){return '<header><div class="bar"><button class="brand" data-a="workshop-back" title="인물 공방 메뉴로 돌아가기" aria-label="인물 공방 메뉴로 돌아가기">'+logo+'인물 공방</button><nav>'+b('studio','인물 조각실','pen',page==='studio'?'on':'')+b('parts','부품 연구실','parts',page==='parts'?'on':'')+b('gallery','캐릭터 박물관','book',page==='gallery'||page==='compare'?'on':'')+'</nav>'+b('upload','그림 등록','add','gilt')+'</div></header>'}
const cols=['#88c7c2','#d2aeeb','#ebbd7b','#99b9eb','#ec9b92','#99c490'];
function side(){
let counter=(id,icon,s,n)=>b('filter:'+id,s+'<span>'+n+'</span>',icon,filter===id?'on':'');
return '<div class="side"><div class="section">'+ic('folder')+'내 컬렉션</div>'+counter('all','grid','전체 인물',items.length)+counter('fav','star','즐겨찾기',items.filter(x=>fav.has(x.id)).length)+counter('draft','copy','나의 시안',items.filter(x=>x.parent).length)+'<div class="sep"></div><div class="section">'+ic('tag')+'체형별 보기</div>'+tagList.map((t,j)=>counter('t'+j,'','<i class="mark" style="--c:'+cols[j%6]+'"></i>'+esc(t),items.filter(x=>x.tags.includes(t)).length)).join('')+'</div>'}
function selected(){return items.filter(x=>filter==='all'||filter==='draft'&&x.parent||filter==='fav'&&fav.has(x.id)||filter[0]==='t'&&x.tags.includes(tagList[+filter.slice(1)]))}
function toggleFace(){return '<div class="switch">'+['전신','얼굴'].map((s,i)=>b('view:'+i,s,'',i===view?'on':'')).join('')+'</div>'}
async function fill(canvas,x,n=0){
await bounds(x);let i=await loadImage(getURL(x)),r=x.rects[n]||x.rects[0];let styles=getComputedStyle(canvas),cw=canvas.clientWidth-parseFloat(styles.paddingLeft)-parseFloat(styles.paddingRight),ch=canvas.clientHeight-parseFloat(styles.paddingTop)-parseFloat(styles.paddingBottom);
let q=Math.min(1,Math.min(cw/r[2],ch/r[3])*window.devicePixelRatio);
if(!q||q<0)q=1;
canvas.width=Math.ceil(r[2]*q);canvas.height=Math.ceil(r[3]*q);
let ctx=canvas.getContext('2d');ctx.imageSmoothingQuality='high';ctx.drawImage(i,...r,0,0,canvas.width,canvas.height)}
let resizeTick;window.addEventListener('resize',()=>{clearTimeout(resizeTick);resizeTick=setTimeout(hydrate,160)})
function hydrate(){document.querySelectorAll('canvas[data-id]').forEach(c=>fill(c,lookup(c.dataset.id),+c.dataset.n).catch(()=>msg('그림을 읽지 못했어.')))}
function cv(id,n){return '<canvas data-id="'+id+'" data-n="'+n+'"></canvas>'}
function card(x,p){
let name=esc(x.name),id=x.id,action=(p?'zoom:':'edit:')+id;
return '<article class="card"><button class="pic paper" data-a="'+action+'" aria-label="'+name+' '+(p?'크게 보기':'조형하기')+'">'+(p?'':'<i class="ruler"></i><i class="axes"></i>')+cv(id,p?part+1:view)+'</button>'+(p?'':b('star:'+id,'','star','star '+(fav.has(id)?'on':''),fav.has(id)?'즐겨찾기 해제':'즐겨찾기 추가'))+'<div class="foot"><div>'+b('info:'+id,name,'','title',name+' 정보 수정')+(p?'<small>'+parts[part]+' · 원화 확대</small>':'<div class="tags">'+x.tags.slice(0,3).map(t=>'<span>'+esc(t)+'</span>').join('')+'</div>')+'</div>'+b('edit:'+id,'<span>조형하기</span>','pen','editbtn',name+' 조형하기')+'</div></article>'}
function render(){
if(page==='compare')return showCompare();
tagList=[...new Set(items.flatMap(x=>x.tags))];if(filter[0]==='t'&&!tagList[+filter.slice(1)])filter='all';
let p=page==='parts',list=selected().filter(x=>!p||x.rects[part+1]),title=p?'부품 연구실':page==='studio'?'인물 조각실':'캐릭터 박물관';
root.innerHTML=showHead()+'<div class="shell"><aside>'+side()+'<p class="note">'+ic('info')+(storage?'새 그림과 시안은 이 브라우저에 저장돼.':'현재는 탭을 닫으면 작업이 사라져.')+'</p></aside><main><div class="tools"><div class="row"><h1>'+title+'</h1><span class="num">'+list.length+'</span></div><div class="actions">'+b('filters','','filter','out mob round','분류 선택')+(p?'':toggleFace())+b('compare','<span class="wide">비교</span>','cmp','out','나란히 비교')+'</div></div>'+(filter==='all'?'':'<div class="tabs">'+b('filter:all',esc(({fav:'즐겨찾기',draft:'나의 시안'})[filter]||tagList[+filter.slice(1)]),'close','on')+'</div>')+(p?'<div class="tabs">'+parts.map((s,i)=>b('part:'+i,s,'',i===part?'on':'')).join('')+'</div>':'')+
(page==='studio'?'<div class="legacy-entry">'+b('legacy','기존 3D 조각실','parts','out')+'</div>':'')+(list.length?'<div class="grid '+(p?'parts':'')+'">'+list.map(x=>card(x,p)).join('')+'</div>':'<div class="empty">'+ic('book')+'<p>'+(p?'이 부위가 등록된 인물이 없어.':filter==='fav'?'마음에 드는 인물의 별을 눌러 봐.':'조형한 인물을 새 시안으로 저장해 봐.')+'</p>'+b('home','전체 인물 보기','','out')+'</div>')+(p?'<p class="muted">두 기본 원화와 그 시안에서 부위별로 확대해 보는 그림이야. 파츠 교체는 아직 지원하지 않아.</p>':'')+'</main></div>';hydrate()}
function showCompare(){let list=compareIds.map(lookup);root.innerHTML=showHead()+'<main class="compare"><div class="tools"><div class="row"><h1>나란히 비교</h1></div><div class="actions">'+toggleFace()+b('back','닫기','close','out')+'</div></div><div class="pair '+(view?'face':'')+'">'+list.map((x,j)=>'<div><div class="sheet paper">'+cv(x.id,view)+'</div><select aria-label="비교할 인물 '+(j+1)+'" data-select="'+j+'">'+items.map(a=>'<option value="'+a.id+'" '+(x.id===a.id?'selected':'')+'>'+esc(a.name)+'</option>').join('')+'</select></div>').join('')+'</div><div class="cmenu">'+list.map(x=>b('edit:'+x.id,esc(x.name.slice(0,8))+' 조형','pen','editbtn')).join('')+'</div></main>';hydrate()}
function fields(x){return '<label>이름<input id="name" maxlength="22" type="text" value="'+esc(x.name)+'"></label><label>체형 태그 · 쉼표로 구분<input id="tags" type="text" maxlength="90" value="'+esc(x.tags.join(', '))+'" placeholder="넓은 어깨, 짧은 다리"></label>'}
function data(){return {name:$('#name').value.trim()||'이름 없는 인물',tags:[...new Set($('#tags').value.split(',').map(v=>v.trim().slice(0,14)).filter(Boolean))]}}
function info(x){pending=x;modal('인물 정보',fields(x)+'<div class="actions">'+(!base.some(a=>a.id===x.id)?b('remove','삭제','','danger'):'')+b('edit:'+x.id,'조형하기','pen','out')+b('update','저장','','gilt')+'</div>')}
async function storeArt(x){let z=items.findIndex(a=>a.id===x.id);if(z>=0)items[z]=x;else items.push(x);let ok=await persist(x);active=x.id;filter='all';view=0;page='gallery';dlg.close();render();msg(ok?'도감에 저장했어.':'브라우저 저장 실패 · 현재 탭에서만 볼 수 있어.');requestAnimationFrame(()=>{let c=document.querySelector('canvas[data-id="'+x.id+'"]');c?.scrollIntoView({block:'nearest'})})}
document.addEventListener('change',e=>{if(e.target.dataset.select!=null){compareIds[e.target.dataset.select]=e.target.value;showCompare()}})
upload.onchange=async()=>{let f=upload.files[0];if(!f)return;upload.value='';let url=URL.createObjectURL(f);try{
let i=await loadImage(url),m=Math.min(1,1800/Math.max(i.width,i.height)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(i.width*m));c.height=Math.max(1,Math.round(i.height*m));let g=c.getContext('2d');g.fillStyle='white';g.fillRect(0,0,c.width,c.height);g.drawImage(i,0,0,c.width,c.height);let d=g.getImageData(0,0,c.width,c.height).data,l=c.width,t=c.height,r=0,bm=0;
for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){let a=(y*c.width+x)*4;if(Math.min(d[a],d[a+1],d[a+2])<190){l=Math.min(x,l);r=Math.max(x,r);t=Math.min(t,y);bm=Math.max(bm,y)}}
if(r<=l||bm<=t){l=t=0;r=c.width-1;bm=c.height-1}
let w=r-l+1,h=bm-t+1,fw=Math.max(1,Math.min(w,Math.round(h*.36))),fh=Math.max(1,Math.round(h*.34));
pending={name:f.name.replace(/\.[^.]+$/,'').slice(0,22),tags:[],src:c.toDataURL('image/png'),id:uid(),axis:(l+w/2)/c.width,rects:[[l,t,w,h],[Math.round(l+(w-fw)/2),t,fw,fh]],time:Date.now()};
modal('그림 등록','<div class="sheet paper" style="height:25dvh"><canvas></canvas></div>'+fields(pending)+'<p class="muted">정면 전신 기준으로 얼굴 영역을 추정해. 등록한 그림은 이 브라우저에서만 보여.</p><div class="actions">'+b('update','도감에 등록','add','gilt')+'</div>');fill($('#dlg canvas'),pending)
}catch{msg('그림을 불러오지 못했어.')}finally{pics.delete(url);URL.revokeObjectURL(url)}};
document.addEventListener('click',e=>{
let el=e.target.closest('button[data-a]');if(!el)return;
let [a,k]=el.dataset.a.split(':'),x=lookup(k);
if(a==='close'){dlg.close();return}
if(a==='workshop-back'){if(parent!==window&&typeof parent.closeWorkshopSection==='function'){parent.closeWorkshopSection();return}page='gallery';filter='all';render();return}
if(a==='legacy'){if(parent!==window&&typeof parent.openLegacySculpt==='function'){parent.openLegacySculpt();return}msg('기존 앱의 인물 공방에서 열 수 있어.');return}
if(a==='edit'){dlg.close();startEdit(x,page==='parts'?part+1:view);return}
if(a==='home'){page='gallery';filter='all';view=0;window.scrollTo(0,0)}
else if(['gallery','parts','studio'].includes(a)){page=a;filter='all'}
else if(a==='filters'){modal('분류',side());return}
else if(a==='filter'){filter=k;dlg.close()}
else if(a==='part'){part=+k}
else if(a==='upload'){upload.click();return}

else if(a==='view'){view=+k}
else if(a==='compare'){prevPage=page;compareIds=[...new Set([...selected(),...items].map(x=>x.id))].slice(0,2);page='compare'}
else if(a==='back'){page=prevPage}
else if(a==='star'){if(fav.has(k))fav.delete(k);else fav.add(k);try{localStorage.setItem(key,JSON.stringify([...fav]))}catch{msg('이 탭에서만 유지돼.')}} 
else if(a==='zoom'){modal(esc(x.name)+' · '+parts[part],'<div class="sheet paper">'+cv(k,part+1)+'</div><div class="actions">'+b('edit:'+k,'조형하기','pen','gilt')+'</div>');hydrate();return}
else if(a==='info'){info(x);return}
else if(a==='update'){storeArt({...pending,...data()});return}
else if(a==='remove'){modal('도감에서 삭제할까?','<p>이 브라우저에서 '+esc(pending.name)+' 그림이 삭제돼.</p><div class="actions">'+b('close','취소','','out')+b('erase','삭제','','danger')+'</div>');return}
else if(a==='erase'){items=items.filter(x=>x.id!==pending.id);persist(pending,true).then(ok=>{if(!ok)msg('저장된 그림을 지우지 못했어.')});fav.delete(pending.id);filter='all';dlg.close()}
else {editorAction(a,k);return}
render()})
function newBounds(img,rects){
let w=img.width,h=img.height,d=img.data,rs=rects.map(t=>t.slice());
function scan(r){let x1=w,y1=h,x2=0,y2=0;
for(let y=Math.max(0,r[1]);y<Math.min(h,r[1]+r[3]);y++)for(let x=Math.max(0,r[0]);x<Math.min(w,r[0]+r[2]);x++){
let z=(w*y+x)*4;if(d[z]+d[z+1]+d[z+2]<670){x1=Math.min(x1,x);x2=Math.max(x2,x);y1=Math.min(y1,y);y2=Math.max(y2,y)}}
if(x1>=x2||y1>=y2)return r;
let x=Math.max(0,x1-2),y=Math.max(0,y1-2);return [x,y,Math.min(w,x2+3)-x,Math.min(h,y2+3)-y]}
rs[0]=scan([0,0,w,h]);
for(let i of [4,5])if(rs[i]){let [x,y,r,t]=rs[i],b=scan([0,y,x+r,t]);rs[i]=[Math.min(x,b[0]),y,x+r-Math.min(x,b[0]),t]}
return rs}
async function bounds(x){if(x.parent&&!x.measured){
let i=await loadImage(x.src),c=document.createElement('canvas');c.width=i.width;c.height=i.height;let g=c.getContext('2d');g.drawImage(i,0,0);x.rects=newBounds(g.getImageData(0,0,i.width,i.height),x.rects);x.measured=true}}

// A right swipe follows the same safe return path as the visible back button.
// The drawing canvas owns central gestures; only its left edge is navigation.
function workshopSwipeBack(){
  try{if(parent!==window&&typeof parent.playReturnSound==='function')parent.playReturnSound()}catch{}
  if(dlg.open){dlg.close();return}
  if(ed){editorAction('leave');return}
  if(page==='compare'){page=prevPage;render();return}
  if(parent!==window&&typeof parent.closeWorkshopSection==='function'){parent.closeWorkshopSection();return}
  page='gallery';filter='all';render();
}
let workshopSwipe=null,workshopSuppressUntil=0;
document.addEventListener('touchstart',e=>{
  if(e.touches.length!==1){workshopSwipe=null;return}
  const t=e.touches[0],target=e.target;
  if(target.closest('input,textarea,select,[contenteditable],.tabs')||
    (target.closest('.stage')&&(t.clientX>24||target.closest('button')))){workshopSwipe=null;return}
  workshopSwipe={x:t.clientX,y:t.clientY,id:t.identifier,axis:''};
},{passive:true});
document.addEventListener('touchmove',e=>{
  const g=workshopSwipe;if(!g||e.touches.length!==1){workshopSwipe=null;return}
  const t=e.touches[0];if(t.identifier!==g.id){workshopSwipe=null;return}
  const dx=t.clientX-g.x,dy=t.clientY-g.y;
  if(!g.axis&&Math.hypot(dx,dy)>12)g.axis=dx>Math.abs(dy)*1.5?'right':'other';
  if(g.axis==='right'&&e.cancelable)e.preventDefault();
},{passive:false});
document.addEventListener('touchend',e=>{
  const g=workshopSwipe;workshopSwipe=null;if(!g||e.touches.length||g.axis!=='right')return;
  const t=[...e.changedTouches].find(t=>t.identifier===g.id);if(!t)return;
  const dx=t.clientX-g.x,dy=t.clientY-g.y;
  if(dx>=80&&dx>Math.abs(dy)*1.5){workshopSuppressUntil=performance.now()+450;workshopSwipeBack()}
},{passive:true});
document.addEventListener('touchcancel',()=>{workshopSwipe=null},{passive:true});
document.addEventListener('click',e=>{
  if(performance.now()<workshopSuppressUntil){e.preventDefault();e.stopImmediatePropagation()}
},true);
