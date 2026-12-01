'use strict';
/* ===== 常數與狀態 ===== */
const $=s=>document.querySelector(s);
const EMO={豬:'🐷',貓咪:'🐱',狗:'🐶',長頸鹿:'🦒',貓熊:'🐼',馬:'🐴',企鵝:'🐧',雞:'🐔',老鼠:'🐭',鹿:'🦌',熊:'🐻',牛:'🐮',兔子:'🐰',鬼牌:'👻',交換牌:'🔄',查看牌:'👁️',透視牌:'🔍',身分調查牌:'🕵️',隨機牌:'🎲',反轉牌:'↩️'};
const SYM=['●','▲','■','◆','★','✚','♥','♠'];
const NEED=['交換牌','查看牌','透視牌','身分調查牌'];
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let S=null,busy=false,auto=true,lowfx=false,skip=false,topView=false,T=null;
let ren,scene,cam,stations=[],pile=[],arrows=[],dust,ghostPeek,sel=null;
const C={tx:0,ty:.4,tz:0,d:20,pitch:.785},FIT={d:20};

/* ===== API ===== */
async function api(path,body){
  const r=await fetch(path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const j=await r.json(); if(!r.ok){ if(j.state) S=j.state; throw new Error(j.error||'請求失敗'); } return j;
}
async function doAct(a){
  if(busy) return; busy=true; $('#msg').textContent=''; render();
  try{ S0=S; const ns=await api('/api/action',Object.assign({version:S.version},a)); S=ns; await play(ns.events); sync(); }
  catch(e){ $('#msg').textContent=e.message; sync(); }
  busy=false; sel=null; render();
}
let S0=null;
async function newGame(n,names){
  busy=true; render();
  try{ S=await api('/api/new',{players:n,names}); buildStations(n); sync(); await intro(); }
  catch(e){ $('#msg').textContent=e.message; }
  busy=false; sel=null; render();
}

/* ===== 3D：載入與場景 ===== */
function loadThree(){return new Promise((ok,bad)=>{
  const t=(src,next)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>next?t(next):bad();document.head.appendChild(s)};
  t('/static/vendor/three.min.js','https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');});}
const M=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.8},o||{}));
function add(g,m,x,y,z,par,cast){const me=new THREE.Mesh(g,Array.isArray(m)?m:m);me.position.set(x,y,z);me.castShadow=cast!==false;me.receiveShadow=true;(par||scene).add(me);return me;}
const cvs=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
const EF='"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
const faceCache={};
function faceTex(name){ if(faceCache[name]) return faceCache[name];
  const c=cvs(128,176),x=c.getContext('2d');x.fillStyle=name==='鬼牌'?'#2c2c3c':'#fff4dc';x.fillRect(0,0,128,176);
  x.strokeStyle='#f28c28';x.lineWidth=8;x.strokeRect(6,6,116,164);x.font='72px '+EF;x.textAlign='center';x.textBaseline='middle';x.fillText(EMO[name]||'?',64,78);
  x.fillStyle=name==='鬼牌'?'#fff':'#10213d';x.font='bold 22px sans-serif';x.fillText(name,64,146);
  return faceCache[name]=new THREE.CanvasTexture(c);}
