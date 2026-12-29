/* DermaScore entre consultas: avaliação pergunta a pergunta, fotografias com contorno, lembretes das tomas e mensagens.
   Usa as escalas, os dados e os ecrãs de app.js, que é carregado a seguir. */
const EL=id=>document.getElementById(id),APP=EL("app");
const guardado=(k,d)=>{try{return{...d,...JSON.parse(localStorage.getItem(k)||"{}")};}catch(e){return{...d};}};
const guardar=(k,o)=>{try{localStorage.setItem(k,JSON.stringify(o));}catch(e){}};

/* ===================== UMA PERGUNTA DE CADA VEZ =====================
   As respostas vão para o mesmo "detail" do formulário completo: a pontuação é calculada da mesma maneira.
   e.pz = zonas escolhidas, e.rs = perguntas já respondidas (0 só conta se foi escolhido), e.pk = pergunta à vista. */
const PMODO="ds-avaliar-modo";
const emPassos=()=>{try{return localStorage.getItem(PMODO)!=="form";}catch(e){return true;}};
const REG_LAY={cabeca:"Cabeça e pescoço",sup:"Braços e mãos",tronco:"Tronco",inf:"Pernas, pés e nádegas"};
const lePath=(o,p)=>p.split(".").reduce((x,k)=>x[k],o);
const pdaiPele=()=>[...PDAI_SKIN.map(([k,l])=>["skin."+k,l]),["couro","Couro cabeludo"]];
const pdaiMuc=()=>PDAI_MUC.map(([k,,l])=>["muc."+k,l]);
/* Zonas com valor já preenchido, por exemplo ao vir do formulário completo */
function zonasDe(sc,d){
 if(sc==="PDAI")return[...pdaiPele(),...pdaiMuc()].map(x=>x[0]).filter(k=>lePath(d,k)>0);
 if(sc==="PASI"||sc==="EASI")return REG_GROUPS.map(x=>x[0]).filter(k=>d.reg[k].area||d.reg[k].signs.some(Boolean)).map(k=>"reg."+k);
 return[];
}
function passos(e){
 const S=SCALES[e.sc],l=[],tem=k=>e.pz.includes(k);
 if(e.sc==="PDAI"){
  l.push({k:"pele",tipo:"zonas",mapa:SHAPE_PDAI,t:"Em que zonas do corpo tem bolhas, feridas ou vermelhidão nova?",d:"Toque no corpo ou na lista. Pode escolher várias.",L:pdaiPele(),nada:"Em nenhuma zona do corpo"});
  pdaiPele().filter(x=>tem(x[0])).forEach(([k,n])=>l.push({k,tipo:"op",t:n,d:"O que melhor descreve esta zona hoje?",ops:(k==="couro"?PDAI_SCALP_OPT:PDAI_SKIN_OPT).slice(1).map(o=>[o[0],o[2]])}));
  l.push({k:"muc",tipo:"zonas",t:"Tem feridas na boca, no nariz, nos olhos ou nas zonas íntimas?",d:"Pode escolher várias.",L:pdaiMuc(),nada:"Não tenho feridas nessas zonas"});
  pdaiMuc().filter(x=>tem(x[0])).forEach(([k,n])=>l.push({k,tipo:"op",t:n,d:"Quantas feridas tem aqui?",ops:PDAI_MUC_OPT.slice(1).map(o=>[o[0],o[2]])}));
  l.push({k:"dano",tipo:"marca",t:"Há manchas de feridas que já sararam?",d:"Manchas escuras ou avermelhadas. Escolha as zonas.",L:[...PDAI_SKIN.map(([k,n])=>["dmg."+k,n]),["couroDmg","Couro cabeludo"]],nada:"Não tenho manchas"});
 }
 if(e.sc==="PASI"||e.sc==="EASI"){
  const p=P(e.pid);
  if(e.sc==="EASI"&&!(p.idade>=8))l.push({k:"child",tipo:"op",t:"A criança tem menos de 8 anos?",d:"A idade muda a forma de calcular.",ops:[[1,"Sim"],[0,"Não"]]});
  l.push({k:"reg",tipo:"zonas",mapa:SHAPE_REG,pre:"reg.",t:"Que zonas do corpo estão afetadas?",d:"Toque no corpo ou na lista. Pode escolher várias.",L:REG_GROUPS.map(([k])=>["reg."+k,REG_LAY[k]]),nada:"Nenhuma zona está afetada"});
  REG_GROUPS.filter(([k])=>tem("reg."+k)).forEach(([k])=>{
   l.push({k:`reg.${k}.area`,tipo:"op",sob:REG_LAY[k],t:"Que parte desta zona está afetada?",ops:AREA_LAY.map((x,i)=>[i,x]).slice(1)});
   S.signs.forEach((s,i)=>l.push({k:`reg.${k}.signs.${i}`,tipo:"op",sob:REG_LAY[k],t:s[1],d:"Pense na parte afetada desta zona.",ops:S.levLay.map((x,j)=>[j,x])}));});
 }
 if(e.sc==="SALT")SALT_REG.forEach(([k,n])=>l.push({k:"pct."+k,tipo:"pct",sob:n,t:"Quanto cabelo falta nesta zona?",d:"Escolha o valor mais próximo ou acerte na barra."}));
 if(e.sc==="IHS4")[["n","Quantos caroços dolorosos e duros tem?"],["a","Quantos caroços moles com pus tem?"],["t","Quantos orifícios por onde sai líquido ou pus tem?"]].forEach(([k,t])=>l.push({k,tipo:"num",t,d:"Conte em todo o corpo: axilas, virilhas, nádegas e debaixo do peito."}));
 if(e.sc==="UAS7"){
  l.push({k:"dia",tipo:"dia",t:"Que dia quer registar?",d:"Se falhou um dia, deixe-o por preencher. Não conta como zero."});
  if(e.dia!=null){const q=`Dia ${e.dia+1} · ${fmt(dayDate(e,e.dia))}`;
   l.push({k:`days.${e.dia}.0`,tipo:"op",sob:q,uas:1,t:"Quantas borbulhas teve nesse dia?",ops:[[0,"Nenhuma"],[1,"Poucas, menos de 20"],[2,"Várias, entre 20 e 50"],[3,"Muitas, mais de 50, ou placas grandes"]]},
          {k:`days.${e.dia}.1`,tipo:"op",sob:q,uas:2,t:"Quanta comichão teve nesse dia?",ops:[[0,"Nenhuma"],[1,"Ligeira"],[2,"Incomoda"],[3,"Intensa, impede o dia a dia ou o sono"]]});}
 }
 l.push({k:"fotos",tipo:"fotos",t:"Quer juntar fotografias?",d:"São opcionais. Pode também deixar uma mensagem com a avaliação."},{k:"fim",tipo:"fim",t:"Reveja antes de enviar"});
 return l;
}
const diaOk=x=>!x.includes(null);
function respondida(e,s){
 if(s.tipo==="zonas")return s.L.some(x=>e.pz.includes(x[0]))||!!e.rs[s.k];
 if(s.tipo==="marca")return s.L.some(x=>lePath(e.detail,x[0]))||!!e.rs[s.k];
 if(s.tipo==="dia")return e.detail.days.some(diaOk);
 if(s.uas)return lePath(e.detail,s.k)!==null;
 if(["op","pct","num"].includes(s.tipo))return!!e.rs[s.k]||lePath(e.detail,s.k)>0;
 return true;
}
function passoAtual(e){const l=passos(e),i=Math.max(0,l.findIndex(s=>s.k===e.pk));return{l,i,s:l[i]};}
/* As perguntas saltadas seguem em detail.falta. Nunca contam como zero: sem elas não há pontuação (ver compute) */
const chave=k=>k.replace(/\./g,"_");
function comFalta(e){
 const{falta,...d}=e.detail;if(e.sc==="UAS7")return d;
 const f=passos(e).filter(s=>!respondida(e,s)).map(s=>[chave(s.k),1]);
 return f.length?{...d,falta:Object.fromEntries(f)}:d;
}
const tudoPorResponder=e=>e.sc!=="UAS7"&&passos(e).every(s=>["fotos","fim"].includes(s.tipo)||!respondida(e,s));
/* O que o doente deixou por responder, em texto, para o médico */
function faltaLista(pid,sc,d){
 if(!d||!d.falta)return[];
 const pz=[...pdaiPele(),...pdaiMuc()].map(x=>x[0]).concat(REG_GROUPS.map(x=>"reg."+x[0]));
 return passos({pid,sc,detail:d,pz,rs:{}}).filter(s=>d.falta[chave(s.k)]).map(s=>(s.sob?s.sob+": ":"")+s.t);
}
function faltaHTML(pid,sc,d){
 const l=faltaLista(pid,sc,d);if(!l.length)return"";
 return `<div class="alert warn falta"><span class="ai">!</span><div><b>${l.length===1?"O doente deixou uma pergunta por responder":`O doente deixou ${l.length} perguntas por responder`}</b><ul>${l.map(x=>`<li>${x}</li>`).join("")}</ul></div></div>`;
}
function mudaModo(f){return `<button class="linkb" data-ps="modo|${f?"form":"passos"}">${f?"Ver tudo num só ecrã":"Responder uma pergunta de cada vez"}</button>`;}
function passosHTML(){
 const e=UI.ed,{l,i,s}=passoAtual(e),ok=respondida(e,s),v=["op","pct","num"].includes(s.tipo)?lePath(e.detail,s.k):null;
 const tot=s.uas?2:l.length,n=s.uas||i+1,dia=e.sc==="UAS7"&&!s.uas;
 const op=(a,on,t,multi)=>`<button class="opt pop${on?" on":""}" data-ps="${a}" aria-pressed="${on}"><i class="${multi?"mq":""}">${on?IC.sim:""}</i>${t}</button>`;
 let c="";
 if(s.tipo==="zonas"||s.tipo==="marca"){
  const on=k=>s.tipo==="marca"?!!lePath(e.detail,k):e.pz.includes(k),algum=s.L.some(x=>on(x[0]));
  const mapa=s.mapa?`<div class="map pmap">${bodySVG(k=>{const z=s.mapa[k],q=s.pre?s.pre+z:z==="couro"?z:"skin."+z;return on(q)?"#d2584e":"#e6f4f8";},null,s.mapa)}</div>`:"";
  c=`<div class="${mapa?"pz":""}">${mapa}<div><div class="popg">${s.L.map(([k,t])=>op(`z|${s.k}|${k}`,on(k),t,true)).join("")}</div>${op("n|"+s.k,!!e.rs[s.k]&&!algum,s.nada)}</div></div>`;
 }
 if(s.tipo==="op")c=s.ops.map(([x,t])=>op(`r|${s.k}|${x}`,ok&&Number(v)===x,t)).join("");
 if(s.tipo==="pct")c=`<div class="pnum"><b id="pv-${s.k.split(".")[1]}">${ok?v+"%":"Por responder"}</b></div><div class="popg q5">${[0,25,50,75,100].map(x=>op(`r|${s.k}|${x}`,ok&&v===x,x===0?"Não falta":x===100?"Falta todo":x+"%")).join("")}</div><label class="small" for="ppct">Acertar o valor</label><input type="range" id="ppct" min="0" max="100" step="5" value="${v}" data-pct="${s.k}">`;
 if(s.tipo==="num")c=`<div class="counter pcnt"><button data-ps="c|${s.k}|-1" aria-label="Menos um">−</button><span>${ok?v:"?"}</span><button data-ps="c|${s.k}|1" aria-label="Mais um">+</button></div>${op(`r|${s.k}|0`,ok&&v===0,"Nenhum")}`;
 if(s.tipo==="dia")c=`<div class="pdias">${e.detail.days.map((x,j)=>{const fut=futureDay(e,j),f=diaOk(x),meio=!f&&x.some(y=>y!==null);return `<button class="opt${f?" feito":""}" data-ps="d|${j}" ${fut?"disabled":""}><span><b class="dn">Dia ${j+1}</b><span class="small">${fmt(dayDate(e,j)).slice(0,5)}</span></span><span class="small de">${fut?"Ainda não chegou":f?`${IC.sim} Preenchido`:meio?"Falta uma resposta":"Por preencher"}</span></button>`;}).join("")}</div>
  <label class="fld" style="max-width:260px"><span>O dia 1 foi em</span><input type="date" id="edIni" value="${e.ini}" max="${today()}"></label>`;
 if(s.tipo==="fim"){
  const r=compute(e.sc,comFalta(e)),b=aBand(e.sc,r),nf_=l.filter(x=>!respondida(e,x)&&x.tipo!=="dia").length;
  c=`<div class="pres"><div><div class="small muted">${SCALES[e.sc].nome}${partial(r)&&r.total!==null?" · estimativa":""}</div><div class="big">${scTxt(r)}</div></div><div><span class="pill c-${b.cls}">${b.label}</span>${daysTag(r)}${partial(r)?`<div class="small muted" style="margin-top:6px">${r.total===null?`Pode enviar assim. A estimativa aparece a partir de ${UAS_MIN} dias.`:"Os dias por preencher não contam como zero."}</div>`:""}${nf_?`<div class="small muted" style="margin-top:6px">${nf_===1?"Falta 1 resposta":`Faltam ${nf_} respostas`}. Pode enviar assim: o seu médico vê o que ficou por responder${r.total===null?", e a avaliação segue sem pontuação":""}.</div>`:""}</div></div>
  <ul class="prev">${l.slice(0,-1).map(x=>`<li><div><span class="small muted">${x.sob?x.sob+" · ":""}${x.tipo==="fotos"?"Fotografias e mensagem":x.t}</span><b class="${respondida(e,x)?"":"pfalta"}">${resumo(e,x)}</b></div><button class="btn sm" data-ps="ir|${x.k}" aria-label="${respondida(e,x)?"Alterar":"Responder"}: ${x.t}">${respondida(e,x)?"Alterar":"Responder"}</button></li>`).join("")}</ul>`;
 }
 const cab=`<div class="ptop"><div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax="${tot}" aria-valuenow="${n}" aria-label="Progresso da avaliação"><i style="width:${Math.round(100*n/tot)}%"></i></div><span class="small muted">${dia&&s.k==="dia"?`${e.detail.days.filter(diaOk).length} de 7 dias preenchidos`:s.uas?`Pergunta ${n} de 2`:`Passo ${n} de ${tot}`}</span></div>
  ${s.sob?`<div class="eyebrow">${s.sob}</div>`:""}<h2 id="pq" tabindex="-1">${s.t}</h2>${s.d?`<p class="muted" style="margin:0 0 14px">${s.d}</p>`:""}${["fotos","fim"].includes(s.tipo)?"":`<button class="btn pfot" data-ps="fot">${IC_FOTO}Ir já para as fotografias</button>`}`;
 const nav=`<div class="pnav">${i?`<button class="btn" data-ps="ant">Anterior</button>`:"<span></span>"}${s.tipo==="fim"?`<button class="btn pri" data-act="send">Enviar ao meu médico</button>`:`<button class="btn${ok?" pri":""}" data-ps="seg">${!ok?"Saltar esta pergunta":s.uas===2?"Guardar o dia":s.k==="dia"?"Rever e enviar":s.tipo==="fotos"&&!e.photos.length&&!e.note?"Continuar sem fotografias":"Continuar"}</button>`}</div>`;
 return `<div id="pas">${s.tipo==="fotos"?`<div class="card pas">${cab}</div>${photoBox()}<div class="card pas pfix">${nav}</div>`:`<div class="card pas">${cab}${c}${nav}</div>`}<div class="pmodo">${mudaModo(true)}${s.tipo==="fim"?`<span class="small muted">A pontuação é uma ajuda; não substitui a consulta.</span>`:""}</div></div>`;
}
function resumo(e,s){
 if(s.tipo==="zonas"||s.tipo==="marca"){const l=s.L.filter(x=>s.tipo==="marca"?lePath(e.detail,x[0]):e.pz.includes(x[0])).map(x=>x[1]);return l.length?l.join(", "):e.rs[s.k]?s.nada:"Por responder";}
 if(s.tipo==="fotos")return`${e.photos.length?`${e.photos.length} fotografia${e.photos.length>1?"s":""}`:"Sem fotografias"}${e.note?", com mensagem":""}`;
 if(s.tipo==="dia")return`${e.detail.days.filter(diaOk).length} de 7 dias preenchidos`;
 if(!respondida(e,s))return"Por responder";
 const v=Number(lePath(e.detail,s.k));
 return s.tipo==="pct"?v+"%":s.tipo==="num"?String(v):(s.ops.find(o=>o[0]===v)||["","—"])[1];
}
/* Redesenha só a avaliação. Sem animações: aqui responde-se a uma escala */
function pasMostra(foco){
 const el=EL("pas");if(!el)return;const f=document.activeElement&&document.activeElement.dataset?document.activeElement.dataset.ps:null;
 el.outerHTML=passosHTML();saveDraft();
 const pi=EL("photoIn");if(pi)pi.onchange=ev=>readPhotos(ev.target.files);
 if(foco){const q=EL("pq");q.focus({preventScroll:true});const y=q.closest(".pas").getBoundingClientRect().top;if(y<60||y>innerHeight*.5)window.scrollTo(0,window.scrollY+y-76);}
 else if(f){const b=[...EL("pas").querySelectorAll("[data-ps]")].find(x=>x.dataset.ps===f);if(b)b.focus({preventScroll:true});}
}
function limpaZona(e,k){if(k.startsWith("reg."))setPath(e.detail,k,emptyDetail(e.sc).reg[k.slice(4)]);else setPath(e.detail,k,0);Object.keys(e.rs).forEach(r=>{if(r===k||r.startsWith(k+"."))delete e.rs[r];});}
function trocaZona(e,s,k){
 delete e.rs[s.k];
 if(s.tipo==="marca")setPath(e.detail,k,lePath(e.detail,k)?0:1);
 else if(e.pz.includes(k)){e.pz=e.pz.filter(x=>x!==k);limpaZona(e,k);}else e.pz.push(k);
}
/* Toque no corpo desenhado. Devolve true se foi tratado aqui */
function passoCorpo(forma){
 if(!EL("pas"))return false;const e=UI.ed,{s}=passoAtual(e),z=s.mapa&&s.mapa[forma];if(!z)return true;
 trocaZona(e,s,s.pre?s.pre+z:z==="couro"?z:"skin."+z);pasMostra();return true;
}
function passoClique(a){
 const[k,x,y]=a.split("|");
 if(k==="modo"){keepNote();try{localStorage.setItem(PMODO,x);}catch(e){}if(UI.ed)delete UI.ed.detail.falta;if(UI.ed&&x==="passos"){UI.ed.pz=[...new Set([...UI.ed.pz,...zonasDe(UI.ed.sc,UI.ed.detail)])];UI.ed.pk=null;}renderKeep();return;}
 keepNote();const e=UI.ed,{l,i,s}=passoAtual(e);let foco=true;
 if(k==="r"){setPath(e.detail,x,x==="child"?y==="1":+y);e.rs[x]=1;foco=false;}
 if(k==="c"){setPath(e.detail,x,Math.max(0,lePath(e.detail,x)+ +y));e.rs[x]=1;foco=false;}
 if(k==="z"){trocaZona(e,s,y);foco=false;}
 if(k==="n"){s.L.forEach(([z])=>s.tipo==="marca"?setPath(e.detail,z,0):limpaZona(e,z));if(s.tipo==="zonas")e.pz=e.pz.filter(z=>!s.L.some(q=>q[0]===z));e.rs[s.k]=1;foco=false;}
 if(k==="d"){e.dia=+x;e.pk=`days.${x}.0`;}
 if(k==="ant"){if(s.uas===1){e.dia=null;e.pk="dia";}else e.pk=s.k==="fotos"&&e.sc==="UAS7"?"dia":l[i-1].k;}
 if(k==="ir")e.pk=x;
 if(k==="fot"){e.pk="fotos";e.dia=null;}
 if(k==="seg"){
  if(s.uas===2||s.k==="dia"){e.pk=s.uas?"dia":"fotos";e.dia=null;}
  else e.pk=l[i+1].k;
 }
 pasMostra(foco);
}
APP.addEventListener("click",e=>{const t=e.target.closest("[data-ps]");if(t&&!t.disabled)passoClique(t.dataset.ps);});
APP.addEventListener("input",e=>{const k=e.target.dataset.pct;if(!k)return;setPath(UI.ed.detail,k,+e.target.value);UI.ed.rs[k]=1;EL("pv-"+k.split(".")[1]).textContent=e.target.value+"%";});
APP.addEventListener("change",e=>{if(e.target.dataset.pct){pasMostra();const r=EL("ppct");if(r)r.focus({preventScroll:true});}});

