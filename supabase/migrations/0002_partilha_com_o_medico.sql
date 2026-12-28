-- O doente escolhe o que o médico vê: fotografias e registo das tomas.
-- Só acrescenta: nada é apagado, e a versão anterior da app continua a funcionar com esta base de dados.
-- Quem não tem conta ou ainda não escolheu continua a partilhar as tomas, como até aqui.
alter table dermascore.consentimentos add column tomas boolean not null default true;

-- O próprio doente vê sempre tudo o que é seu; o médico, só o que o doente partilha.
create function dermascore.ve(p_doente uuid, p_que text) returns boolean language sql stable set search_path = '' as $$
  select exists(select 1 from dermascore.perfis where user_id = auth.uid() and doente_id = p_doente)
    or case p_que
      when 'fotos' then exists(select 1 from dermascore.consentimentos where doente_id = p_doente and fotos is not null)
      when 'tomas' then coalesce((select tomas from dermascore.consentimentos where doente_id = p_doente), true)
      else false end;
$$;

create or replace function dermascore.monta_ficha(p_doente uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'doente', jsonb_build_object('id', d.id, 'nome', d.nome, 'nasc', d.nasc, 'dx', d.dx, 'sc', d.sc, 'proc', d.proc, 'utente', d.utente),
    'conta', case when exists(select 1 from dermascore.perfis where doente_id = d.id) then 'ativa'
                  when exists(select 1 from dermascore.convites where doente_id = d.id and usado_em is null and expira > now()) then 'convidado'
                  else 'sem conta' end,
    'cons', (select jsonb_build_object('info', c.info, 'fotos', c.fotos, 'ia', c.ia, 'tomas', c.tomas) from dermascore.consentimentos c where c.doente_id = d.id),
    'ass', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'date', a.data, 'total', a.total, 'days', dermascore.dias(d.sc, a.detail), 'sub', a.sub, 'detail', a.detail,
              'note', a.nota, 'origem', a.origem, 'status', a.estado,
              'fotos', coalesce((select jsonb_agg(f.id order by f.ordem) from dermascore.fotos f where f.avaliacao_id = a.id and dermascore.ve(d.id, 'fotos')), '[]'::jsonb))
              order by a.data, a.criado_em) from dermascore.avaliacoes a where a.doente_id = d.id), '[]'::jsonb),
    'meds', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'dose', m.dose, 'via', m.via, 'freq', m.freq, 'hora', m.hora,
              'dia', m.dia, 'inicio', m.inicio, 'fim', m.fim, 'desc', m.descr, 'ativo', m.ativo,
              'tomas', coalesce((select jsonb_agg(t.quando) from dermascore.tomas t where t.medicamento_id = m.id and dermascore.ve(d.id, 'tomas')), '[]'::jsonb))
              order by m.criado_em) from dermascore.medicamentos m where m.doente_id = d.id), '[]'::jsonb),
    'sug', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'date', s.data, 'cat', s.cat, 'txt', s.txt) order by s.criado_em)
              from dermascore.sugestoes s where s.doente_id = d.id), '[]'::jsonb),
    'log', coalesce((select jsonb_agg(jsonb_build_object('ts', to_char(r.quando at time zone 'Europe/Lisbon', 'YYYY-MM-DD HH24:MI'), 'who', r.quem, 'what', r.o_que) order by r.id)
              from dermascore.registo r where r.doente_id = d.id), '[]'::jsonb))
  from dermascore.doentes d where d.id = p_doente;
$$;

