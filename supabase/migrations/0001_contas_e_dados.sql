-- DermaScore: contas, permissões e dados partilhados.
--
-- Regra de base: ninguém lê nem escreve diretamente nas tabelas. O browser só pode chamar as
-- funções do schema "public" definidas aqui, e cada uma confirma quem está a pedir, verifica se
-- pode e deixa o acesso no registo. As tabelas estão no schema "dermascore", que a API não expõe.

create schema dermascore;
revoke all on schema dermascore from public;

/* ===================== TABELAS ===================== */

create table dermascore.doentes(
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(nome) between 3 and 120),
  nasc date not null,
  dx text not null,
  sc text not null check (sc in ('PDAI','PASI','EASI','SALT','IHS4','UAS7')),
  proc text not null unique check (proc ~ '^[0-9]{7}$'),
  utente text not null unique check (utente ~ '^[0-9]{9}$'),
  criado_em timestamptz not null default now()
);

create table dermascore.perfis(
  user_id uuid primary key references auth.users(id) on delete cascade,
  papel text not null check (papel in ('medico','doente')),
  nome text not null,
  doente_id uuid unique references dermascore.doentes(id) on delete cascade,
  criado_em timestamptz not null default now(),
  check ((papel = 'doente') = (doente_id is not null))
);

-- Que médicos seguem que doentes.
create table dermascore.equipa(
  medico_id uuid not null references dermascore.perfis(user_id) on delete cascade,
  doente_id uuid not null references dermascore.doentes(id) on delete cascade,
  desde timestamptz not null default now(),
  primary key (medico_id, doente_id)
);

-- Do código só se guarda o hash: quem vir a tabela não consegue usar um convite.
create table dermascore.convites(
  id uuid primary key default gen_random_uuid(),
  codigo_hash bytea not null unique,
  papel text not null check (papel in ('medico','doente')),
  nome text not null,
  doente_id uuid references dermascore.doentes(id) on delete cascade,
  expira timestamptz not null,
  usado_em timestamptz,
  check ((papel = 'doente') = (doente_id is not null))
);

create table dermascore.consentimentos(
  doente_id uuid primary key references dermascore.doentes(id) on delete cascade,
  info date not null,
  fotos date,
  ia date
);

create table dermascore.avaliacoes(
  id uuid primary key default gen_random_uuid(),
  doente_id uuid not null references dermascore.doentes(id) on delete cascade,
  data date not null,
  total numeric,                -- vazio só no UAS7 com menos de 4 dias preenchidos
  sub jsonb not null,
  detail jsonb not null,
  nota text not null default '',
  origem text not null check (origem in ('medico','doente')),
  estado text not null check (estado in ('pendente','validada')),
  original jsonb,               -- o que o doente enviou, antes da revisão do médico
  autor uuid,
  validado_por uuid,
  criado_em timestamptz not null default now()
);
create index on dermascore.avaliacoes(doente_id);