/* ===================== FOTOGRAFAR COM CONTORNO =====================
   O contorno é calculado no aparelho a partir da fotografia anterior. Nada é enviado. */
let CAM=null;
const camCena=src=>src;
const camRefs=()=>photoList(UI.ed.pid).slice().sort((a,b)=>b.date.localeCompare(a.date));
function camBotao(){
 if(!camRefs().length)return"";
 return `<button class="btn pri${UI.ed.photos.length>=MAXPH?" dis":""}" data-cam="abre">${IC_FOTO} Fotografar com contorno</button>`;
}
function camPara(){if(CAM&&CAM.st)CAM.st.getTracks().forEach(t=>t.stop());CAM=null;}
function camEscolhe(){
 camPara();document.getElementById("mbox").classList.add("wide");
 openModal(`<div class="camh"><h2>Que fotografia quer repetir?</h2><button class="btn sm" data-act="close">Cancelar</button></div><p class="muted">Escolha a da zona que vai fotografar. O contorno dela aparece na câmara, para acertar a distância e o ângulo.</p><div class="camr">${camRefs().map((x,i)=>`<button data-cam="ref|${i}"><img src="${x.src}" alt=""><span><b>${fmt(x.date)}</b><span class="small muted">${x.label}</span></span></button>`).join("")}</div>`);
}
const carrega=src=>new Promise((s,n)=>{const i=new Image();i.onload=()=>s(i);i.onerror=n;i.src=src;});
/* Linhas mais marcadas da fotografia anterior (filtro de Sobel sobre a imagem reduzida) */
function contorno(img,cv){
 const w=360,h=Math.round(w*img.naturalHeight/img.naturalWidth),a=document.createElement("canvas"),b=document.createElement("canvas");
 a.width=w/2;a.height=h/2;a.getContext("2d").drawImage(img,0,0,w/2,h/2);b.width=w;b.height=h;const x=b.getContext("2d");x.imageSmoothingEnabled=true;x.drawImage(a,0,0,w,h);
 const D=x.getImageData(0,0,w,h),g=new Float32Array(w*h),m=new Float32Array(w*h);
 for(let i=0;i<w*h;i++)g[i]=.5*D.data[i*4]+.4*D.data[i*4+1]+.1*D.data[i*4+2];
 for(let r=1;r<h-1;r++)for(let c=1;c<w-1;c++){const i=r*w+c,gx=g[i-w+1]+2*g[i+1]+g[i+w+1]-g[i-w-1]-2*g[i-1]-g[i+w-1],gy=g[i+w-1]+2*g[i+w]+g[i+w+1]-g[i-w-1]-2*g[i-w]-g[i-w+1];m[i]=Math.hypot(gx,gy);}
 const lim=Math.max(24,[...m].sort((p,q)=>q-p)[Math.floor(w*h*.07)]);
 for(let i=0;i<w*h;i++){D.data[i*4]=D.data[i*4+1]=D.data[i*4+2]=255;D.data[i*4+3]=Math.min(1,Math.max(0,(m[i]-lim)/(lim*.7)))*240;}
 x.putImageData(D,0,0);cv.width=w*3;cv.height=h*3;const y=cv.getContext("2d");y.imageSmoothingQuality="high";y.drawImage(b,0,0,w*3,h*3);
}
async function camAbre(i){
 camPara();const ref=camRefs()[i],c=CAM={ref,v:"cont",x:62};
 openModal(`<div class="camh"><h2>Acerte no contorno</h2><button class="btn sm" data-act="close">Cancelar</button></div><div class="cam" id="cam"><video id="camV" playsinline muted autoplay></video><canvas id="camS" hidden></canvas><canvas id="camC"></canvas><img id="camG" src="${ref.src}" alt="" hidden><span class="camt" id="camT">A abrir a câmara…</span></div>
 <div id="camX"></div><div class="seg" style="max-width:420px"><button class="on" data-cam="v|cont" aria-pressed="true">Contorno</button><button data-cam="v|foto" aria-pressed="false">Fotografia transparente</button></div>
 <div class="row"><button class="btn pri" data-cam="tira" id="camB" disabled>${IC_FOTO} Tirar fotografia</button><button class="btn" data-cam="abre">Trocar a fotografia de referência</button></div>`);
 let img;try{img=await carrega(ref.src);}catch(e){if(CAM===c)camErro("Não foi possível abrir a fotografia anterior.");return;}
 if(CAM!==c)return;
 c.r=img.naturalWidth/img.naturalHeight;EL("cam").style.aspectRatio=c.r;EL("cam").style.maxWidth=`calc(58vh * ${c.r})`;contorno(img,EL("camC"));
 try{
  if(!navigator.mediaDevices)throw{name:"NotSupportedError"};
  const st=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1920}},audio:false});
  if(CAM!==c){st.getTracks().forEach(t=>t.stop());return;}
  c.st=st;const v=EL("camV");v.srcObject=st;await v.play();if(CAM!==c)return;
  EL("camT").textContent=`Referência de ${fmt(ref.date)}`;EL("camB").disabled=false;
 }catch(e){
  if(CAM!==c)return;
  if(SRV)return camErro(e.name==="NotAllowedError"?"A app não tem autorização para usar a câmara. Pode autorizá-la nas definições do telemóvel, ou usar «Adicionar fotografias».":"Não foi possível abrir a câmara. Use «Adicionar fotografias».");
  /* Demonstração sem câmara: imita o movimento do telemóvel */
  let cena;try{cena=await carrega(camCena(ref.src));}catch(e){return;}if(CAM!==c)return;
  c.cena=cena;EL("camV").hidden=true;const s=EL("camS");s.hidden=false;s.width=900;s.height=Math.round(900/c.r);
  EL("camX").innerHTML=`<label for="camM"><b>Mexa o telemóvel até acertar</b></label><input type="range" id="camM" min="0" max="100" value="${c.x}"><p class="small muted" style="margin:0 0 10px">Simulação com um desenho. Na app publicada, aqui aparece a câmara do telemóvel.</p>`;
  EL("camM").oninput=ev=>{c.x=+ev.target.value;camSim();};camSim();
 }
}
function camErro(t){EL("camT").textContent="Câmara indisponível";EL("camX").innerHTML=`<div class="alert warn" role="alert" style="margin:0 0 12px"><span class="ai">!</span><div>${t}</div></div>`;}
function camSim(){
 const s=EL("camS"),x=s.getContext("2d"),d=(CAM.x-30)/100,k=1+Math.abs(d)*.35,ok=Math.abs(CAM.x-30)<5;
 x.fillStyle="#4d6670";x.fillRect(0,0,s.width,s.height);x.save();x.translate(s.width/2+d*s.width*.5,s.height/2+d*s.height*.22);x.rotate(d*.25);x.scale(k,k);x.drawImage(CAM.cena,-s.width/2,-s.height/2,s.width,s.height);x.restore();
 EL("cam").classList.toggle("certo",ok);EL("camT").textContent=ok?"Alinhado":"Fora do contorno";EL("camB").disabled=!ok;
}
function camTira(){
 const c=CAM,W=Math.min(1280,c.r>=1?1280:Math.round(1280*c.r)),H=Math.round(W/c.r),o=document.createElement("canvas");o.width=W;o.height=H;const x=o.getContext("2d");
 if(c.cena)x.drawImage(EL("camS"),0,0,W,H);
 else{const v=EL("camV"),vr=v.videoWidth/v.videoHeight,sw=vr>c.r?v.videoHeight*c.r:v.videoWidth,sh=vr>c.r?v.videoHeight:v.videoWidth/c.r;x.drawImage(v,(v.videoWidth-sw)/2,(v.videoHeight-sh)/2,sw,sh,0,0,W,H);}
 const src=o.toDataURL("image/jpeg",.8),i=camRefs().findIndex(r=>r.src===c.ref.src),ref=c.ref;camPara();CAM={nova:src};
 openModal(`<div class="camh"><h2>Ficou bem?</h2><button class="btn sm" data-act="close">Cancelar</button></div>${cmpHTML({src:ref.src,l:fmt(ref.date)},{src,l:"Agora"})}<div class="row" style="margin-top:14px"><button class="btn pri" data-cam="usa">Usar esta fotografia</button><button class="btn" data-cam="ref|${i}">Repetir</button></div>`);
}
/* Duas fotografias sobrepostas, com uma barra para passar de uma à outra. Os botões fazem o mesmo sem arrastar */
function cmpHTML(a,b){
 return `<div class="cmp" style="--p:50%"><img src="${a.src}" alt="Fotografia de ${a.l}"><img class="cb" src="${b.src}" alt="Fotografia de ${b.l}"><i></i><span class="ca">${a.l}</span><span class="cd">${b.l}</span></div><input type="range" class="cmpr" min="0" max="100" value="50" aria-label="Passar de uma fotografia para a outra"><div class="cmpb"><button class="btn sm" data-cmp="100">Só a primeira</button><button class="btn sm" data-cmp="50">Metade</button><button class="btn sm" data-cmp="0">Só a segunda</button></div>`;
}
const MOD=EL("modal"),cmpPoe=v=>{MOD.querySelector(".cmp").style.setProperty("--p",v+"%");MOD.querySelector(".cmpr").value=v;};
MOD.addEventListener("input",e=>{if(e.target.matches(".cmpr"))cmpPoe(e.target.value);});
/* Arrastar em cima da própria fotografia */
let cmpA=false;const cmpXY=e=>{const r=MOD.querySelector(".cmp").getBoundingClientRect();cmpPoe(Math.round(Math.max(0,Math.min(100,(e.clientX-r.left)/r.width*100))));};
MOD.addEventListener("pointerdown",e=>{if(e.target.closest(".cmp")){cmpA=true;e.preventDefault();cmpXY(e);}});
addEventListener("pointermove",e=>{if(cmpA&&MOD.querySelector(".cmp"))cmpXY(e);});["pointerup","pointercancel"].forEach(k=>addEventListener(k,()=>cmpA=false));
function camClique(a){
 const[k,x]=a.split("|");
 if(k==="abre"){keepNote();camRefs().length>1?camEscolhe():camAbre(0);}
 if(k==="ref")camAbre(+x);
 if(k==="tira"&&CAM)camTira();
 if(k==="v"){CAM.v=x;EL("camC").hidden=x!=="cont";EL("camG").hidden=x==="cont";MOD.querySelectorAll("[data-cam^='v|']").forEach(b=>{const on=b.dataset.cam==="v|"+x;b.classList.toggle("on",on);b.setAttribute("aria-pressed",on);});}
 if(k==="usa"){const s=CAM&&CAM.nova;if(s&&UI.ed&&UI.ed.photos.length<MAXPH){UI.ed.photos.push(s);saveDraft();}closeModal();renderKeep();toast("Fotografia adicionada à avaliação.");}
}
APP.addEventListener("click",e=>{const t=e.target.closest("[data-cam]");if(t)camClique(t.dataset.cam);});
MOD.addEventListener("click",e=>{const t=e.target.closest("[data-cam],[data-cmp],[data-lbm],[data-lem]");if(!t||t.disabled)return;
 if(t.dataset.cam)camClique(t.dataset.cam);
 if(t.dataset.cmp)cmpPoe(t.dataset.cmp);
 if(t.dataset.lbm){LBM=t.dataset.lbm;lbRender();}
 if(t.dataset.lem)lemClique(t.dataset.lem);});
