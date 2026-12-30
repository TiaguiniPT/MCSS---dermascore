-- Testes das regras de acesso. Correr no editor de SQL do Supabase ou com psql, depois da migração.
-- Usa dois médicos e dois doentes inventados e desfaz tudo no fim. Se algo falhar, para com "FALHOU: …".
begin;
create function pg_temp.entra(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', u::text, true) $$;
create function pg_temp.recusa(q text, porque text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then return; end;
  raise exception 'FALHOU: devia ser recusado: %', porque;
end $$;
create function pg_temp.certo(ok boolean, o_que text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; end $$;

do $$
declare m1 uuid := gen_random_uuid(); m2 uuid := gen_random_uuid(); m3 uuid := gen_random_uuid(); u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid();
  a2 uuid; a3 uuid; mail text;
  c1 text; c2 text; cd1 text; cd2 text; d1 uuid; d2 uuid; f jsonb; a uuid; med uuid;
  det jsonb := '{"pct":{"topo":10,"dir":0,"esq":0,"post":0}}'; foto jsonb := '[{"dados":"data:image/jpeg;base64,AAAA"}]';
begin
  insert into auth.users(id, email) select x, x || '@teste.invalid' from unnest(array[m1,m2,u1,u2]) x;
  c1 := public.convidar_medico('Médica Um'); c2 := public.convidar_medico('Médico Dois');
  set local role authenticated;

  -- Contas e convites
  perform pg_temp.entra(m1);
  perform pg_temp.recusa('select public.lista_doentes()', 'conta sem convite lê dados');
  perform pg_temp.recusa('select public.convidar_medico(''Eu'')', 'utilizador cria convites de médico');
  perform pg_temp.recusa('select public.usar_convite(''0000-0000-0000-0000'')', 'código inventado');
  perform public.usar_convite(lower(c1));
  perform pg_temp.entra(m2);
  perform pg_temp.recusa(format('select public.usar_convite(%L)', c1), 'código usado duas vezes');
  perform public.usar_convite(c2);
  d2 := (public.criar_doente('Doente Dois','1990-01-01','Alopecia areata','9999992','999999992')->'doente'->>'id')::uuid;
  cd2 := public.convidar_doente(d2)->>'codigo';
  perform pg_temp.entra(m1);
  d1 := (public.criar_doente('Doente Um','1980-01-01','Alopecia areata','9999991','999999991')->'doente'->>'id')::uuid;
  perform pg_temp.recusa('select public.criar_doente(''Outro Nome'',''1980-01-01'',''Alopecia areata'',''9999991'',''999999993'')', 'nº de processo repetido');
  cd1 := public.convidar_doente(d1)->>'codigo';
  perform pg_temp.entra(u1); perform public.usar_convite(cd1);
  perform pg_temp.recusa(format('select public.usar_convite(%L)', cd2), 'uma conta com duas fichas');
  perform pg_temp.entra(u2); perform public.usar_convite(cd2);

  -- Nada direto nas tabelas
  perform pg_temp.recusa('select * from dermascore.doentes', 'leitura direta das tabelas');
  perform pg_temp.recusa('insert into dermascore.registo(quem,o_que) values (''x'',''y'')', 'escrita direta no registo');
  perform pg_temp.recusa(format('select dermascore.monta_ficha(%L)', d1), 'função interna');

  -- Doente: só a sua ficha, e nada do que é do médico
  perform pg_temp.entra(u1);
  perform pg_temp.certo(public.ficha(d2)->'doente'->>'id' = d1::text, 'o doente recebe sempre a sua própria ficha');
  perform pg_temp.recusa('select public.lista_doentes()', 'doente vê a lista');
  perform pg_temp.recusa(format('select public.adicionar_sugestao(%L,''Outro'',''x'')', d1), 'doente escreve recomendações');
  perform pg_temp.recusa(format('select public.guardar_medicamento(%L,null,''{}'')', d1), 'doente altera medicação');
  perform pg_temp.recusa(format('select public.convidar_doente(%L)', d1), 'doente cria convites');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,4,''{}'',%L,'''',null)', det), 'autoavaliação antes de confirmar a informação');
  perform public.confirmar_informacao(false);
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,4,''{}'',%L,'''',%L)', det, foto), 'fotografia sem autorização');
  perform public.autorizar_fotos(true);
  f := public.guardar_avaliacao(d2, '2001-01-01', 4, '{"Topo (vértice)":4}', det, 'olá', foto);
  a := (f->'ass'->0->>'id')::uuid;
  perform pg_temp.certo(f->'doente'->>'id' = d1::text and f->'ass'->0->>'status' = 'pendente' and f->'ass'->0->>'date' > '2001-01-01', 'autoavaliação fica na própria ficha, por validar, com a data de hoje');
  perform pg_temp.recusa(format('select public.validar_avaliacao(%L,current_date,0,''{}'',%L,'''',null)', a, det), 'doente valida a sua avaliação');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,4,''{"<img>":1}'',%L,'''',null)', det), 'HTML nos subtotais');
  perform pg_temp.recusa('select public.guardar_avaliacao(null,null,4,''{}'',''{"pct":{"topo":"<img src=x>"}}'','''',null)', 'texto no formulário');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,4,''{}'',%L,'''',''[{"dados":"x\" onerror=alert(1)"}]'')', det), 'fotografia que não é JPEG');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,101,''{}'',%L,'''',null)', det), 'pontuação acima do máximo');
  perform pg_temp.entra(u2);
  perform pg_temp.recusa(format('select public.fotografias(%L)', a), 'doente vê fotografias de outro');

  -- Médico: só os seus doentes
  perform pg_temp.entra(m2);
  perform pg_temp.certo(jsonb_array_length(public.lista_doentes()) = 1, 'a lista só tem os próprios doentes');
  perform pg_temp.recusa(format('select public.ficha(%L)', d1), 'médico abre ficha de outro');
  perform pg_temp.recusa(format('select public.fotografias(%L)', a), 'médico vê fotografias de doente de outro');
  perform pg_temp.recusa(format('select public.validar_avaliacao(%L,current_date,0,''{}'',%L,'''',null)', a, det), 'médico valida doente de outro');
  perform pg_temp.recusa(format('select public.convidar_doente(%L)', d1), 'médico cria acesso a doente de outro');
  perform pg_temp.recusa(format('select public.desligar_conta(%L)', d1), 'médico desliga doente de outro');
  perform pg_temp.recusa(format('select public.registar_exportacao(%L)', d1), 'médico exporta doente de outro');
  perform pg_temp.entra(m1);
  perform pg_temp.recusa('select public.confirmar_informacao(true)', 'médico consente pelo doente');
  perform pg_temp.recusa('select public.autorizar_fotos(true)', 'médico autoriza fotografias pelo doente');
  f := public.guardar_medicamento(d1, null, '{"nome":"Minoxidil","dose":"1 ml","via":"Oral","freq":"h12","hora":"08:00","dia":1,"inicio":"2026-01-01","fim":null,"desc":""}');
  med := (f->'meds'->0->>'id')::uuid;
  perform pg_temp.recusa(format('select public.registar_toma(%L,''x'')', med), 'médico regista tomas');
  f := public.ficha(d1);
  perform pg_temp.certo(jsonb_array_length(public.ficha(d1)->'log') = jsonb_array_length(f->'log') and f->'log' @> '[{"who":"Médica Um","what":"Consultou a ficha clínica"}]', 'a consulta fica no registo, uma vez por hora');
  f := public.validar_avaliacao(a, current_date, 2, '{}', '{"pct":{"topo":5,"dir":0,"esq":0,"post":0}}', '', jsonb_build_array(jsonb_build_object('id', f->'ass'->0->'fotos'->>0)));
  perform pg_temp.certo(f->'ass'->0->>'status' = 'validada' and jsonb_array_length(f->'ass'->0->'fotos') = 1, 'validação guarda a fotografia');
  perform pg_temp.recusa(format('select public.validar_avaliacao(%L,current_date,0,''{}'',%L,'''',null)', a, det), 'validar duas vezes');

  -- UAS7: semanas incompletas
  f := public.criar_doente('Doente Três','1990-01-01','Urticária crónica espontânea','9999994','999999994'); d1 := (f->'doente'->>'id')::uuid;
  f := public.guardar_avaliacao(d1, current_date, null, '{}', '{"days":[[1,2],[0,0],[1,null],[null,null],[null,null],[null,null],[null,null]]}', '', null);
  perform pg_temp.certo(f->'ass'->0->'total' = 'null' and f->'ass'->0->>'days' = '2', 'menos de 4 dias: guarda sem pontuação');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(%L,current_date,11,''{}'',''{"days":[[1,2],[0,0],[1,null],[null,null],[null,null],[null,null],[null,null]]}'','''',null)', d1), 'pontuação com menos de 4 dias');
  d1 := (select (x->>'id')::uuid from jsonb_array_elements(public.lista_doentes()) x where x->>'proc' = '9999991');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(%L,current_date,null,''{}'',%L,'''',null)', d1, det), 'outra escala sem pontuação');

  -- Tomas e fim de acesso
  perform pg_temp.entra(u2); perform public.confirmar_informacao(false);
  perform pg_temp.recusa(format('select public.registar_toma(%L,%L)', med, to_char(now(),'YYYY-MM-DD') || ' 08:00'), 'doente regista toma de outro');
  perform pg_temp.entra(u1); f := public.registar_toma(med, to_char(now(),'YYYY-MM-DD') || ' 08:00');
  perform pg_temp.certo(jsonb_array_length(f->'meds'->0->'tomas') = 1, 'toma registada');

  -- O doente escolhe o que o médico vê; esconder nunca apaga
  perform pg_temp.entra(m1);
  perform pg_temp.recusa('select public.partilhar_tomas(false)', 'médico muda as escolhas do doente');
  perform pg_temp.certo(jsonb_array_length(public.ficha(d1)->'meds'->0->'tomas') = 1, 'médico vê as tomas partilhadas');
  perform pg_temp.entra(u1); perform public.autorizar_fotos(false); f := public.partilhar_tomas(false);
  perform pg_temp.certo(jsonb_array_length(f->'meds'->0->'tomas') = 1 and jsonb_array_length(f->'ass'->0->'fotos') = 1, 'o doente continua a ver o que é seu');
  perform pg_temp.certo(public.fotografias(a) <> '{}', 'o doente continua a abrir as suas fotografias');
  a2 := (public.guardar_avaliacao(null, null, 4, '{}', det, '', null)->'ass'->1->>'id')::uuid;
  perform pg_temp.entra(m1); f := public.ficha(d1);
  perform pg_temp.certo(f->'meds'->0->'tomas' = '[]' and f->'ass'->0->'fotos' = '[]' and f->'cons'->>'tomas' = 'false', 'médico não vê o que o doente escondeu');
  perform pg_temp.certo(public.fotografias(a) = '{}', 'médico não abre fotografias escondidas');
  f := (select x from jsonb_array_elements(public.lista_doentes()) x where x->>'id' = d1::text);
  perform pg_temp.certo(f->'cons'->>'tomas' = 'false' and f->'cons'->'fotos' = 'null' and f->'meds'->0->'tomas' = '[]', 'a lista respeita as escolhas');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(%L,current_date,4,''{}'',%L,'''',%L)', d1, det, foto), 'médico junta fotografias sem autorização');
  perform pg_temp.entra(u1); perform public.autorizar_fotos(true); perform public.guardar_avaliacao(null, null, 4, '{}', det, 'com foto', foto);
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,0,''{}'',%L,'''',null)', det || '{"falta":{"pct_dir":1}}'), 'pergunta por responder conta como zero');
  perform pg_temp.recusa(format('select public.guardar_avaliacao(null,null,null,''{}'',%L,'''',null)', det), 'avaliação completa sem pontuação');
  f := public.guardar_avaliacao(null, null, null, '{}', det || '{"falta":{"pct_dir":1}}', 'incompleta', null);
  perform pg_temp.certo((select x->'total' = 'null' and x->'detail' ? 'falta' from jsonb_array_elements(f->'ass') x where x->>'note' = 'incompleta'), 'guarda o que ficou por responder, sem pontuação');
  a3 := (select (x->>'id')::uuid from jsonb_array_elements(public.ficha()->'ass') x where x->>'note' = 'com foto'); perform public.autorizar_fotos(false);
  perform pg_temp.entra(m1); perform public.validar_avaliacao(a3, current_date, 4, '{}', det, '', '[]');
  perform pg_temp.entra(u1); perform public.autorizar_fotos(true); perform public.partilhar_tomas(true);
  perform pg_temp.certo(public.fotografias(a3) <> '{}', 'validar sem ver as fotografias não as apaga');
  perform pg_temp.entra(m1); f := public.ficha(d1);
  perform pg_temp.certo(jsonb_array_length(f->'meds'->0->'tomas') = 1 and public.fotografias(a) <> '{}', 'ao voltar a partilhar, o médico volta a ver');
  perform pg_temp.entra(u1);
  perform pg_temp.certo(jsonb_array_length(public.apagar_fotografias()->'ass'->0->'fotos') = 0, 'doente apaga as suas fotografias');
  perform pg_temp.entra(m1); perform public.desligar_conta(d1);
  perform pg_temp.entra(u1); perform pg_temp.recusa('select public.ficha()', 'conta desligada continua a ver');

  -- O médico cria a conta sozinho, mas só depois de confirmar o email com o código
  reset role;
  insert into auth.users(id, email) values (m3, m3 || '@teste.invalid');
  set local role authenticated; perform pg_temp.entra(m3);
  perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'email por confirmar');
  reset role; update auth.users set email_confirmed_at = now() where id = m3; set local role authenticated;
  perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'confirmado sem ter sido enviado nenhum código');
  reset role; update auth.users set confirmation_sent_at = now() where id = m3; set local role authenticated;
  perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'email de fora da instituição');
  foreach mail in array array['a@chsj.min-saude.pt.exemplo.com','a@xchsj.min-saude.pt','a@sub.chsj.min-saude.pt','a@min-saude.pt','chsj.min-saude.pt@exemplo.com','a@chsj-min-saude.pt'] loop
    reset role; update auth.users set email = mail where id = m3; set local role authenticated;
    perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'imitação do email da instituição: ' || mail);
  end loop;
  reset role; update auth.users set email = 'Medica.Tres@CHSJ.min-saude.pt' where id = m3; set local role authenticated;
  perform pg_temp.recusa('select * from dermascore.instituicoes', 'ler a tabela das instituições');
  perform pg_temp.recusa('select public.criar_conta_medico(''Médica'')', 'nome sem apelido');
  perform pg_temp.certo(public.criar_conta_medico('  Médica   Três ')->>'nome' = 'Médica Três', 'médico ativa a conta sozinho');
  perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'conta ativada duas vezes');
  perform pg_temp.certo(jsonb_array_length(public.lista_doentes()) = 0, 'médico novo não vê doentes de ninguém');
  perform pg_temp.recusa(format('select public.ficha(%L)', d1), 'médico novo abre a ficha de um doente de outro');
  perform pg_temp.entra(u2); perform pg_temp.recusa('select public.criar_conta_medico(''Doente Dois'')', 'conta sem email confirmado passa a médico');

  -- Sem sessão, e registo intocável
  set local role anon; perform set_config('request.jwt.claims', '{"role":"anon"}', true), set_config('request.jwt.claim.sub', '', true);
  perform pg_temp.recusa('select public.ficha()', 'sem sessão'); perform pg_temp.recusa('select public.criar_conta_medico(''Médica Três'')', 'sem sessão'); perform pg_temp.recusa('select public.eu()', 'sem sessão');
  reset role;
  perform pg_temp.recusa('delete from dermascore.registo', 'apagar o registo');
  perform pg_temp.certo((select original->>'total' from dermascore.avaliacoes where id = a) = '4', 'guarda o original do doente');
  raise notice 'Tudo certo.';
end $$;
rollback;