create table dermascore.fotos(
  id uuid primary key default gen_random_uuid(),
  avaliacao_id uuid not null references dermascore.avaliacoes(id) on delete cascade,
  ordem int not null,
  dados text not null check (length(dados) <= 2000000 and dados ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$')
);
create index on dermascore.fotos(avaliacao_id);

create table dermascore.medicamentos(
  id uuid primary key default gen_random_uuid(),
  doente_id uuid not null references dermascore.doentes(id) on delete cascade,
  nome text not null check (length(nome) between 1 and 120),
  dose text not null check (length(dose) between 1 and 80),
  via text not null check (via in ('Oral','Tópica (pele)','Subcutânea (injeção)','Intravenosa','Inalatória','Outra')),
  freq text not null check (freq in ('h6','h8','h12','h24','week','2week','sos')),
  hora text not null check (hora ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  dia int not null check (dia between 0 and 6),
  inicio date not null,
  fim date,
  descr text not null default '' check (length(descr) <= 2000),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  check (fim is null or fim >= inicio)
);
create index on dermascore.medicamentos(doente_id);

create table dermascore.tomas(
  medicamento_id uuid not null references dermascore.medicamentos(id) on delete cascade,
  quando text not null check (quando ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2} ([01][0-9]|2[0-3]):[0-5][0-9]$'),
  registada_em timestamptz not null default now(),
  primary key (medicamento_id, quando)
);

create table dermascore.sugestoes(
  id uuid primary key default gen_random_uuid(),
  doente_id uuid not null references dermascore.doentes(id) on delete cascade,
  data date not null,
  cat text not null check (length(cat) between 1 and 60),
  txt text not null check (length(txt) between 1 and 2000),
  criado_em timestamptz not null default now()
);
create index on dermascore.sugestoes(doente_id);

-- Registo de acessos. Só cresce: não se altera nem se apaga (ver trigger).
create table dermascore.registo(
  id bigint generated always as identity primary key,
  doente_id uuid,
  user_id uuid,
  quando timestamptz not null default now(),
  quem text not null,
  o_que text not null
);
create index on dermascore.registo(doente_id, id);

create function dermascore.registo_fixo() returns trigger language plpgsql set search_path = '' as $$
begin raise exception 'O registo de acessos não pode ser alterado.'; end $$;
create trigger registo_fixo before update or delete or truncate on dermascore.registo
  for each statement execute function dermascore.registo_fixo();

-- Segunda barreira: mesmo que alguém dê acesso ao schema por engano, sem políticas nada é visível.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'dermascore' loop
    execute format('alter table dermascore.%I enable row level security', t);
  end loop;
end $$;

/* ===================== FUNÇÕES INTERNAS ===================== */

create function dermascore.hoje() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'Europe/Lisbon')::date $$;

create function dermascore.eu_perfil() returns dermascore.perfis language plpgsql stable set search_path = '' as $$
declare p dermascore.perfis;
begin
  select * into p from dermascore.perfis where user_id = auth.uid();
  if p.user_id is null then raise exception 'A sua conta ainda não está ativada.'; end if;
  return p;
end $$;

-- Confirma que quem pede é da equipa do doente. A mensagem é igual para "não existe" e "não é seu".
create function dermascore.exige_medico(p_doente uuid) returns dermascore.perfis language plpgsql stable set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil();
begin
  if p.papel <> 'medico' or not exists(select 1 from dermascore.equipa e where e.medico_id = p.user_id and e.doente_id = p_doente)
  then raise exception 'Não tem acesso a este doente.'; end if;
  return p;
end $$;

create function dermascore.exige_doente() returns dermascore.perfis language plpgsql stable set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil();
begin
  if p.papel <> 'doente' then raise exception 'Só o próprio doente pode fazer isto.'; end if;
  return p;
end $$;

create function dermascore.exige_info(p_doente uuid) returns void language plpgsql stable set search_path = '' as $$
begin
  if not exists(select 1 from dermascore.consentimentos where doente_id = p_doente)
  then raise exception 'Confirme primeiro a informação sobre os seus dados.'; end if;
end $$;

create function dermascore.anotar(p dermascore.perfis, p_doente uuid, p_oque text) returns void language sql set search_path = '' as $$
  insert into dermascore.registo(doente_id, user_id, quem, o_que)
  values (p_doente, p.user_id, case when p.papel = 'doente' then 'O próprio doente' else p.nome end, p_oque);
$$;

-- Uma consulta do mesmo médico ao mesmo doente conta uma vez por hora, para as atualizações
-- automáticas do ecrã não encherem o registo.
create function dermascore.anotar_consulta(p dermascore.perfis, p_doente uuid) returns void language plpgsql set search_path = '' as $$
begin
  if p.papel = 'medico' and not exists(select 1 from dermascore.registo r where r.doente_id = p_doente
      and r.user_id = p.user_id and r.o_que = 'Consultou a ficha clínica' and r.quando > now() - interval '1 hour')
  then perform dermascore.anotar(p, p_doente, 'Consultou a ficha clínica'); end if;
end $$;

-- O detalhe das escalas só pode ter números, sim/não e vazios: nada de texto que o browser do médico interprete.
create function dermascore.so_numeros(j jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  case jsonb_typeof(j)
    when 'number','boolean','null' then return true;
    when 'array' then
      for v in select * from jsonb_array_elements(j) loop if not dermascore.so_numeros(v) then return false; end if; end loop;
      return true;
    when 'object' then
      for k, v in select * from jsonb_each(j) loop
        if k !~ '^[A-Za-z0-9_]{1,30}$' or not dermascore.so_numeros(v) then return false; end if; end loop;
      return true;
    else return false;
  end case;
end $$;

create function dermascore.num(n numeric) returns text language sql immutable set search_path = '' as
$$ select replace(trim_scale(n)::text, '.', ',') $$;

-- UAS7: quantos dias têm as duas respostas. Nas outras escalas não se aplica (null).
create function dermascore.dias(p_sc text, p_detail jsonb) returns int language sql immutable set search_path = '' as $$
  select case when p_sc = 'UAS7' then (select count(*)::int from jsonb_array_elements(p_detail->'days') d
    where jsonb_typeof(d->0) = 'number' and jsonb_typeof(d->1) = 'number') end;
$$;

create function dermascore.pontuacao(p_total numeric, p_dias int) returns text language sql immutable set search_path = '' as $$
  select case when p_total is null then 'sem pontuação' when p_dias < 7 then '≈ ' || dermascore.num(p_total) else dermascore.num(p_total) end
    || case when p_dias < 7 then ', ' || p_dias || ' de 7 dias' else '' end;
$$;

create function dermascore.valida_escala(p_sc text, p_total numeric, p_sub jsonb, p_detail jsonb, p_nota text) returns void
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; mx numeric := case p_sc when 'PDAI' then 250 when 'PASI' then 72 when 'EASI' then 72 when 'SALT' then 100 when 'UAS7' then 42 else 10000 end;
begin
  if p_detail is null or jsonb_typeof(p_detail) <> 'object' or length(p_detail::text) > 8000 or not dermascore.so_numeros(p_detail)
  then raise exception 'Formulário da escala inválido.'; end if;
  if p_sc = 'UAS7' then
    if jsonb_typeof(p_detail->'days') is distinct from 'array' or jsonb_array_length(p_detail->'days') <> 7 then raise exception 'Formulário da escala inválido.'; end if;
  elsif p_detail::text ~ 'null' then raise exception 'Formulário da escala inválido.'; end if;
  -- Semana com menos de 4 dias não tem pontuação; em todos os outros casos é obrigatória.
  if (p_total is null) <> (coalesce(dermascore.dias(p_sc, p_detail), 7) < 4) or p_total < 0 or p_total > mx
  then raise exception 'Pontuação fora dos limites da escala.'; end if;
  if p_sub is null or jsonb_typeof(p_sub) <> 'object' or length(p_sub::text) > 2000 then raise exception 'Formulário da escala inválido.'; end if;
  for k, v in select * from jsonb_each(p_sub) loop
    if k ~ '[<>&"'']' or jsonb_typeof(v) <> 'number' then raise exception 'Formulário da escala inválido.'; end if;
  end loop;
  if length(coalesce(p_nota,'')) > 2000 then raise exception 'A nota é demasiado longa (máximo 2000 caracteres).'; end if;
end $$;

create function dermascore.valida_data(p_data date) returns void language plpgsql stable set search_path = '' as $$
begin
  if p_data is null or p_data < date '2000-01-01' or p_data > dermascore.hoje() + 1 then raise exception 'Data inválida.'; end if;
end $$;

-- p_fotos: lista de {"id": …} (fotografia já guardada) ou {"dados": "data:image/jpeg…"} (nova).
create function dermascore.guarda_fotos(p_doente uuid, p_aval uuid, p_fotos jsonb) returns int language plpgsql set search_path = '' as $$
declare f jsonb; n int := 0; novas int := 0; ficam uuid[];
begin
  p_fotos := coalesce(p_fotos, '[]'::jsonb);
  if jsonb_typeof(p_fotos) <> 'array' or jsonb_array_length(p_fotos) > 8 then raise exception 'Máximo de 8 fotografias por avaliação.'; end if;
  select coalesce(array_agg((x->>'id')::uuid), '{}') into ficam from jsonb_array_elements(p_fotos) x where x ? 'id';
  delete from dermascore.fotos where avaliacao_id = p_aval and not (id = any(ficam));
  for f in select * from jsonb_array_elements(p_fotos) loop
    n := n + 1;
    if f ? 'id' then update dermascore.fotos set ordem = n where id = (f->>'id')::uuid and avaliacao_id = p_aval;
    else
      if novas = 0 and not exists(select 1 from dermascore.consentimentos where doente_id = p_doente and fotos is not null)
      then raise exception 'O doente não autorizou o registo de fotografias.'; end if;
      insert into dermascore.fotos(avaliacao_id, ordem, dados) values (p_aval, n, f->>'dados');
      novas := novas + 1;
    end if;
  end loop;
  return novas;
end $$;

create function dermascore.com_fotos(n int) returns text language sql immutable set search_path = '' as
$$ select case when n = 0 then '' when n = 1 then ' com 1 fotografia' else ' com ' || n || ' fotografias' end $$;

create function dermascore.novo_convite(p_papel text, p_nome text, p_doente uuid) returns text language plpgsql set search_path = '' as $$
declare h text := replace(gen_random_uuid()::text, '-', ''); c text;
begin
  c := upper(substr(h, 1, 8) || right(h, 8));  -- 64 bits aleatórios
  insert into dermascore.convites(codigo_hash, papel, nome, doente_id, expira)
  values (sha256(convert_to(c, 'UTF8')), p_papel, p_nome, p_doente, now() + interval '7 days');
  return regexp_replace(c, '(.{4})(.{4})(.{4})(.{4})', '\1-\2-\3-\4');
end $$;

-- Tudo o que a app mostra de um doente, exceto o conteúdo das fotografias (ver public.fotografias).
create function dermascore.monta_ficha(p_doente uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'doente', jsonb_build_object('id', d.id, 'nome', d.nome, 'nasc', d.nasc, 'dx', d.dx, 'sc', d.sc, 'proc', d.proc, 'utente', d.utente),
    'conta', case when exists(select 1 from dermascore.perfis where doente_id = d.id) then 'ativa'
                  when exists(select 1 from dermascore.convites where doente_id = d.id and usado_em is null and expira > now()) then 'convidado'
                  else 'sem conta' end,
    'cons', (select jsonb_build_object('info', c.info, 'fotos', c.fotos, 'ia', c.ia) from dermascore.consentimentos c where c.doente_id = d.id),
    'ass', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'date', a.data, 'total', a.total, 'days', dermascore.dias(d.sc, a.detail), 'sub', a.sub, 'detail', a.detail,
              'note', a.nota, 'origem', a.origem, 'status', a.estado,
              'fotos', coalesce((select jsonb_agg(f.id order by f.ordem) from dermascore.fotos f where f.avaliacao_id = a.id), '[]'::jsonb))
              order by a.data, a.criado_em) from dermascore.avaliacoes a where a.doente_id = d.id), '[]'::jsonb),
    'meds', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'dose', m.dose, 'via', m.via, 'freq', m.freq, 'hora', m.hora,
              'dia', m.dia, 'inicio', m.inicio, 'fim', m.fim, 'desc', m.descr, 'ativo', m.ativo,
              'tomas', coalesce((select jsonb_agg(t.quando) from dermascore.tomas t where t.medicamento_id = m.id), '[]'::jsonb))
              order by m.criado_em) from dermascore.medicamentos m where m.doente_id = d.id), '[]'::jsonb),
    'sug', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'date', s.data, 'cat', s.cat, 'txt', s.txt) order by s.criado_em)
              from dermascore.sugestoes s where s.doente_id = d.id), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('ts', to_char(r.quando at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI'), 'who', r.quem, 'what', r.o_que) order by r.id)
              from dermascore.registo r where r.doente_id = d.id), '[]'::jsonb))
  from dermascore.doentes d where d.id = p_doente;