let LBM="sobre";/* como comparar: sobrepostas ou lado a lado */

/* ===================== LEMBRETES DAS TOMAS =====================
   Por agora os avisos aparecem com a app aberta. Com a app fechada, é preciso um serviço que os envie. */
const LEMK="ds-lembretes",ADIAK="ds-adiadas",lemCfg=()=>guardado(LEMK,{on:true,rep:true,nome:false}),adiadas=()=>guardado(ADIAK,{});
const grupos=l=>{const g={};l.forEach(x=>{const k=x.date+" "+x.time;(g[k]=g[k]||{k,time:x.time,st:x.st,l:[]}).l.push(x);});return Object.values(g);};
const lembrarAs=ts=>{const d=new Date(ts);return pad(d.getHours())+":"+pad(d.getMinutes());};
const chaveT=(p,g)=>p.id+"|"+g.k;
function adia(ch,v){const T=today(),o=adiadas();Object.keys(o).forEach(k=>{if(k.split("|")[1].slice(0,10)<T)delete o[k];});if(v===null)delete o[ch];else o[ch]=v;guardar(ADIAK,o);}
function tomasCards(p,late){
 return grupos(late).sort((a,b)=>(b.st==="agora")-(a.st==="agora")).map(g=>{
  const ch=chaveT(p,g),a=adiadas()[ch],n=g.l.length,todas=g.l.map(x=>`${x.m.id}|${g.k}`).join(";"),agora=g.st==="agora";
  if(a==="nao")return"";
  if(a>Date.now())return `<div class="alert good tlem"><span class="ai">${IC.sim}</span><div style="flex:1">Volta a ser lembrado às <b>${lembrarAs(a)}</b> da toma das ${g.time}.</div><button class="btn sm" data-lem="ja|${ch}">Registar agora</button></div>`;
  return `<section class="tlemc${agora?"":" tarde"}"><div class="tlh"><span class="tlt">${g.time}</span><div><h3>${agora?"Está na hora":"Ficou por registar"}</h3>${agora?"":`<div class="small">Não tome duas doses juntas para compensar. Em caso de dúvida, pergunte ao seu médico ou farmacêutico.</div>`}</div></div>
  <ul>${g.l.map(x=>`<li><span class="ti">${IC.comp}</span><div><b>${esc(x.m.nome)}</b> ${esc(x.m.dose)}<div class="small">${esc(x.m.via)}</div></div>${n>1?`<button class="btn sm" data-toma="${x.m.id}|${g.k}">${agora?"Tomei esta":"Já tomei esta"}</button>`:""}</li>`).join("")}</ul>
  <div class="row"><button class="btn pri" data-toma="${todas}">${agora?"Tomei":"Já tomei"}${n===2?" as duas":n>2?" todas":""}</button>${agora?`<button class="btn" data-lem="mais|${ch}">Lembrar daqui a 15 minutos</button>`:""}<button class="btn" data-lem="nao|${ch}">Não tomei</button></div></section>`;}).join("");
}
async function registaTomas(s){
 UI.ja=null;const l=s.split(";").map(x=>{const i=x.indexOf("|");return[x.slice(0,i),x.slice(i+1)];});fechaAviso();
 if(SRV){for(const[m,k]of l)await SRV.toma(m,k);return;}
 l.forEach(([m,k])=>{const t=DB.tomas[m]=DB.tomas[m]||[];if(!t.includes(k))t.push(k);});save();render();toast(l.length>1?"Tomas registadas.":"Toma registada.");
}
function lemLinha(){const on=lemCfg().on;return `<button class="linkb" data-lem="cfg">Lembretes ${on?"ligados":"desligados"}</button>`;}
function defLembretes(){
 const c=lemCfg(),sw=(k,t,d,dis)=>`<div class="cons${dis?" off":""}"><div style="flex:1;min-width:0"><b>${t}</b><div class="small muted">${d}</div></div><button class="sw${c[k]&&!dis?" on":""}" data-lem="sw|${k}" role="switch" aria-checked="${!!(c[k]&&!dis)}" aria-label="${t}" ${dis?"disabled":""}><i></i></button></div>`;
 return `<section class="card"><h2>Lembretes das tomas</h2><p class="muted" style="margin:0 0 6px">Escolha como quer ser avisado neste aparelho.</p>
 ${sw("on","Avisar à hora da toma","Segue os horários que o seu médico definiu.")}
 ${sw("rep","Repetir passados 15 minutos","Só se a toma continuar por registar.",!c.on)}
 ${sw("nome","Mostrar o nome do medicamento","Desligado, o aviso diz apenas que tem uma toma. Protege a sua privacidade se outra pessoa vir o ecrã.",!c.on)}
 <div class="row" style="margin-top:16px"><button class="btn pri" data-lem="ex" ${c.on?"":"disabled"}>Ver um exemplo do aviso</button></div>
 <p class="small muted" style="margin:14px 0 0">Nesta versão, os avisos aparecem com a app aberta.</p></section>`;
}
const textoAviso=(g,rep)=>{const c=lemCfg();return c.nome?`${rep?"Por registar: ":"Está na hora: "}${g.l.map(x=>`${esc(x.m.nome)} ${esc(x.m.dose)}`).join(", ")}.`:rep?`Continua com a toma das ${g.time} por registar.`:"Tem uma toma marcada para agora.";};
const LOGO=`<i class="alogo"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h4l2-5 4 10 2-5h6"/></svg></i>`;
function exemploAviso(){
 const p=P(UI.patientAs),d=dosesRange(p.id,today(),today()),m=(DB.meds[p.id]||[]).find(x=>x.ativo!==false),g=grupos(d).find(x=>x.st==="agora")||grupos(d)[0]||(m&&{time:m.hora,l:[{m}]}),h=new Date();
 if(!g){toast("Ainda não tem medicação registada.");return;}
 openModal(`<div class="camh"><h2>Como aparece no telemóvel</h2><button class="btn sm" data-act="close">Fechar</button></div><div class="bloq"><time>${g.time}</time><span>${h.toLocaleDateString("pt-PT",{weekday:"long",day:"numeric",month:"long"})}</span><button class="anot" data-lem="abre">${LOGO}<span><b>DermaScore</b><br>${textoAviso(g)}</span></button><span class="small">Toque no aviso para registar a toma</span></div>`);
}
const VISTOS={};
function fechaAviso(){const a=EL("aviso");if(a)a.remove();}
function lembra(){
 if(!DB||UI.papel!=="doente"||document.body.classList.contains("ini")||!DB.cons[UI.patientAs])return;const c=lemCfg(),p=P(UI.patientAs);if(!c.on||!p)return;
 const T=today(),l=dosesRange(p.id,T,T).filter(x=>x.st==="agora");
 for(const g of grupos(l)){
  const ch=chaveT(p,g),a=adiadas()[ch],v=VISTOS[ch];if(a==="nao"||a>Date.now())continue;
  const adiou=typeof a==="number"&&(!v||v.t<a),rep=c.rep&&v&&v.n<2&&Date.now()-v.t>=15*6e4;
  if(v&&!adiou&&!rep)continue;
  VISTOS[ch]={t:Date.now(),n:(v?v.n:0)+1};fechaAviso();const el=document.createElement("div");el.id="aviso";el.setAttribute("role","status");
  el.innerHTML=`${LOGO}<div><b>${g.time}</b><br>${textoAviso(g,!!v||adiou)}</div><button class="btn sm pri" data-lem="abre">Abrir</button><button class="afx" data-lem="fecha" aria-label="Fechar aviso">${IC.nao}</button>`;
  el.onclick=e=>{const b=e.target.closest("[data-lem]");if(b)lemClique(b.dataset.lem);};document.body.append(el);return;
 }
}
setInterval(lembra,2e4);
function lemClique(a){
 const i=a.indexOf("|"),k=i<0?a:a.slice(0,i),x=a.slice(i+1);
 if(k==="mais"){adia(x,Date.now()+15*6e4);fechaAviso();renderKeep();}
 if(k==="nao"){adia(x,"nao");fechaAviso();renderKeep();toast("Fica como não tomada. Não tome duas doses juntas para compensar.");}
 if(k==="ja"){adia(x,null);renderKeep();}
 if(k==="cfg"){UI.mode="def";UI.dtab="lemb";render();window.scrollTo(0,0);}
 if(k==="sw"){const c=lemCfg();c[x]=!c[x];guardar(LEMK,c);if(!c.on)fechaAviso();renderKeep();}
 if(k==="ex")exemploAviso();
 if(k==="fecha")fechaAviso();
 if(k==="abre"){closeModal();fechaAviso();keepNote();UI.mode="doente";UI.ptab="hoje";render();verSep();}
}
APP.addEventListener("click",e=>{const t=e.target.closest("[data-lem],[data-toma],[data-ms]");if(!t||t.disabled)return;if(t.dataset.toma)registaTomas(t.dataset.toma);else if(t.dataset.lem)lemClique(t.dataset.lem);else msClique(t.dataset.ms);});

