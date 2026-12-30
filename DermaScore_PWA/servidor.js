/* DermaScore com contas: sessão, leitura e escrita no servidor. Só fica ativo se config.js estiver preenchido.
   As regras de acesso estão na base de dados (supabase/migrations); aqui só se mostra o que ela devolve. */
(function(){
const C=window.DERMASCORE;if(!C||!C.url||!C.chave)return;
const MIN_PASS=10,ATUALIZA_S=60;
/* registo a decorrer: email à espera do código e, no doente, o código que o médico lhe deu */
let reg={},inst=null;
let sb,eu=null,busy=false,aviso="",recuperar=/type=recovery/.test(location.hash);
const $=id=>document.getElementById(id);

/* "Manter sessão": guarda no aparelho. Sem isso, a sessão acaba ao fechar o separador. */
const cofre={
 getItem:k=>sessionStorage.getItem(k)??localStorage.getItem(k),
 setItem:(k,v)=>{const m=localStorage.getItem("ds-manter")==="1";(m?localStorage:sessionStorage).setItem(k,v);(m?sessionStorage:localStorage).removeItem(k);},
 removeItem:k=>{sessionStorage.removeItem(k);localStorage.removeItem(k);}};

function msg(e){
 if(e&&e.code==="P0001")return e.message;
 const m=String(e&&(e.code||"")+" "+(e.message||""));
 if(/invalid_credentials|Invalid login/i.test(m))return"Email ou palavra-passe errados.";
 if(/user_already_exists|already registered/i.test(m))return"Já existe uma conta com este email. Use “Entrar”.";
 if(/weak_password/i.test(m))return"Palavra-passe demasiado fraca. Escolha outra mais longa e menos comum.";
 if(/otp_expired|token has expired/i.test(m))return"Código errado ou fora de prazo. Confirme o email mais recente ou peça outro código.";
 if(/email_not_confirmed/i.test(m))return"Confirme primeiro o seu email, na mensagem que recebeu.";
 if(/rate_limit|429/i.test(m))return"Demasiadas tentativas. Espere uns minutos e tente de novo.";
 if(/email_address_invalid|validate email/i.test(m))return"Este email não é válido.";
 if(/PGRST30[1-3]|JWT/i.test(m))return"A sessão expirou. Volte a entrar.";
 if(/fetch|network/i.test(m))return"Sem ligação ao servidor. Nada foi guardado: verifique a internet e tente de novo.";
 return"Não foi possível concluir. Nada foi guardado; tente de novo.";
}
async function rpc(nome,args){const{data,error}=await sb.rpc(nome,args||{});if(error)throw error;return data;}
function ocupado(v){busy=v;document.body.classList.toggle("busy",v);}
/* Faz um pedido de cada vez. Só muda o ecrã depois de o servidor confirmar que guardou. */
async function pede(nome,args,depois){
 if(busy)return;ocupado(true);
 try{const d=await rpc(nome,args);if(d&&d.doente)await recebe(d);else if(d&&d.ficha)await recebe(d.ficha);ocupado(false);if(depois)depois(d);}
 catch(e){toast(msg(e));}finally{ocupado(false);}
}

/* ---------- Dados do servidor -> formato que os ecrãs já usam ---------- */
const FOTOS=new Map();
const pessoa=d=>({id:d.id,nome:d.nome,idade:ageFrom(d.nasc),nasc:d.nasc,dx:d.dx,sc:d.sc,proc:d.proc,utente:d.utente});
function poe(p){const i=DB.patients.findIndex(x=>x.id===p.id);if(i<0)DB.patients.push(p);else DB.patients[i]=p;}
function meds(id,l){DB.meds[id]=l.map(({tomas,...m})=>{DB.tomas[m.id]=tomas;return m;});}
const ORIG=a=>a.origem==="medico"?"Médico":a.status==="pendente"?"Doente":"Doente (validada pelo médico)";
async function recebe(f){
 const id=f.doente.id,p=pessoa(f.doente);
 await Promise.all(f.ass.filter(a=>a.fotos.some(x=>!FOTOS.has(x))).map(async a=>{const r=await rpc("fotografias",{p_avaliacao:a.id});Object.entries(r).forEach(([k,v])=>FOTOS.set(k,v));}));
 poe(p);meds(id,f.meds);DB.sug[id]=f.sug;DB.log[id]=f.log;DB.conta[id]=f.conta;
 if(f.cons)DB.cons[id]={info:{date:f.cons.info},fotos:{ok:!!f.cons.fotos,date:f.cons.fotos},ia:{ok:false,date:null},tomas:{ok:f.cons.tomas!==false,date:null}};else delete DB.cons[id];
 DB.ass[id]=f.ass.map(a=>{let sub={};try{sub=compute(p.sc,a.detail).sub;}catch(e){}
  const ids=a.fotos.filter(x=>FOTOS.has(x));
  return{id:a.id,date:a.date,total:a.total,days:a.days??undefined,sub,detail:a.detail,note:a.note,status:a.status,origin:ORIG(a),fotoIds:ids,photos:ids.map(x=>FOTOS.get(x))};});
}
async function lista(){
 const l=await rpc("lista_doentes"),vistos=new Set(l.map(d=>d.id));
 DB.patients=DB.patients.filter(p=>vistos.has(p.id));
 l.forEach(d=>{poe(pessoa(d));if(d.cons)DB.cons[d.id]={info:{date:d.cons.info},fotos:{ok:!!d.cons.fotos,date:d.cons.fotos},ia:{ok:false,date:null},tomas:{ok:d.cons.tomas!==false,date:null}};else delete DB.cons[d.id];
  if(d.id===UI.pid&&DB.log[d.id])return;
  meds(d.id,d.meds);DB.ass[d.id]=d.ass.map(a=>({...a,days:a.days??undefined,sub:{},photos:[],note:"",origin:""}));});
 DB.patients.sort((a,b)=>a.nome.localeCompare(b.nome,"pt"));
}

/* ---------- Entrada ---------- */
const campo=(id,l,tipo,auto,extra="")=>`<label class="fld"><span>${l}</span><input id="${id}" type="${tipo}" autocomplete="${auto}" required ${extra}></label>`;
const VOLTA=`<button type="button" class="btn sm" style="margin-top:22px" data-ini="inicio">Voltar ao início</button>`;
const IC_MED=`<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v6a4 4 0 0 0 8 0V3"/><path d="M10 13v2a5 5 0 0 0 10 0v-3"/><circle cx="20" cy="10" r="2"/></svg>`,
 IC_PES=`<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>`;
/* Instituições aceites, vindas do servidor, que volta a confirmar ao ativar a conta */
const doDominio=m=>(inst||[]).some(i=>m.toLowerCase().endsWith("@"+i.dominio));
const quais=()=>[...new Set((inst||[]).map(i=>i.nome))].map(n=>`<b>${esc(n)}</b>: ${inst.filter(i=>i.nome===n).map(i=>"@"+esc(i.dominio)).join(" ou ")}`).join("<br>");
async function ecraMedico(){if(!inst){if(busy)return;ocupado(true);try{inst=await rpc("instituicoes");}catch(e){}finally{ocupado(false);}}ecra("criarMedico");}
const formConta=papel=>{const med=papel==="medico";return `<h2>Conta de ${med?"médico":"doente"}</h2><form data-f="${med?"criarMedico":"criarDoente"}">${med?campo("l_nome","Nome, como os doentes o vão ver","text","name",`maxlength="120"`):`<label class="fld"><span>Código que o seu médico lhe deu</span><input id="l_cod" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></label>`}
  ${campo("l_mail",med?"Email da instituição":"Email","email","username")}${med&&inst&&inst.length?`<p class="small muted emails">Emails aceites:<br>${quais()}</p>`:""}${campo("l_pass",`Palavra-passe (pelo menos ${MIN_PASS} caracteres)`,"password","new-password",`minlength="${MIN_PASS}"`)}${campo("l_pass2","Repita a palavra-passe","password","new-password")}
  <p class="small muted" style="margin:12px 0">Antes de criar a conta, leia a <a href="privacidade.html" target="_blank" rel="noopener">política de privacidade</a> e os <a href="termos.html" target="_blank" rel="noopener">termos de utilização</a>. Nesta fase são rascunhos.</p>
  ${med?`<label class="ck"><input type="checkbox" id="l_decl" required><span>Declaro que sou médico.</span></label>`:""}
  <div class="row" style="margin-top:14px"><button class="btn pri">Criar conta</button><button type="button" class="btn" data-ir="criar">Voltar</button></div></form>`;};
const ECRAS={
 entrar:()=>`<h2>Entrar</h2><form data-f="entrar">${campo("l_mail","Email","email","username")}${campo("l_pass","Palavra-passe","password","current-password")}
  <label class="ck"><input type="checkbox" id="l_manter" checked><span>Manter a sessão neste aparelho. Desmarque num computador partilhado.</span></label>
  <div class="row" style="margin-top:14px"><button class="btn pri">Entrar</button><button type="button" class="btn" data-ir="criar">Criar conta</button><button type="button" class="btn" data-ir="esqueci">Esqueci-me da palavra-passe</button></div></form>${VOLTA}`,
 criar:()=>`<h2>Criar conta</h2><p class="muted" style="margin:0">Como vai usar o DermaScore?</p>
  <button type="button" class="papel" data-ir="criarMedico">${IC_MED}<span><b>Sou médico</b><small>Recebe um código no email da sua instituição</small></span></button>
  <button type="button" class="papel" data-ir="criarDoente">${IC_PES}<span><b>Sou doente</b><small>Precisa do código que o seu médico lhe deu</small></span></button>
  <button type="button" class="btn sm" style="margin-top:22px" data-ir="entrar">Já tenho conta</button>`+VOLTA.replace("margin-top:22px","margin:22px 0 0 8px"),
 criarMedico:()=>formConta("medico"),criarDoente:()=>formConta("doente"),
 confirmar:()=>`<h2>Veja o seu email</h2><p>Enviámos um código para <b>${esc(reg.mail)}</b>. Pode demorar um minuto. Se não o encontrar, veja a pasta de spam.</p><form data-f="confirmar"><label class="fld"><span>Código do email</span><input id="l_otp" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required></label>
  <div class="row" style="margin-top:14px"><button class="btn pri">Ativar conta</button><button type="button" class="btn" data-ir="reenviar">Enviar outro código</button><button type="button" class="btn" data-ir="criar">Voltar</button></div></form>`,
 codigo:()=>`<h2>Código de acesso</h2><p class="muted">Escreva o código que o seu médico lhe deu. Só se usa uma vez e liga esta conta à sua ficha.</p><form data-f="codigo"><label class="fld"><span>Código</span><input id="l_cod" type="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" required></label>
  <div class="row" style="margin-top:14px"><button class="btn pri">Ativar conta</button><button type="button" class="btn" data-ir="sair">Usar outra conta</button></div></form>`,
 esqueci:()=>`<h2>Recuperar a palavra-passe</h2><form data-f="esqueci">${campo("l_mail","Email","email","username")}<div class="row" style="margin-top:14px"><button class="btn pri">Enviar email</button><button type="button" class="btn" data-ir="entrar">Voltar</button></div></form>`,
 nova:()=>`<h2>Nova palavra-passe</h2><form data-f="nova">${campo("l_pass",`Palavra-passe (pelo menos ${MIN_PASS} caracteres)`,"password","new-password",`minlength="${MIN_PASS}"`)}${campo("l_pass2","Repita a palavra-passe","password","new-password")}<div class="row" style="margin-top:14px"><button class="btn pri">Guardar</button></div></form>`,
 falha:()=>`<h2>Sem ligação</h2><p>${esc(aviso)}</p><button class="btn pri" data-ir="recarregar">Tentar de novo</button>`
};
function ecra(k,info){
 document.body.classList.remove("ini");
 $("nav").hidden=true;$("nav").style.display="none";
 $("app").innerHTML=`<div class="card gate" style="margin:0 auto;max-width:480px" id="conta">${info?`<div class="alert good" style="margin:0 0 14px"><span class="ai">i</span><div>${esc(info)}</div></div>`:""}${ECRAS[k]()}<div id="l_err" class="small" role="alert" style="color:var(--sev);margin-top:10px"></div></div>`;
 const c=$("conta");
 c.onclick=e=>{const b=e.target.closest("[data-ir]");if(!b)return;const v=b.dataset.ir;if(v==="sair")sair();else if(v==="reenviar")reenviar();else if(v==="criarMedico")ecraMedico();else if(v==="recarregar")location.reload();else ecra(v);};
 c.onsubmit=async e=>{e.preventDefault();if(busy)return;ocupado(true);$("l_err").textContent="";
  try{await FORMS[e.target.dataset.f]();}catch(x){const el=$("l_err"),t=x.aviso||msg(x);if(el)el.textContent=t;else toast(t);}finally{ocupado(false);}};
}
const v=id=>$(id).value,erro=t=>{throw{aviso:t};};
const passNova=()=>{if(v("l_pass").length<MIN_PASS)erro(`A palavra-passe tem de ter pelo menos ${MIN_PASS} caracteres.`);if(v("l_pass")!==v("l_pass2"))erro("As duas palavras-passe não são iguais.");return v("l_pass");};
const aqui=()=>location.origin+location.pathname;
const ok=r=>{if(r.error)throw r.error;return r.data;};
async function criaConta(papel){
 const password=passNova(),email=v("l_mail").trim(),nome=papel==="medico"?v("l_nome").trim().replace(/\s+/g," "):"";
 if(papel==="medico"&&nome.replace(/^(Prof\.?ª?\s+)?Dr\.?ª?\s+/i,"").split(" ").length<2)erro("Indique o nome e o apelido.");
 if(papel==="medico"&&inst&&!doDominio(email))erro("Para criar conta de médico, use o email da sua instituição.");
 reg={mail:email,cod:papel==="doente"?v("l_cod"):""};localStorage.setItem("ds-manter","1");
 const d=ok(await sb.auth.signUp({email,password,options:{emailRedirectTo:aqui(),data:papel==="medico"?{papel,nome}:{papel}}}));
 if(d.session)return entra();
 /* Com a confirmação ligada, um email que já tem conta volta sem identidades e sem erro */
 if(d.user&&d.user.identities&&!d.user.identities.length)erro("Já existe uma conta com este email. Use “Entrar”.");
 ecra("confirmar");
}
async function reenviar(){if(busy)return;ocupado(true);try{ok(await sb.auth.resend({type:"signup",email:reg.mail}));toast("Enviámos outro código. Use o do email mais recente.");}catch(e){toast(msg(e));}finally{ocupado(false);}}
const FORMS={
 entrar:async()=>{localStorage.setItem("ds-manter",$("l_manter").checked?"1":"0");const email=v("l_mail").trim(),r=await sb.auth.signInWithPassword({email,password:v("l_pass")});
  if(r.error&&/email_not_confirmed|not confirmed/i.test((r.error.code||"")+r.error.message)){reg={mail:email};ecra("confirmar","Falta confirmar o seu email. Escreva o código que recebeu ou peça outro.");return;}
  ok(r);await entra();},
 criarMedico:()=>criaConta("medico"),criarDoente:()=>criaConta("doente"),
 confirmar:async()=>{const token=v("l_otp").replace(/\D/g,"");if(!token)erro("Escreva o código que recebeu por email.");ok(await sb.auth.verifyOtp({email:reg.mail,token,type:"email"}));await entra();},
 codigo:async()=>{await rpc("usar_convite",{p_codigo:v("l_cod")});await entra();},
 esqueci:async()=>{ok(await sb.auth.resetPasswordForEmail(v("l_mail").trim(),{redirectTo:aqui()}));ecra("entrar","Se existir uma conta com esse email, vai receber uma ligação para escolher outra palavra-passe.");},
 nova:async()=>{ok(await sb.auth.updateUser({password:passNova()}));recuperar=false;history.replaceState(null,"",aqui());await entra();}
};
/* Rascunhos da autoavaliação são dados de saúde: não ficam no aparelho depois de sair. */
function limpa(){if(typeof limparRascunhos==="function")limparRascunhos();}
async function sair(){limpa();try{await sb.auth.signOut({scope:"local"});}catch(e){}cofre.removeItem("ds-sessao");location.replace(aqui());}

async function entra(){
 eu=await rpc("eu");
 if(!eu){
  /* Email confirmado, conta por ativar: o médico ativa-a logo; o doente usa o código que o médico lhe deu */
  const{data}=await sb.auth.getSession(),m=(data.session&&data.session.user&&data.session.user.user_metadata)||{};
  try{if(m.papel==="medico")eu=await rpc("criar_conta_medico",{p_nome:m.nome});else if(reg.cod)eu=await rpc("usar_convite",{p_codigo:reg.cod});}
  catch(e){reg={};ecra("codigo");$("l_err").textContent=msg(e);return;}
  reg={};if(!eu)return ecra("codigo");
 }
 DB={patients:[],ass:{},meds:{},tomas:{},sug:{},cons:{},log:{},conta:{}};
 UI.pid=null;UI.mode=eu.papel;
 if(eu.papel==="medico")await lista();
 else{const f=await rpc("ficha");UI.patientAs=f.doente.id;await recebe(f);}
 const n=$("nav");n.hidden=false;n.style.display="";
 comecar(eu.papel);
}

/* Traz o que mudou noutros aparelhos, sem mexer em nada que esteja a ser preenchido. */
async function atualiza(){
 if(!eu||busy||document.hidden||$("modal").classList.contains("open"))return;
 const escreve=()=>UI.view==="editor"||(UI.mode==="doente"&&UI.ptab==="aval")||($("sugTxt")&&$("sugTxt").value)||$("g_info")||/^(INPUT|SELECT|TEXTAREA)$/.test((document.activeElement||{}).tagName);
 if(escreve())return;
 try{const pid=UI.pid;let f=null;if(eu.papel==="medico"){await lista();if(pid)f=await rpc("ficha",{p_doente:pid});}else f=await rpc("ficha");
  if(f)await recebe(f);if(!escreve()&&!busy&&!$("modal").classList.contains("open"))renderKeep();}catch(e){}
}

const L=document.head.appendChild(document.createElement("style"));
L.textContent="body.busy{cursor:progress}body.busy #app,body.busy #mbox{pointer-events:none;opacity:.65;transition:opacity .2s .25s}.cod{font:600 24px/1.3 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;text-align:center;padding:16px;background:var(--fill);border-radius:14px;margin:14px 0;user-select:all}.faixa{background:#fff4e0;color:#8a4b00;text-align:center;font-size:13px;padding:7px 14px}";

window.DermaServidor={
 async start(){
  if(C.teste){const f=document.createElement("div");f.className="faixa";f.textContent="Versão de teste. Use só doentes fictícios, nunca dados de pessoas reais.";document.querySelector("header").after(f);}
  document.body.classList.add("ini");$("app").innerHTML=`<p class="abrir muted">A abrir…</p>`;
  try{
   await new Promise((s,n)=>{const x=document.createElement("script");x.src="supabase.js";x.onload=s;x.onerror=()=>n({message:"network"});document.head.appendChild(x);});
   sb=supabase.createClient(C.url,C.chave,{auth:{storage:cofre,storageKey:"ds-sessao"}});
   sb.auth.onAuthStateChange(ev=>{if(ev==="PASSWORD_RECOVERY"){recuperar=true;eu=null;setTimeout(()=>ecra("nova"));}
    if(ev==="SIGNED_OUT"&&eu){limpa();location.replace(aqui());}});
   const{data}=await sb.auth.getSession();
   if(recuperar&&data.session)ecra("nova");
   else if(!data.session){if(recuperar||/error=/.test(location.hash))ecra("entrar","A ligação já não é válida. Peça outra em “Esqueci-me da palavra-passe”.");else inicio();}
   else await entra();
  }catch(e){aviso=msg(e);ecra("falha");}
  setInterval(atualiza,ATUALIZA_S*1e3);document.addEventListener("visibilitychange",()=>{if(!document.hidden)atualiza();});
 },
 ir:k=>ecra(k),sair,nome:()=>eu?eu.nome:"",
 abrir(id,vai){pede("ficha",{p_doente:id},()=>{if(vai){vai();return;}if(UI.pid!==id)UI.tab="aval";UI.pid=id;UI.mlist=false;UI.view="list";UI.ed=null;render();});},
 criarDoente(d,falha){if(busy)return;ocupado(true);rpc("criar_doente",{p_nome:d.nome,p_nasc:d.nasc,p_dx:d.dx,p_proc:d.proc,p_utente:d.utente})
  .then(async f=>{await recebe(f);DB.patients.sort((a,b)=>a.nome.localeCompare(b.nome,"pt"));closeModal();UI.pid=f.doente.id;UI.mlist=false;UI.tab="aval";UI.view="list";UI.ed=null;UI.q="";render();window.scrollTo(0,0);})
  .catch(e=>falha(msg(e))).finally(()=>ocupado(false));},
 enviar(e){const r=compute(e.sc,e.detail);pede("guardar_avaliacao",{p_doente:e.pid,p_data:e.date,p_total:r.total,p_sub:r.sub,p_detail:e.detail,p_nota:e.note,p_fotos:e.photos.map(dados=>({dados}))},
  ()=>{UI.ed=null;if(eu.papel==="doente")UI.sent=true;else UI.view="list";render();window.scrollTo(0,0);});},
 validar(e){const r=compute(e.sc,e.detail),a=DB.ass[e.pid].find(x=>x.id===e.reviewId);
  const fotos=e.photos.map(s=>{const i=a.photos.indexOf(s);return i<0?{dados:s}:{id:a.fotoIds[i]};});
  pede("validar_avaliacao",{p_avaliacao:e.reviewId,p_data:e.date,p_total:r.total,p_sub:r.sub,p_detail:e.detail,p_nota:e.note,p_fotos:fotos},()=>{UI.view="list";UI.ed=null;render();window.scrollTo(0,0);});},
 medicamento(id,m){pede("guardar_medicamento",{p_doente:UI.pid,p_id:id||null,p_med:m},()=>{closeModal();render();});},
 suspender(m){pede("suspender_medicamento",{p_id:m.id,p_ativo:m.ativo===false},render);},
 toma(id,quando){return pede("registar_toma",{p_medicamento:id,p_quando:quando},renderKeep);},
 sugestao(cat,txt){pede("adicionar_sugestao",{p_doente:UI.pid,p_cat:cat,p_txt:txt},render);},
 removerSugestao(id){pede("remover_sugestao",{p_id:id},render);},
 confirmar(fotos){pede("confirmar_informacao",{p_fotos:fotos},()=>{UI.ptab="hoje";render();window.scrollTo(0,0);});},
 fotosOk(sim){pede("autorizar_fotos",{p_sim:sim},()=>{renderKeep();toast(sim?"Autorização registada.":"Autorização retirada. Pode voltar a dá-la quando quiser.");});},
 tomasOk(sim){pede("partilhar_tomas",{p_sim:sim},()=>{renderKeep();toast(sim?"O seu médico volta a ver as tomas.":"O seu médico deixou de ver as tomas.");});},
 apagarFotos(){pede("apagar_fotografias",{},()=>{closeModal();render();toast("Fotografias apagadas.");});},
 exportar(pid,aval,mostra){pede("registar_exportacao",{p_doente:pid,p_avaliacao:aval},mostra);},
 conta(p){const c=DB.conta[p.id];
  return `<div class="cchips"><span class="small muted">Conta do doente</span><span class="cchip ${c==="ativa"?"ok":c==="convidado"?"warn":"no"}" style="cursor:default">${c==="ativa"?"Ativa":c==="convidado"?"Código por usar":"Por criar"}</span>${c==="ativa"?`<button class="btn sm" data-act="desligar">Desligar</button>`:`<button class="btn sm" data-act="convidar">${c==="convidado"?"Gerar outro código":"Dar acesso ao doente"}</button>`}</div>`;},
 convidar(p){pede("convidar_doente",{p_doente:p.id},d=>{render();openModal(`<h2>Código de acesso de ${esc(p.nome)}</h2><div class="cod">${esc(d.codigo)}</div>
  <p>O doente abre <b>${esc(aqui())}</b>, escolhe <b>Criar conta</b>, depois <b>Sou doente</b>, e escreve este código.</p><p class="small muted">Serve uma única vez, durante 7 dias. Entregue-o em mão ao próprio doente: quem o tiver vê a ficha. Não volta a ser mostrado, mas pode gerar outro.</p>
  <div class="row" style="justify-content:flex-end"><button class="btn pri" data-act="close">Fechar</button></div>`);});},
 desligar(p){openModal(`<h2>Desligar a conta de ${esc(p.nome)}?</h2><p>A conta deixa de ver a ficha. Os dados clínicos mantêm-se e pode dar um novo código depois.</p><div class="row" style="justify-content:flex-end"><button class="btn" data-act="close">Cancelar</button><button class="btn pri" style="background:var(--sev)" data-act="desligarOk">Desligar conta</button></div>`);},
 desligarOk(){pede("desligar_conta",{p_doente:UI.pid},()=>{closeModal();render();});}
};
})();
