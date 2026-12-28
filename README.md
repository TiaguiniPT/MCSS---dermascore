# MCSS---dermascore
MCSS - dermascore aplicaçao 

A app está em `DermaScore_PWA/` e funciona de duas maneiras:

- **Demonstração**: `config.js` vazio, dados fictícios guardados só no browser.
- **Com contas** (como está, ligada ao projeto de testes): `config.js` com o endereço e a chave pública de um projeto Supabase. Médico e doente entram com a sua conta e veem os mesmos dados em qualquer aparelho. Ver [supabase/LEIA-ME.md](supabase/LEIA-ME.md).

## Publicação
A app está em **https://mcss-dermascore.vercel.app/** e é atualizada a cada alteração em `main`. O endereço antigo, no GitHub Pages, só reencaminha para este (ver `config.js`).

O `vercel.json` publica a pasta `DermaScore_PWA/` na Vercel, sem compilação, e define os cabeçalhos de segurança. Se o projeto Supabase mudar, é preciso trocar o endereço em `config.js` e também em `connect-src`, no `vercel.json`; se não, o browser bloqueia a ligação. O JavaScript tem de estar em ficheiros próprios: a política de segurança não deixa correr código escrito dentro do HTML.

A política de privacidade e os termos (`privacidade.html` e `termos.html`) são rascunhos, com as partes por preencher a amarelo.

Só para doentes fictícios. O uso com pessoas reais exige antes tratar do RGPD e do regulamento dos dispositivos médicos.