/* ===================== MENSAGENS =====================
   Só aparecem quando há onde as guardar (DB.msgs). O servidor ainda não as tem. */
const ASSUNTOS=[["med","Dúvida sobre a medicação"],["res","Resultados de análises"],["rec","Dúvida sobre uma recomendação"],["pio","A pele piorou"]],MSMAX=600,MSPRAZO="3 dias úteis";
const comMsgs=()=>!!DB.msgs,msgs=pid=>comMsgs()&&DB.msgs[pid]||[];
const semResposta=pid=>{const l=msgs(pid),i=l.map(m=>m.de).lastIndexOf("medico");return l.slice(i+1).filter(m=>!m.tratada);};
const porLer=pid=>msgs(pid).filter(m=>m.de==="medico"&&!m.lida).length;
const seedMsgs=()=>{const d=n=>addDays(today(),n);return{
 p1:[{id:uid(),ts:d(-8)+" 18:20",de:"doente",as:"Dúvida sobre uma recomendação",txt:"Posso usar um elixir com álcool, ou tem de ser sem?"},{id:uid(),ts:d(-7)+" 09:15",de:"medico",txt:"Prefira um elixir sem álcool, porque o álcool irrita as feridas. Continue com a escova macia.",lida:false}],
 p4:[{id:uid(),ts:d(-1)+" 20:05",de:"doente",as:"Dúvida sobre a medicação",txt:"Falhei algumas tomas do antibiótico esta semana. O que devo fazer?"}]};};
