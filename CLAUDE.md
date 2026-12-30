# DermaScore: guia para o Claude

App de acompanhamento em dermatologia, para médico e doente. Calcula seis escalas de gravidade: PDAI, PASI, EASI, SALT, IHS4 e UAS7. Está em testes, **só com doentes fictícios**.

Este ficheiro é público, como todo o repositório: não pôr aqui nomes, emails, palavras-passe nem chaves.

## Manter este ficheiro atualizado
Cada alteração à app atualiza o CLAUDE.md no mesmo pull request, se mudar a estrutura, uma regra ou o "Estado atual". Corrigir o que deixou de ser verdade em vez de acrescentar notas ao fim.

## Onde está cada coisa
- `DermaScore_PWA/`: a app publicada. HTML, CSS e JavaScript simples, sem compilação nem dependências a instalar.
  - `index.html`: a página e todo o CSS da app.
  - `app.js`: escalas e cálculo (`SCALES`, `compute`), página inicial (`viewInicio`), ecrãs do médico (`viewMedico`), do doente (`viewDoente`) e Definições (`viewDef`), demonstração (`seed`).
  - `inicio-medico.webp` e `inicio-doente.webp`: ecrãs da demonstração usados na página inicial. Refazer quando o design mudar.
  - `entre-consultas.js`: avaliação pergunta a pergunta (`passos`), câmara com contorno (`camAbre`), lembretes (`lembra`) e mensagens (`ptMsgs`, `tabMsgs`). Carrega antes de `app.js`.
  - `servidor.js`: contas e chamadas ao Supabase. `supabase.js` é a biblioteca oficial, não editar.
  - `config.js`: endereço e chave pública do Supabase. Vazio, a app abre em demonstração, com dados só no browser. Também encaminha o endereço antigo, no GitHub Pages, para a Vercel.
  - `sw.js`: uso sem internet. Um ficheiro novo da app entra na lista `F`, e a versão `C` sobe.
  - `privacidade.html` e `termos.html`: rascunhos, com o que falta a amarelo.
- `supabase/`: base de dados, testes de acesso e instruções (`LEIA-ME.md`).
- `vercel.json`: publicação e política de segurança.

## Ver e testar
- Abrir localmente: `python3 -m http.server -d DermaScore_PWA 8000`. Para usar a demonstração, trabalhar numa cópia com `config.js` vazio e não enviar essa alteração.
- Antes de dizer que está pronto, experimentar no browser, em 360, 768, 1024 e 1440 px: guardar uma avaliação de cada escala, enviar uma autoavaliação, validar como médico, e confirmar que não há erros na consola.
- Alterações à base de dados: nova migração numerada em `supabase/migrations/`, e correr `supabase/testes/acessos.sql`.

## Regras que não se quebram
- **Um dia por preencher nunca bloqueia o dashboard semanal e nunca conta como zero.** No UAS7, 4 a 6 dias dão uma estimativa; menos de 4, não há pontuação.
- Uma autoavaliação em branco não é "sem doença", e fica por validar até o médico a rever.
- O doente escolhe, nas Definições, se o médico vê as fotografias e o registo das tomas. O filtro é feito no servidor. O que está escondido aparece ao médico como "não partilha", nunca como toma falhada, e nunca é apagado.
- Cada escala indica as fontes em `fontes` (o que prova, publicação, link). Uma fonte só entra depois de se abrir a publicação, ou outra que a cite, e confirmar os valores.
- No menu, o ecrã principal do médico e o do doente chamam-se «Início», com o ícone de uma casa.
- As Definições têm uma sub-aba por tema (`DTABS`), com títulos formais. A sessão só termina aí, na sub-aba Conta, e pede sempre confirmação. Não há saída por inatividade. Ao entrar, quem desmarcar "Manter a sessão" sai também ao fechar o separador.
- A avaliação do doente mostra uma pergunta de cada vez, e o formulário completo continua a um toque. As duas formas preenchem os mesmos dados. Qualquer pergunta se pode saltar, e há um atalho para as fotografias. O que ficou por responder segue em `detail.falta`, aparece ao médico e deixa a avaliação sem pontuação: nunca passa a zero sozinho.
- O aviso de uma toma não mostra o nome do medicamento, a não ser que o doente o escolha. Uma toma esquecida lembra sempre que não se tomam duas doses juntas.
- As mensagens não servem para urgências: o ecrã diz o prazo de resposta, o SNS 24 e o 112. «A pele piorou» leva à avaliação.
- O texto escrito por pessoas é sempre escapado antes de entrar no HTML.
- O médico cria a conta sozinho, com um código enviado por email, sem administrador nem aprovação. Só são aceites emails das instituições em `dermascore.instituicoes`, e é o servidor que decide. O doente precisa sempre do código do seu médico. `criar_conta_medico` recusa contas sem email confirmado por código.
- O browser só fala com as funções do schema `public`, nunca com as tabelas. Cada função confirma quem pede.
- As chaves `secret` e `service_role` e a palavra-passe da base de dados nunca entram no repositório.
- A política de segurança bloqueia JavaScript dentro do HTML e letras ou scripts de outros sites. Se o endereço do Supabase mudar, trocar em `config.js` e em `connect-src` no `vercel.json`.
- Nada de dados de pessoas reais até o RGPD e o regulamento dos dispositivos médicos estarem tratados.