let backTex; function backMat(){ if(!backTex){const c=cvs(64,96),x=c.getContext('2d');x.fillStyle='#2f5da8';x.fillRect(0,0,64,96);x.strokeStyle='#ffd9a0';x.lineWidth=4;x.strokeRect(4,4,56,88);x.font='34px '+EF;x.textAlign='center';x.textBaseline='middle';x.fillText('🐾',32,48);backTex=new THREE.CanvasTexture(c);} return M(0xffffff,{map:backTex}); }
function init3d(){
  ren=new THREE.WebGLRenderer({antialias:true,canvas:$('#cv')});ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFSoftShadowMap;
  scene=new THREE.Scene();scene.background=new THREE.Color(0x9fd3f0);scene.fog=new THREE.Fog(0x9fd3f0,26,55);
  cam=new THREE.PerspectiveCamera(40,1,.1,100);
  scene.add(new THREE.HemisphereLight(0xcfe6ff,0x6a7a55,.8));
  const sun=new THREE.DirectionalLight(0xfff1dc,.95);sun.position.set(-7,11,8);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-11,right:11,top:11,bottom:-11,far:40});scene.add(sun);window.__sun=sun;
  const rim=new THREE.DirectionalLight(0xaecbff,.4);rim.position.set(6,5,-9);scene.add(rim);
  add(new THREE.CylinderGeometry(9,9.2,.25,48),M(0x8fbf6a),0,-.125,0);
  add(new THREE.CylinderGeometry(2.2,2.3,.25,40),M(0xc9a26b),0,.125,0);                 // 中央配對台
  const ring=new THREE.Mesh(new THREE.TorusGeometry(2.0,.04,6,48),M(0xf28c28));ring.rotation.x=Math.PI/2;ring.position.y=.27;scene.add(ring);
  for(let i=0;i<44;i++){const a=i/44*Math.PI*2;add(new THREE.BoxGeometry(.16,1.4,.16),M(0x1d3d6e),Math.sin(a)*9.8,.7,Math.cos(a)*9.8);}
  [.5,1.1].forEach(y=>{const r=new THREE.Mesh(new THREE.TorusGeometry(9.8,.05,6,80),M(0x1d3d6e));r.rotation.x=Math.PI/2;r.position.y=y;scene.add(r);});
  for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2;add(new THREE.CylinderGeometry(.06,.08,2.4,8),M(0x333c4d),Math.sin(a)*9.2,1.2,Math.cos(a)*9.2);
    add(new THREE.SphereGeometry(.22,12,10),new THREE.MeshStandardMaterial({color:0xf28c28,emissive:0xf28c28,emissiveIntensity:.9}),Math.sin(a)*9.2,2.5,Math.cos(a)*9.2,scene,false);}
  const sc=cvs(256,96),sx=sc.getContext('2d');sx.fillStyle='#9a6a3a';sx.fillRect(0,0,256,96);sx.strokeStyle='#f6d9a3';sx.lineWidth=6;sx.strokeRect(5,5,246,86);sx.fillStyle='#fff4dc';sx.font='bold 46px sans-serif';sx.textAlign='center';sx.fillText('🐘 動物園',128,64);
  add(new THREE.BoxGeometry(2.6,1,.15),[M(0x7a5230),M(0x7a5230),M(0x7a5230),M(0x7a5230),M(0xffffff,{map:new THREE.CanvasTexture(sc)}),M(0x7a5230)],0,1.9,-10.2);
  for(let i=0;i<14;i++){const a=i*.45+.3;add(new THREE.SphereGeometry(.6+(i%3)*.2,10,8),M(0x4f8a4a),Math.sin(a)*12.5,.5,Math.cos(a)*12.5-1);}
  ghostPeek=new THREE.Group();add(new THREE.SphereGeometry(.4,16,12),M(0xffffff,{roughness:.4}),0,.5,0,ghostPeek,false);add(new THREE.CylinderGeometry(.4,.45,.6,16),M(0xffffff),0,.2,0,ghostPeek,false);
  [-.14,.14].forEach(x=>add(new THREE.SphereGeometry(.05,8,6),M(0x111111),x,.55,.36,ghostPeek,false));ghostPeek.position.set(-6.2,1.3,-11);scene.add(ghostPeek);
  const p=new Float32Array(180);for(let i=0;i<60;i++){p[i*3]=(Math.random()-.5)*16;p[i*3+1]=Math.random()*5+.5;p[i*3+2]=(Math.random()-.5)*16;}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));dust=new THREE.Points(g,new THREE.PointsMaterial({color:0xfff6c8,size:.07}));scene.add(dust);
  for(let k=0;k<8;k++){const m=new THREE.Mesh(new THREE.ConeGeometry(.2,.5,3),M(0xf28c28,{emissive:0xf28c28,emissiveIntensity:.4}));m.rotation.z=-Math.PI/2;m.castShadow=false;scene.add(m);arrows.push(m);}
  setDir(1);new ResizeObserver(fit).observe($('#stage'));fit();last=performance.now();requestAnimationFrame(loop);
}
function buildStations(n){ if(!T) return;
  stations.forEach(s=>scene.remove(s.g));stations=[];
  for(let i=0;i<n;i++){
    const a=i*2*Math.PI/n,g=new THREE.Group();g.position.set(Math.sin(a)*5.4,0,Math.cos(a)*5.4);g.lookAt(0,0,0);scene.add(g);
    const col=new THREE.Color().setHSL((i*47+10)/360,.7,.52),fig=[];
    add(new THREE.BoxGeometry(1.8,.25,1.3),M(0xd8c3a0),0,.125,0,g);
    fig.push(add(new THREE.CylinderGeometry(.26,.34,.75,16),M(col),0,.62,-.35,g),add(new THREE.SphereGeometry(.28,20,16),M(0xf3dcc0),0,1.2,-.35,g));
    [-1,1].forEach(s=>{ const t=i%4;
      fig.push(t===0?add(new THREE.ConeGeometry(.1,.26,8),M(0xf3dcc0),s*.17,1.5,-.35,g):t===1?add(new THREE.SphereGeometry(.1,10,8),M(0x8a6a4a),s*.22,1.42,-.35,g):t===2?add(new THREE.BoxGeometry(.08,.42,.05),M(0xf3dcc0),s*.1,1.65,-.35,g):add(new THREE.ConeGeometry(.05,.3,6),M(0xe8d9b0),s*.18,1.55,-.35,g));
      fig.push(add(new THREE.SphereGeometry(.035,8,6),M(0x111111),s*.1,1.25,-.1,g,false));});
    const rack=new THREE.Group();rack.position.set(0,.55,.25);g.add(rack);
    const rg=new THREE.Mesh(new THREE.RingGeometry(.95,1.1,40),new THREE.MeshBasicMaterial({color:0xff9a2e,side:THREE.DoubleSide}));rg.rotation.x=-Math.PI/2;rg.position.y=.27;g.add(rg);rg.visible=false;
    const c=cvs(360,110),tex=new THREE.CanvasTexture(c),sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,depthTest:false}));sp.scale.set(2.4,.73,1);sp.position.set(0,2.2,-.3);sp.renderOrder=10;g.add(sp);
    stations.push({g,rack,rg,fig,c,tex,n:-1});
  }
}
function setRack(st,count){ if(st.n===count) return; st.n=count; while(st.rack.children.length) st.rack.remove(st.rack.children[0]);
  const m=Math.min(count,12);for(let k=0;k<m;k++){const o=k-(m-1)/2,c=new THREE.Mesh(new THREE.BoxGeometry(.4,.58,.02),backMat());c.position.set(o*.12,0,-k*.004);c.rotation.z=-o*.07;c.castShadow=true;st.rack.add(c);}}