function balao(m,eu,p){
 const deMim=m.de===eu;
 return `<li class="${deMim?"eu":""}"><div class="bal">${m.as?`<b>${esc(m.as)}</b>`:""}<p>${esc(m.txt)}</p></div><span class="small muted">${deMim?"Enviada":m.de==="medico"?"O seu médico":esc(p.nome)} · ${fmt(m.ts.slice(0,10))}, ${m.ts.slice(11)}</span></li>`;
}
const conversa=(p,eu)=>`<ol class="conv">${msgs(p.id).map(m=>balao(m,eu,p)).join("")}</ol>`;
function ptMsgs(p){
 const l=msgs(p.id),as=UI.mas,pend=semResposta(p.id).length;let novo=false;l.forEach(m=>{if(m.de==="medico"&&!m.lida)m.lida=novo=true;});if(novo)save();
 const form=as==="pio"?`<div class="mpio"><h3>Mostre a sua pele ao médico</h3><p>Se a pele piorou, faça uma avaliação com fotografias. O seu médico recebe a pontuação e vê melhor o que mudou.</p><div class="row"><button class="btn pri" data-ptab="aval">Avaliar a pele</button><button class="btn" data-ms="as|">Escolher outro assunto</button></div></div>`
 :as?`<label class="fld"><span>${ASSUNTOS.find(x=>x[0]===as)[1]}</span><textarea id="msTxt" maxlength="${MSMAX}" rows="4">${esc(UI.mtx||"")}</textarea></label><div class="row"><button class="btn pri" data-ms="envia">Enviar ao meu médico</button><button class="btn" data-ms="as|">Escolher outro assunto</button></div>`
 :`<div class="popg">${ASSUNTOS.map(([k,t])=>`<button class="opt pop" data-ms="as|${k}"><span>${t}</span>${icn('<path d="M9 6l6 6-6 6"/>')}</button>`).join("")}</div>`;
 return `<div class="card"><h3>Mensagens</h3><div class="alert warn" style="margin:0 0 16px"><span class="ai">!</span><div><b>Resposta até ${MSPRAZO}.</b> Não use as mensagens para urgências. Para aconselhamento, ligue para o <span class="nq">SNS 24 (808 24 24 24)</span>; em caso de emergência, ligue 112.</div></div>
 ${l.length?conversa(p,"doente"):`<p class="muted">Ainda não trocou mensagens com o seu médico.</p>`}${pend?`<p class="small muted mpe">À espera de resposta do seu médico.</p>`:""}</div>
 <div class="card"><h3>${as&&as!=="pio"?"Escreva a sua mensagem":as?"A pele piorou":"Sobre que assunto quer escrever?"}</h3>${form}</div>`;
}
function tabMsgs(p){
 const l=msgs(p.id),pend=semResposta(p.id);
 return `<div class="card"><h3>Mensagens</h3><div class="small muted" style="margin:-6px 0 14px">O doente espera resposta até ${MSPRAZO}.</div>${l.length?conversa(p,"medico"):`<p class="muted">Ainda não há mensagens deste doente.</p>`}
 <label class="fld" style="margin-top:18px"><span>${pend.length?"Responder":"Escrever ao doente"}</span><textarea id="msTxt" maxlength="${MSMAX}" rows="3">${esc(UI.mtx||"")}</textarea></label><div class="row"><button class="btn pri" data-ms="envia">Enviar ao doente</button>${pend.length?`<button class="btn" data-ms="trata">Marcar como tratada, sem responder</button>`:""}</div></div>`;
}
function msClique(a){
 const[k,x]=a.split("|");
 if(k==="as"){UI.mas=x||null;UI.mtx="";renderKeep();const f=EL("msTxt");if(f)f.focus();return;}
 const med=UI.papel==="medico",pid=med?UI.pid:UI.patientAs,l=DB.msgs[pid]=DB.msgs[pid]||[];
 if(k==="trata"){semResposta(pid).forEach(m=>m.tratada=true);logEv(pid,WHO_DOC,"Marcou uma mensagem como tratada");save();renderKeep();return;}
 const t=(EL("msTxt").value||"").trim();if(!t){EL("msTxt").focus();toast("Escreva a mensagem antes de enviar.");return;}
 const as=!med&&ASSUNTOS.find(y=>y[0]===UI.mas);
 l.push({id:uid(),ts:nowTs(),de:med?"medico":"doente",as:as?as[1]:undefined,txt:t.slice(0,MSMAX),lida:med?false:undefined});
 logEv(pid,med?WHO_DOC:WHO_PT,med?"Enviou uma mensagem ao doente":"Enviou uma mensagem ao médico");save();UI.mas=null;UI.mtx="";renderKeep();toast(med?"Mensagem enviada ao doente.":"Mensagem enviada ao seu médico.");
}
APP.addEventListener("input",e=>{if(e.target.id==="msTxt")UI.mtx=e.target.value;});