$$;

/* ===================== API: CONTAS ===================== */

-- Quem sou eu? null = conta criada mas ainda sem convite usado.
create function public.eu() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('papel', papel, 'nome', nome, 'doente_id', doente_id) from dermascore.perfis where user_id = auth.uid();
$$;

create function public.usar_convite(p_codigo text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare c dermascore.convites; p dermascore.perfis; limpo text := upper(regexp_replace(coalesce(p_codigo,''), '[^0-9A-Za-z]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists(select 1 from dermascore.perfis where user_id = auth.uid()) then raise exception 'Esta conta já está ativada.'; end if;
  select * into c from dermascore.convites where codigo_hash = sha256(convert_to(limpo, 'UTF8')) and usado_em is null and expira > now() for update;
  if c.id is null then raise exception 'Código inválido, já usado ou fora de prazo. Peça um novo a quem lho deu.'; end if;
  if c.papel = 'doente' and exists(select 1 from dermascore.perfis where doente_id = c.doente_id) then raise exception 'Este doente já tem conta.'; end if;
  insert into dermascore.perfis(user_id, papel, nome, doente_id) values (auth.uid(), c.papel, c.nome, c.doente_id) returning * into p;
  update dermascore.convites set usado_em = now() where id = c.id;
  if c.papel = 'doente' then perform dermascore.anotar(p, c.doente_id, 'Ativou a sua conta'); end if;
  return public.eu();
end $$;

-- Só para o administrador, no editor de SQL: select public.convidar_medico('Dr.ª Inês Carvalho · Dermatologia');
create function public.convidar_medico(p_nome text) returns text language sql set search_path = '' as
$$ select dermascore.novo_convite('medico', p_nome, null) $$;

create function public.convidar_doente(p_doente uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_medico(p_doente); c text;
begin
  if exists(select 1 from dermascore.perfis where doente_id = p_doente) then raise exception 'Este doente já tem conta.'; end if;
  delete from dermascore.convites where doente_id = p_doente and usado_em is null;
  c := dermascore.novo_convite('doente', (select nome from dermascore.doentes where id = p_doente), p_doente);
  perform dermascore.anotar(p, p_doente, 'Criou um código de acesso para o doente');
  return jsonb_build_object('codigo', c, 'ficha', dermascore.monta_ficha(p_doente));
end $$;

-- Para quando o código foi parar à pessoa errada: corta o acesso da conta, sem apagar dados clínicos.
create function public.desligar_conta(p_doente uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_medico(p_doente);
begin
  delete from dermascore.perfis where doente_id = p_doente;
  delete from dermascore.convites where doente_id = p_doente and usado_em is null;
  perform dermascore.anotar(p, p_doente, 'Desligou a conta do doente');
  return dermascore.monta_ficha(p_doente);
end $$;

/* ===================== API: LEITURA ===================== */

-- Lista do médico: identificação e o mínimo para a pontuação e o ponto de alerta.
create function public.lista_doentes() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); r jsonb;
begin
  if p.papel <> 'medico' then raise exception 'Só para médicos.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome, 'nasc', d.nasc, 'dx', d.dx, 'sc', d.sc, 'proc', d.proc, 'utente', d.utente,
     'ass', coalesce((select jsonb_agg(jsonb_build_object('date', a.data, 'total', a.total, 'days', dermascore.dias(d.sc, a.detail), 'status', a.estado) order by a.data, a.criado_em)
              from dermascore.avaliacoes a where a.doente_id = d.id), '[]'::jsonb),
     'meds', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'freq', m.freq, 'hora', m.hora, 'dia', m.dia, 'inicio', m.inicio, 'fim', m.fim, 'ativo', m.ativo,
              'tomas', coalesce((select jsonb_agg(t.quando) from dermascore.tomas t where t.medicamento_id = m.id and t.quando >= (dermascore.hoje() - 8)::text), '[]'::jsonb)))
              from dermascore.medicamentos m where m.doente_id = d.id), '[]'::jsonb)) order by d.nome), '[]'::jsonb)
  into r from dermascore.doentes d join dermascore.equipa e on e.doente_id = d.id where e.medico_id = p.user_id;
  if not exists(select 1 from dermascore.registo where doente_id is null and user_id = p.user_id and quando > now() - interval '1 hour')
  then perform dermascore.anotar(p, null, 'Abriu a lista dos seus doentes'); end if;
  return r;