function setLabel(st,i,p,tag){const x=st.c.getContext('2d');x.clearRect(0,0,360,110);x.fillStyle='rgba(11,26,51,.88)';x.fillRect(0,0,360,110);
  x.strokeStyle=`hsl(${i*47+10},70%,60%)`;x.lineWidth=6;x.strokeRect(3,3,354,104);x.fillStyle=x.strokeStyle;x.font='bold 36px sans-serif';x.textAlign='left';x.fillText(SYM[i],14,48);
  x.fillStyle='#fff4dc';x.fillText(p.name+'  '+p.count+'張',62,48);x.font='bold 26px sans-serif';x.fillStyle=p.in_game?'#ffd9a0':'#aaa';x.fillText(p.in_game?tag:'已出局',62,90);st.tex.needsUpdate=true;}
function setDir(d){arrows.forEach((m,k)=>{const th=k/8*Math.PI*2;m.position.set(Math.sin(th)*3.1,.45,Math.cos(th)*3.1);m.rotation.y=d>0?th:th+Math.PI;});}
function sync(){ if(!T||!S) return;
  S.players.forEach((p,i)=>{const st=stations[i];if(!st)return;setRack(st,p.in_game?p.count:0);
    const cur=i===S.current&&S.phase!=='over',tg=i===S.draw_target&&S.phase!=='over';
    st.rg.visible=cur||tg;st.rg.material.color.set(cur?0xff9a2e:0x35d07f);st.fig.forEach(m=>m.visible=p.in_game);
    setLabel(st,i,p,cur?'輪到行動':tg?'被抽牌':'');});
  setDir(S.direction);
  const want=Math.min(S.discard_pairs*2,30);
  while(pile.length<want){const top=M(0xfff6e0),sd=M(0xfff6e0),m=add(new THREE.BoxGeometry(.9,.02,1.25),[sd,sd,top,sd,sd,sd],(Math.random()-.5)*.3,.26+pile.length*.02,(Math.random()-.5)*.3);m.rotation.y=(Math.random()-.5)*.8;m.userData.top=top;pile.push(m);}
  while(pile.length>want) scene.remove(pile.pop());
  pile.forEach((m,k)=>{m.userData.top.map=(k===pile.length-1&&S.discard_top)?faceTex(S.discard_top):null;m.userData.top.needsUpdate=true;});
}
/* ===== 攝影機 ===== */
function fit(){ if(!T) return; const w=$('#stage').clientWidth,h=$('#stage').clientHeight||400;ren.setPixelRatio(lowfx?1:Math.min(devicePixelRatio,2));ren.setSize(w,h,false);
  cam.aspect=w/h;cam.updateProjectionMatrix();FIT.d=7.6/(Math.tan(cam.fov*Math.PI/360)*Math.min(1,cam.aspect));
  if(!tw.length) Object.assign(C,home()); applyCam(); }