create or replace function public.lista_doentes() returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); r jsonb;
begin
  if p.papel <> 'medico' then raise exception 'Só para médicos.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome, 'nasc', d.nasc, 'dx', d.dx, 'sc', d.sc, 'proc', d.proc, 'utente', d.utente,
     'cons', (select jsonb_build_object('info', c.info, 'fotos', c.fotos, 'ia', c.ia, 'tomas', c.tomas) from dermascore.consentimentos c where c.doente_id = d.id),
     'ass', coalesce((select jsonb_agg(jsonb_build_object('date', a.data, 'total', a.total, 'days', dermascore.dias(d.sc, a.detail), 'status', a.estado) order by a.data, a.criado_em)
              from dermascore.avaliacoes a where a.doente_id = d.id), '[]'::jsonb),
     'meds', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'freq', m.freq, 'hora', m.hora, 'dia', m.dia, 'inicio', m.inicio, 'fim', m.fim, 'ativo', m.ativo,
              'tomas', coalesce((select jsonb_agg(t.quando) from dermascore.tomas t where t.medicamento_id = m.id and dermascore.ve(d.id, 'tomas') and t.quando >= (dermascore.hoje() - 8)::text), '[]'::jsonb)))
              from dermascore.medicamentos m where m.doente_id = d.id), '[]'::jsonb)) order by d.nome), '[]'::jsonb)
  into r from dermascore.doentes d join dermascore.equipa e on e.doente_id = d.id where e.medico_id = p.user_id;
  if not exists(select 1 from dermascore.registo where doente_id is null and user_id = p.user_id and quando > now() - interval '1 hour')
  then perform dermascore.anotar(p, null, 'Abriu a lista dos seus doentes'); end if;
  return r;
end $$;

create or replace function public.fotografias(p_avaliacao uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.eu_perfil(); d uuid;
begin
  select doente_id into d from dermascore.avaliacoes where id = p_avaliacao;
  if p.papel = 'doente' then if d is distinct from p.doente_id then raise exception 'Não tem acesso a este doente.'; end if;
  else p := dermascore.exige_medico(d); end if;
  if not dermascore.ve(d, 'fotos') then return '{}'::jsonb; end if;
  perform dermascore.anotar_consulta(p, d);
  return coalesce((select jsonb_object_agg(id, dados) from dermascore.fotos where avaliacao_id = p_avaliacao), '{}'::jsonb);
end $$;

create or replace function dermascore.guarda_fotos(p_doente uuid, p_aval uuid, p_fotos jsonb) returns int language plpgsql set search_path = '' as $$
declare f jsonb; n int := 0; novas int := 0; ficam uuid[];
begin
  p_fotos := coalesce(p_fotos, '[]'::jsonb);
  if jsonb_typeof(p_fotos) <> 'array' or jsonb_array_length(p_fotos) > 8 then raise exception 'Máximo de 8 fotografias por avaliação.'; end if;
  -- Sem autorização, o médico não vê as fotografias: a lista vem vazia e não pode servir para as apagar.
  if not exists(select 1 from dermascore.consentimentos where doente_id = p_doente and fotos is not null) then
    if exists(select 1 from jsonb_array_elements(p_fotos) x where x ? 'dados') then raise exception 'O doente não autorizou o registo de fotografias.'; end if;
    return 0;
  end if;
  select coalesce(array_agg((x->>'id')::uuid), '{}') into ficam from jsonb_array_elements(p_fotos) x where x ? 'id';
  delete from dermascore.fotos where avaliacao_id = p_aval and not (id = any(ficam));
  for f in select * from jsonb_array_elements(p_fotos) loop
    n := n + 1;
    if f ? 'id' then update dermascore.fotos set ordem = n where id = (f->>'id')::uuid and avaliacao_id = p_aval;
    else
      insert into dermascore.fotos(avaliacao_id, ordem, dados) values (p_aval, n, f->>'dados');
      novas := novas + 1;
    end if;
  end loop;
  return novas;
end $$;

create function public.partilhar_tomas(p_sim boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p dermascore.perfis := dermascore.exige_doente();
begin
  if p_sim is null then raise exception 'Escolha inválida.'; end if;
  perform dermascore.exige_info(p.doente_id);
  update dermascore.consentimentos set tomas = p_sim where doente_id = p.doente_id;
  perform dermascore.anotar(p, p.doente_id, case when p_sim then 'Voltou a partilhar' else 'Deixou de partilhar' end || ' o registo das tomas');
  return dermascore.monta_ficha(p.doente_id);
end $$;

revoke all on function dermascore.ve(uuid, text), public.partilhar_tomas(boolean) from public, anon, authenticated;
grant execute on function public.partilhar_tomas(boolean) to authenticated;