end $$;

create function public.ficha(p_doente uuid default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil();
begin
  if p.papel = 'doente' then p_doente := p.doente_id; else p := dermascore.exige_medico(p_doente); end if;
  perform dermascore.anotar_consulta(p, p_doente);
  return dermascore.monta_ficha(p_doente);
end $$;

create function public.fotografias(p_avaliacao uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); d uuid;
begin
  select doente_id into d from dermascore.avaliacoes where id = p_avaliacao;
  if p.papel = 'doente' then if d is distinct from p.doente_id then raise exception 'Não tem acesso a este doente.'; end if;
  else p := dermascore.exige_medico(d); end if;
  perform dermascore.anotar_consulta(p, d);
  return coalesce((select jsonb_object_agg(id, dados) from dermascore.fotos where avaliacao_id = p_avaliacao), '{}'::jsonb);
end $$;

/* ===================== API: MÉDICO ===================== */

create function public.criar_doente(p_nome text, p_nasc date, p_dx text, p_proc text, p_utente text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); d uuid; s text;
begin
  if p.papel <> 'medico' then raise exception 'Só para médicos.'; end if;
  s := case p_dx when 'Pênfigo vulgar' then 'PDAI' when 'Pênfigo foliáceo' then 'PDAI' when 'Psoríase em placas' then 'PASI' when 'Dermatite atópica' then 'EASI'
       when 'Alopecia areata' then 'SALT' when 'Hidradenite supurativa' then 'IHS4' when 'Urticária crónica espontânea' then 'UAS7' end;
  if s is null then raise exception 'Diagnóstico desconhecido.'; end if;
  if p_nasc is null or p_nasc > dermascore.hoje() or p_nasc < date '1900-01-01' then raise exception 'Indique uma data de nascimento válida.'; end if;
  begin
    insert into dermascore.doentes(nome, nasc, dx, sc, proc, utente) values (trim(p_nome), p_nasc, p_dx, s, p_proc, p_utente) returning id into d;
  exception when unique_violation then raise exception 'Já existe uma ficha com este nº de processo ou de utente. Se não a vê na sua lista, fale com o administrador.';
  end;
  insert into dermascore.equipa(medico_id, doente_id) values (p.user_id, d);
  perform dermascore.anotar(p, d, 'Criou a ficha do doente');
  return dermascore.monta_ficha(d);
end $$;

create function public.validar_avaliacao(p_avaliacao uuid, p_data date, p_total numeric, p_sub jsonb, p_detail jsonb, p_nota text, p_fotos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a dermascore.avaliacoes; p dermascore.perfis; s text;
begin
  select * into a from dermascore.avaliacoes where id = p_avaliacao for update;
  p := dermascore.exige_medico(a.doente_id);
  if a.estado <> 'pendente' then raise exception 'Esta avaliação já foi validada.'; end if;
  select sc into s from dermascore.doentes where id = a.doente_id;
  perform dermascore.valida_escala(s, p_total, p_sub, p_detail, p_nota);
  perform dermascore.valida_data(p_data);
  update dermascore.avaliacoes set data = p_data, total = p_total, sub = p_sub, detail = p_detail, nota = coalesce(p_nota,''), estado = 'validada',
    validado_por = p.user_id, original = jsonb_build_object('data', a.data, 'total', a.total, 'sub', a.sub, 'detail', a.detail, 'nota', a.nota)
  where id = a.id;
  perform dermascore.guarda_fotos(a.doente_id, a.id, p_fotos);
  perform dermascore.anotar(p, a.doente_id, format('Validou a autoavaliação (%s %s)', s, dermascore.pontuacao(p_total, dermascore.dias(s, p_detail))));
  return dermascore.monta_ficha(a.doente_id);
end $$;

create function public.guardar_medicamento(p_doente uuid, p_id uuid, p_med jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_medico(p_doente); m dermascore.medicamentos;
begin
  m.nome := trim(p_med->>'nome'); m.dose := trim(p_med->>'dose'); m.descr := coalesce(trim(p_med->>'desc'), '');
  if coalesce(m.nome,'') = '' or coalesce(m.dose,'') = '' then raise exception 'Preencha o nome e a dose.'; end if;
  if p_id is null then
    insert into dermascore.medicamentos(doente_id, nome, dose, via, freq, hora, dia, inicio, fim, descr)
    values (p_doente, m.nome, m.dose, p_med->>'via', p_med->>'freq', p_med->>'hora', (p_med->>'dia')::int, (p_med->>'inicio')::date, (p_med->>'fim')::date, m.descr);
  else
    update dermascore.medicamentos set nome = m.nome, dose = m.dose, via = p_med->>'via', freq = p_med->>'freq', hora = p_med->>'hora',
      dia = (p_med->>'dia')::int, inicio = (p_med->>'inicio')::date, fim = (p_med->>'fim')::date, descr = m.descr
    where id = p_id and doente_id = p_doente;
    if not found then raise exception 'Medicamento não encontrado.'; end if;
  end if;
  perform dermascore.anotar(p, p_doente, format('%s %s %s na medicação', case when p_id is null then 'Adicionou' else 'Alterou' end, m.nome, m.dose));
  return dermascore.monta_ficha(p_doente);
end $$;

create function public.suspender_medicamento(p_id uuid, p_ativo boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis; m dermascore.medicamentos;
begin
  select * into m from dermascore.medicamentos where id = p_id;
  p := dermascore.exige_medico(m.doente_id);
  update dermascore.medicamentos set ativo = p_ativo where id = p_id;
  perform dermascore.anotar(p, m.doente_id, format('%s %s %s', case when p_ativo then 'Retomou' else 'Suspendeu' end, m.nome, m.dose));
  return dermascore.monta_ficha(m.doente_id);
end $$;

create function public.adicionar_sugestao(p_doente uuid, p_cat text, p_txt text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_medico(p_doente);
begin
  insert into dermascore.sugestoes(doente_id, data, cat, txt) values (p_doente, dermascore.hoje(), p_cat, trim(p_txt));
  perform dermascore.anotar(p, p_doente, 'Adicionou uma recomendação');
  return dermascore.monta_ficha(p_doente);
end $$;

create function public.remover_sugestao(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis; d uuid;
begin
  select doente_id into d from dermascore.sugestoes where id = p_id;
  p := dermascore.exige_medico(d);
  delete from dermascore.sugestoes where id = p_id;
  perform dermascore.anotar(p, d, 'Removeu uma recomendação');
  return dermascore.monta_ficha(d);
end $$;

/* ===================== API: MÉDICO E DOENTE ===================== */

-- O médico regista uma avaliação validada; o doente envia uma autoavaliação, sempre por validar.
create function public.guardar_avaliacao(p_doente uuid, p_data date, p_total numeric, p_sub jsonb, p_detail jsonb, p_nota text, p_fotos jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); a uuid; s text; n int;
begin
  if p.papel = 'doente' then p_doente := p.doente_id; p_data := dermascore.hoje(); perform dermascore.exige_info(p_doente);
  else p := dermascore.exige_medico(p_doente); end if;
  select sc into s from dermascore.doentes where id = p_doente;
  perform dermascore.valida_escala(s, p_total, p_sub, p_detail, p_nota);
  perform dermascore.valida_data(p_data);
  insert into dermascore.avaliacoes(doente_id, data, total, sub, detail, nota, origem, estado, autor)
  values (p_doente, p_data, p_total, p_sub, p_detail, coalesce(p_nota,''), p.papel, case p.papel when 'medico' then 'validada' else 'pendente' end, p.user_id) returning id into a;
  n := dermascore.guarda_fotos(p_doente, a, p_fotos);
  perform dermascore.anotar(p, p_doente, case p.papel when 'medico' then format('Registou avaliação %s (%s)', s, dermascore.pontuacao(p_total, dermascore.dias(s, p_detail))) else 'Enviou uma autoavaliação' end || dermascore.com_fotos(n));
  return dermascore.monta_ficha(p_doente);
end $$;

create function public.registar_exportacao(p_doente uuid, p_avaliacao uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); d date;
begin
  if p.papel = 'doente' then perform dermascore.anotar(p, p.doente_id, 'Consultou e exportou os seus dados'); return; end if;
  p := dermascore.exige_medico(p_doente);
  select data into d from dermascore.avaliacoes where id = p_avaliacao and doente_id = p_doente;
  perform dermascore.anotar(p, p_doente, case when d is null then 'Exportou a ficha completa em HL7 FHIR' else 'Exportou a avaliação de ' || to_char(d, 'DD/MM/YYYY') || ' em HL7 FHIR' end);
end $$;

/* ===================== API: DOENTE ===================== */

create function public.registar_toma(p_medicamento uuid, p_quando text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_doente();
begin
  perform dermascore.exige_info(p.doente_id);
  if not exists(select 1 from dermascore.medicamentos where id = p_medicamento and doente_id = p.doente_id) then raise exception 'Medicamento não encontrado.'; end if;
  if left(p_quando, 10) < (dermascore.hoje() - 8)::text or left(p_quando, 10) > (dermascore.hoje() + 1)::text then raise exception 'Data da toma inválida.'; end if;
  insert into dermascore.tomas(medicamento_id, quando) values (p_medicamento, p_quando) on conflict do nothing;
  return dermascore.monta_ficha(p.doente_id);
end $$;

create function public.confirmar_informacao(p_fotos boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_doente();
begin
  insert into dermascore.consentimentos(doente_id, info, fotos) values (p.doente_id, dermascore.hoje(), case when p_fotos then dermascore.hoje() end) on conflict do nothing;
  if found then perform dermascore.anotar(p, p.doente_id, 'Confirmou a informação sobre os seus dados' || case when p_fotos then ' e autorizou o envio de fotografias' else '' end); end if;
  return dermascore.monta_ficha(p.doente_id);
end $$;

-- A análise por IA ainda não existe nesta versão, por isso não se pede autorização para ela.
create function public.autorizar_fotos(p_sim boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_doente();
begin
  perform dermascore.exige_info(p.doente_id);
  update dermascore.consentimentos set fotos = case when p_sim then dermascore.hoje() end where doente_id = p.doente_id;
  perform dermascore.anotar(p, p.doente_id, case when p_sim then 'Autorizou' else 'Retirou a autorização para' end || ' o envio de fotografias');
  return dermascore.monta_ficha(p.doente_id);
end $$;

create function public.apagar_fotografias() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_doente(); n int;
begin
  delete from dermascore.fotos f using dermascore.avaliacoes a where a.id = f.avaliacao_id and a.doente_id = p.doente_id;
  get diagnostics n = row_count;
  perform dermascore.anotar(p, p.doente_id, format('Apagou as suas fotografias (%s)', n));
  return dermascore.monta_ficha(p.doente_id);
end $$;

/* ===================== PERMISSÕES ===================== */
-- Por omissão o Postgres (e o Supabase) deixam qualquer pessoa executar funções novas: fecha-se tudo
-- e abre-se só a API, e só a quem iniciou sessão. convidar_medico fica reservada ao administrador.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'dermascore' or (n.nspname = 'public' and p.proname in ('eu','usar_convite','convidar_medico','convidar_doente','desligar_conta','lista_doentes','ficha',
      'fotografias','criar_doente','validar_avaliacao','guardar_medicamento','suspender_medicamento','adicionar_sugestao','remover_sugestao','guardar_avaliacao',
      'registar_exportacao','registar_toma','confirmar_informacao','autorizar_fotos','apagar_fotografias')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.nspname = 'public' and f.proname <> 'convidar_medico' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
