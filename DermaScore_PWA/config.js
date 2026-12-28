/* Ligação ao servidor (Supabase). Com os campos vazios, a app abre em modo de demonstração, só neste browser.
   Aqui só entram valores públicos: o endereço do projeto e a chave "publishable".
   NUNCA pôr aqui a chave "secret"/"service_role" nem a palavra-passe da base de dados: este ficheiro é público. */
window.DERMASCORE={url:"https://czaswkulxkhcbngjlkbv.supabase.co",chave:"sb_publishable_2kYHiBFGH1QhWCQwi3sHAg_iYfagnCZ",teste:true};
/* O site antigo (GitHub Pages) foi desligado: apaga o que a app guardou neste browser e segue para o endereço novo.
   Só mexe no que é da app, porque outros sites da mesma conta partilham este armazenamento. */
if(location.hostname==="tiaguinipt.github.io"){
 document.documentElement.style.visibility="hidden";
 const limpar=async()=>{
  for(const s of [localStorage,sessionStorage])for(const k of ["ds-sessao","ds-manter","dermascore-rascunho"])s.removeItem(k);
  for(const k of await caches.keys())if(k.startsWith("dermascore-"))await caches.delete(k);
  for(const r of await navigator.serviceWorker.getRegistrations())if(r.scope.includes("/DermaScore_PWA/"))await r.unregister();
 };
 Promise.race([limpar().catch(()=>{}),new Promise(s=>setTimeout(s,1500))]).then(()=>location.replace("https://mcss-dermascore.vercel.app/"));
}