const home=()=>({tx:0,ty:.4,tz:0,d:FIT.d*(topView?.95:1),pitch:topView?1.53:.785});
function applyCam(){cam.position.set(C.tx,C.ty+C.d*Math.sin(C.pitch),C.tz+C.d*Math.cos(C.pitch));cam.lookAt(C.tx,C.ty,C.tz);}
/* ===== 動畫引擎（可跳過、背景分頁恢復時立即完成） ===== */
const tw=[];let last=0;
const ease=k=>k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;
function tween(dur,upd){return new Promise(res=>{if(!T){res();return;}tw.push({t:0,dur,upd,res});$('#bSkip').disabled=false;});}
function tick(dt){for(const a of tw.slice()){a.t+=dt;const k=skip?1:Math.min(1,a.t/a.dur);a.upd(ease(k));if(k>=1){tw.splice(tw.indexOf(a),1);a.res();}}
  if(!tw.length){skip=false;$('#bSkip').disabled=true;}}
function loop(now){const dt=(now-last)/1000;last=now;tick(dt);if(!tw.length)Object.assign(C,C.hold?C:{});applyCam();
  const t=now/1000;ghostPeek.position.y=1.3+Math.sin(t*1.6)*.15;if(!lowfx)dust.rotation.y=t*.02;arrows.forEach(m=>m.visible=true);ren.render(scene,cam);requestAnimationFrame(loop);}
