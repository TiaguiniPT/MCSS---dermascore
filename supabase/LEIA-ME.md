# Contas e dados partilhados

## Montar o servidor
1. Criar um projeto em [supabase.com](https://supabase.com), numa região da UE (por exemplo, Frankfurt).
2. No **SQL Editor**, correr por ordem os ficheiros de `migrations/` e depois `testes/acessos.sql`. Os testes acabam sem erro e não deixam dados.
3. Em **Authentication**:
   - pôr o endereço da app em *Site URL* e em *Redirect URLs* (hoje, `https://mcss-dermascore.vercel.app/`);
   - pôr a palavra-passe mínima em 10 caracteres;
   - ligar um serviço de email em *Emails → SMTP Settings*. O serviço incluído no Supabase só envia para a equipa do projeto, 2 emails por hora;
   - em *Emails → Confirm sign up*, trocar a ligação pelo código: `O seu código do DermaScore é {{ .Token }}`;
   - ligar *Confirm email*. Sem isto, nenhum médico consegue ativar a conta sozinho.
4. Preencher `DermaScore_PWA/config.js` com o *Project URL* e a chave *publishable*. Estes dois valores são públicos. A chave *secret*/*service_role* e a palavra-passe da base de dados nunca entram no repositório.

O médico cria a conta sozinho e ativa-a com o código que recebe por email (`criar_conta_medico`). Só são aceites emails das instituições em `dermascore.instituicoes`. Para juntar outra: `insert into dermascore.instituicoes(dominio, nome) values ('hospital.pt', 'Nome do hospital');` Cria as fichas e, em cada uma, **Dar acesso ao doente** gera o código do doente. O doente confirma também o seu email.

Em alternativa, no SQL Editor: `select public.convidar_medico('Dr.ª Nome Apelido');` cria um código de médico. Serve para quem não tem email da instituição, por exemplo nos testes: cria a conta em «Sou doente» e usa esse código.

## Regras de acesso
- O browser não acede às tabelas, só às funções do schema `public`. Cada função confirma quem pede.
- O médico só vê os doentes da sua equipa (`dermascore.equipa`); o doente só vê a sua ficha.
- O médico só recebe as fotografias e as tomas que o doente partilha (`dermascore.ve`).
- Só o doente dá ou retira autorizações, e as autoavaliações ficam sempre por validar.
- Ao validar, o médico pode corrigir; o que o doente enviou fica em `avaliacoes.original`.
- Consultas e alterações ficam no registo, que o doente vê e ninguém altera pela app. As consultas do mesmo médico contam uma vez por hora. As tomas não entram no registo, mas guardam a hora a que foram marcadas.

## Ainda não existe
- Confirmar que quem se regista é mesmo médico: o código prova que a pessoa tem email da instituição, mas outros funcionários também o podem ter. A solução mais segura é o hospital dar a lista dos médicos.
- Segundo fator de autenticação para médicos.
- Ecrã para partilhar um doente com um colega. Por agora: `insert into dermascore.equipa(medico_id, doente_id) values (…)`.
- Análise de fotografias por IA na versão com contas.