## Design
- Direção tirada da skill `ui-ux-pro-max`: blocos de tamanhos diferentes (`.bento`, `.tile`), em que o mais importante ocupa mais espaço, sobre fundo ciano claro.
- Ciano escuro (`--acc`) para menu e botões. Verde, laranja e vermelho só para gravidade e estado, sempre com a categoria escrita. Por isso não se usa o verde que a skill sugere para botões.
- Noto Sans no texto e Figtree nos títulos, ambas locais. Contraste do texto de pelo menos 4,5. Ícones em SVG (`IC`), não emojis.
- Movimento segundo a skill `design-motion-principles`: até 0,5 s nos elementos e 0,7 s nas linhas dos gráficos, só ao mudar de ecrã ou de separador ou para confirmar uma ação. Nunca ao responder a uma escala, nunca em ciclo, nunca para quem usa o teclado. Os números da pontuação não são animados, para não mostrar valores errados.
- Exceção na página inicial (`animaInicio`): os blocos aparecem ao descer e os desenhos repetem-se, só enquanto estão à vista e com um botão para os parar. Os ecrãs clínicos não têm nada disto.
- Os botões brilham ao carregar (`.brilho`), exceto as respostas das escalas.
- Nunca obrigar a andar para o lado: listas que abrem ou cartões em vez de tabelas largas.
- Respeitar `prefers-reduced-motion`. Tudo o que se clica funciona também com o teclado.
- Mudanças visíveis e com carácter, sem retirar funções nem legibilidade.

## Como trabalhar
- Textos da app, documentação e pull requests em português europeu, em frases simples.
- Mostrar uma pré-visualização antes de aceitar uma mudança visual. Fazer commit só quando a pessoa responsável der luz verde. Aceitar um pull request em `main` publica logo o site, por isso precisa também de um sim.
- Skills, quando estiverem instaladas: `ui-ux-pro-max` e `frontend-design` nas mudanças visuais, `design-motion-principles` nas animações; de `superpowers`, `brainstorming` e `writing-plans` antes de uma função nova, `systematic-debugging` nos erros e `verification-before-completion` antes de dar algo por feito. As regras deste ficheiro ganham às das skills.
- Código ou letras de terceiros só depois de verificar a licença, e com ela incluída.

## Estado atual (29 de dezembro de 2026)
- Publicado em https://mcss-dermascore.vercel.app/, com contas de médico e doente num projeto Supabase de testes.
- Falta:
  - Mensagens no servidor: só existem na demonstração. Precisam de migração, funções no Supabase e de se decidir quem responde e em que prazo. Sem isso, o separador não aparece na versão com contas.
  - Lembretes com a app fechada: precisam de um serviço de envio (Web Push) e, no iPhone, da app no ecrã principal. Por agora só avisam com a app aberta.
  - Câmara com contorno: já experimentada com uma conta de teste; falta ver noutros modelos de telemóvel.
  - Recuperação de palavra-passe por email: nunca testada, faltam os Redirect URLs e o serviço de email (SMTP).
  - Registo de médicos por email: antes de publicar, ligar o SMTP, pôr `{{ .Token }}` no modelo *Confirm sign up*, ligar *Confirm email* e aplicar a migração 0004.
  - Confirmar que quem se regista é médico, antes de haver doentes reais: o email da instituição também pode ser usado por outros funcionários.
  - Segundo fator para médicos, e decidir se a sessão deve fechar por inatividade antes de haver doentes reais.
  - Ecrã para partilhar um doente com um colega.
  - Análise de fotografias por IA na versão com contas.
  - Textos legais: preencher o que está a amarelo (bases legais, prazos, menores, acordos com fornecedores, condições das escalas) e revisão por jurista ou encarregado de proteção de dados. O responsável e o contacto já lá estão, mas só para a fase de teste.