function camTo(o,dur){if(!auto)return Promise.resolve();const f={...C};return tween(dur,k=>{for(const q in o)C[q]=f[q]+(o[q]-f[q])*k;});}
const camHome=dur=>auto?camTo(home(),dur):Promise.resolve();
function toast(t){const b=$('#banner');b.innerHTML='<span>'+esc(t)+'</span>';clearTimeout(toast.h);toast.h=setTimeout(()=>b.innerHTML='',3500);}
/* ===== 事件演出：確認→突顯對象→移動/揭示→固定結果 ===== */
const pos=i=>stations[i].g.position;
function pulse(i,color){const st=stations[i];st.rg.visible=true;st.rg.material.color.set(color);return tween(.5,k=>{st.rg.scale.setScalar(1+Math.sin(k*Math.PI)*.5);});}
function flat(name){const f=faceTex(name),sd=M(0xfff6e0);return add(new THREE.BoxGeometry(.8,.03,1.1),[sd,sd,M(0xffffff,{map:f}),sd,sd,sd],0,-9,0);}
async function play(evs){ if(!T||!evs) return; skip=false;
  for(const e of evs){
    const nm=i=>S.players[i].name;
    if(e.type==='use'){toast(`${nm(e.player)} 使用了【${e.card}】`+(e.card!==e.as?`，選擇效果【${e.as}】`:''));await pulse(e.player,0xff9a2e);}
    else if(e.type==='func'){await pulse(e.target,0x35d07f);}
    else if(e.type==='reverse'){setDir(e.direction);await tween(.6,k=>arrows.forEach(m=>m.scale.setScalar(1+Math.sin(k*Math.PI))));toast('抽牌方向反轉了！');}
    else if(e.type==='draw'){ // 事件一：背面抽鄰家牌
      const a=pos(e.from),b=pos(e.to),mid={tx:(a.x+b.x)/2,tz:(a.z+b.z)/2,d:FIT.d*.62};
      toast(`${nm(e.to)} 抽了 ${nm(e.from)} 的一張牌`);await camTo(mid,.4);
      const m=new THREE.Mesh(new THREE.BoxGeometry(.4,.58,.02),backMat());scene.add(m);
      await tween(.9,k=>{m.position.set(a.x+(b.x-a.x)*k,1.1+Math.sin(k*Math.PI)*1.2,a.z+(b.z-a.z)*k);m.rotation.y=k*Math.PI*.3;});scene.remove(m);}
    else if(e.type==='pair'){ // 事件二：動物對牌扣合
      const p=pos(e.player),c1=flat(e.animal),c2=flat(e.animal);toast(`${nm(e.player)} 配對成功：${e.animal}`);await camTo({tx:0,tz:0,d:FIT.d*.7},.4);
      await tween(1,k=>{const up=Math.sin(Math.min(k*1.4,1)*Math.PI/2),clap=k>.7?(k-.7)/.3:0,sx=.55*(1-clap);
        [[c1,-1],[c2,1]].forEach(([c,s])=>{c.position.set(p.x*(1-k)+s*sx,1.2*up*(1-clap)+.3+clap*.02,p.z*(1-k));c.rotation.z=s*.35*(1-clap);});});
      scene.remove(c1);scene.remove(c2);}
    else if(e.type==='reveal'){ // 事件三：最後持鬼牌者揭曉
      const p=pos(e.loser);toast('揭曉時刻…');await camTo({tx:p.x,tz:p.z,d:FIT.d*.5,pitch:.6},.7);
      const c=flat('鬼牌');c.rotation.x=Math.PI;await tween(1.2,k=>{c.position.set(p.x,.8+k*1.2,p.z+.3);c.rotation.x=Math.PI*(1-k);c.rotation.y=k*.4;});
      await tween(.6,()=>{});scene.remove(c);await camHome(.7);}
  }
  await camHome(.4);}
async function intro(){ if(!T||!auto) return; Object.assign(C,{d:FIT.d*1.7,pitch:.35});await tween(2.4,k=>{const h=home();C.d=FIT.d*1.7+(h.d-FIT.d*1.7)*k;C.pitch=.35+(h.pitch-.35)*k;});}
/* ===== HUD ===== */
const PH={handoff:'等待交棒',play:'可使用功能牌（也可略過）',draw:'抽牌階段',turn_end:'回合結果',over:'遊戲結束'};
function render(){ if(!S){return;} const cur=S.players[S.current];
  $('#status').textContent=S.phase==='over'?`遊戲結束，輸家：${S.loser_name}`:`輪到【${cur.name}】｜${PH[S.phase]}`;
  $('#dir').textContent=S.direction>0?'順向 →':'反向 ←';
  $('#plist').innerHTML=S.players.map((p,i)=>`<li class="p ${i===S.current&&S.phase!=='over'?'cur':''} ${p.in_game?'':'out'}"><span>${SYM[i]}</span><b>${esc(p.name)}</b><span>${p.count} 張</span>`+
    (i===S.current&&S.phase!=='over'?'<span class="tag c">行動中</span>':'')+(i===S.draw_target&&S.phase!=='over'?'<span class="tag t">被抽牌</span>':'')+(p.in_game?'':'<span class="tag">出局</span>')+'</li>').join('');
  $('#hand').innerHTML=S.hand?S.hand.map(c=>`<span class="card ${c.kind==='ghost'?'ghost':c.kind==='function'?'fn':''}">${EMO[c.name]||''} ${esc(c.name)}</span>`).join(''):'<span class="card">（交棒後才顯示）</span>';
  $('#note').textContent=S.note||'';
  const m=$('#mask');const hand=S.phase==='handoff'&&!busy;m.classList.toggle('on',hand);
  if(hand)$('#maskbox').innerHTML=`<h2>請把電腦交給【${esc(cur.name)}】</h2><p>其他人請不要偷看。</p><button id="bReady">我是 ${esc(cur.name)}，開始我的回合</button>`,$('#bReady').onclick=()=>doAct({type:'ready'}),$('#bReady').focus();
  const A=$('#act'),dis=busy?'disabled':'';let h='';
  if(S.phase==='play'){const fn=S.hand.filter(c=>c.kind==='function');
    h+='<h2>功能牌</h2><div class="row">'+fn.map(c=>`<button class="${sel&&sel.id===c.id?'':'sec'}" data-f="${c.id}" ${dis} title="${esc(S.funcs[c.name])}">${EMO[c.name]} ${esc(c.name)}</button>`).join('')+`</div>`;
    if(sel){const eff=sel.name==='隨機牌'?(sel.as||null):sel.name;h+=`<p>${esc(S.funcs[sel.name])}</p>`;
      if(sel.name==='隨機牌')h+='<div class="row"><label>效果 <select id="selAs"><option value="">請選擇</option>'+['交換牌','查看牌','透視牌','身分調查牌','反轉牌'].map(n=>`<option ${sel.as===n?'selected':''}>${n}</option>`).join('')+'</select></label></div>';
      if(NEED.includes(eff))h+='<div class="row"><label>對象 <select id="selT"><option value="">請選擇</option>'+S.players.filter(p=>p.in_game&&p.id!==S.current).map(p=>`<option value="${p.id}" ${String(sel.t)===String(p.id)?'selected':''}>${esc(p.name)}（${p.count} 張）</option>`).join('')+'</select></label>';
      if(eff==='查看牌'&&sel.t!=null&&sel.t!==''){const n=S.players[sel.t].count;h+=`<label>第幾張 <select id="selI">${Array.from({length:n},(_,k)=>`<option value="${k}" ${sel.i==k?'selected':''}>${k+1}</option>`).join('')}</select></label>`;}
      if(NEED.includes(eff))h+='</div>';h+=`<div class="row"><button id="bUse" ${dis}>使用</button></div>`;}
    h+=`<div class="row"><button class="sec" id="bSkipF" ${dis}>略過，直接抽牌</button></div>`;}
  if(S.phase==='draw'){const t=S.players[S.draw_target]||{count:0,name:''};
    h+=t.count?`<h2>抽【${esc(t.name)}】的牌（牌面朝下，點選一張）</h2><div class="tiles">`+Array.from({length:t.count},(_,k)=>`<button data-d="${k}" ${dis} aria-label="抽第 ${k+1} 張">🐾<br>${k+1}</button>`).join('')+'</div>':`<p>沒有可抽的牌。</p><button id="bNoDraw" ${dis}>繼續</button>`;}
  if(S.phase==='turn_end')h+=`<div class="row"><button id="bEnd" ${dis}>結束回合並交棒</button></div>`;
  if(S.phase==='over')h+=`<h2>結算</h2><p><b>${esc(S.loser_name)}</b> 最後持有鬼牌，是輸家！其他玩家獲勝。</p><button id="bAgain">再玩一局</button>`;
  A.innerHTML=h;
  A.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{const c=S.hand.find(x=>x.id==b.dataset.f);sel={...c};render();});
  A.querySelectorAll('[data-d]').forEach(b=>b.onclick=()=>doAct({type:'draw',index:+b.dataset.d}));
  const on=(id,f)=>{const e=$(id);if(e)e.onclick=f;};
  on('#bSkipF',()=>doAct({type:'skip_func'}));on('#bNoDraw',()=>doAct({type:'draw',index:0}));on('#bEnd',()=>doAct({type:'end_turn'}));on('#bAgain',()=>$('#dSetup').showModal());
  on('#bUse',()=>{if(!sel)return;const a={type:'use_func',card_id:sel.id};if(sel.as)a.as=sel.as;if(sel.t!=null&&sel.t!=='')a.target=+sel.t;if(sel.i!=null)a.index=+sel.i;else if((sel.as||sel.name)==='查看牌')a.index=0;doAct(a);});
  const f=(id,k,fn)=>{const e=$(id);if(e)e.onchange=()=>{sel[k]=e.value;if(k==='as'){sel.t=null;}render();};};f('#selAs','as');f('#selT','t');f('#selI','i');
}
/* ===== 啟動 ===== */
$('#bView').onclick=e=>{topView=!topView;e.target.setAttribute('aria-pressed',topView);e.target.textContent=topView?'切換斜視':'切換頂視';if(T)camTo(home(),.5),auto||Object.assign(C,home());};
$('#bAuto').onclick=e=>{auto=!auto;e.target.setAttribute('aria-pressed',auto);e.target.textContent='自動運鏡：'+(auto?'開':'關');};
$('#bSkip').onclick=()=>{skip=true;};
$('#bLow').onclick=e=>{lowfx=!lowfx;e.target.setAttribute('aria-pressed',lowfx);e.target.textContent='低效能：'+(lowfx?'開':'關');if(T){ren.shadowMap.enabled=!lowfx;window.__sun.shadow.mapSize.set(lowfx?512:1024,lowfx?512:1024);window.__sun.shadow.map=null;dust.visible=!lowfx;scene.traverse(o=>{if(o.material)o.material.needsUpdate=true;});fit();}};
$('#bRules').onclick=()=>$('#dRules').showModal();$('#bNew').onclick=()=>$('#dSetup').showModal();
const sel0=$('#nPl');for(let n=2;n<=8;n++)sel0.add(new Option(n+' 人',n,n===4,n===4));
$('#bStart').onclick=()=>{$('#dSetup').close();newGame(+sel0.value,$('#names').value.split(/[,，]/).map(s=>s.trim()).filter(Boolean));};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)last=performance.now()-1e5;});   // 回到分頁：立即對齊
(async()=>{ try{await loadThree();T=THREE;init3d();}catch(e){T=null;$('#stage').insertAdjacentHTML('beforeend','<p style="position:absolute;inset:auto 8px 8px 8px;color:#10213d;background:#fff4dc;padding:6px;border-radius:8px">未能載入 Three.js（需網路或放置 static/vendor/three.min.js），已改用 2D 面板，規則完全相同。</p>');}
  try{S=await api('/api/state');buildStations(S.players.length);sync();render();}catch(e){$('#dSetup').showModal();}})();
