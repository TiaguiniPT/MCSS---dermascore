-- O doente pode saltar perguntas e enviar assim, por exemplo só com fotografias.
-- O que ficou por responder vai em detail.falta ({"muc": 1, …}) e nunca conta como zero:
-- a avaliação fica sem pontuação. A exceção é "dano", que não entra na pontuação do PDAI.
-- Só substitui a validação; não altera tabelas nem dados. Correr antes de publicar a app.
create or replace function dermascore.valida_escala(p_sc text, p_total numeric, p_sub jsonb, p_detail jsonb, p_nota text) returns void
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; sem boolean; mx numeric := case p_sc when 'PDAI' then 250 when 'PASI' then 72 when 'EASI' then 72 when 'SALT' then 100 when 'UAS7' then 42 else 10000 end;
begin
  if p_detail is null or jsonb_typeof(p_detail) <> 'object' or length(p_detail::text) > 8000 or not dermascore.so_numeros(p_detail)
  then raise exception 'Formulário da escala inválido.'; end if;
  if p_sc = 'UAS7' then
    if p_detail ? 'falta' or jsonb_typeof(p_detail->'days') is distinct from 'array' or jsonb_array_length(p_detail->'days') <> 7 then raise exception 'Formulário da escala inválido.'; end if;
    sem := dermascore.dias(p_sc, p_detail) < 4;
  else
    if p_detail::text ~ 'null' or (p_detail ? 'falta' and jsonb_typeof(p_detail->'falta') <> 'object') then raise exception 'Formulário da escala inválido.'; end if;
    sem := (coalesce(p_detail->'falta', '{}'::jsonb) - 'dano') <> '{}'::jsonb;
  end if;
  -- Sem pontuação só com menos de 4 dias (UAS7) ou com perguntas por responder; nos outros casos é obrigatória.
  if (p_total is null) <> sem or p_total < 0 or p_total > mx
  then raise exception 'Pontuação fora dos limites da escala.'; end if;
  if p_sub is null or jsonb_typeof(p_sub) <> 'object' or length(p_sub::text) > 2000 then raise exception 'Formulário da escala inválido.'; end if;
  for k, v in select * from jsonb_each(p_sub) loop
    if k ~ '[<>&"'']' or jsonb_typeof(v) <> 'number' then raise exception 'Formulário da escala inválido.'; end if;
  end loop;
  if length(coalesce(p_nota,'')) > 2000 then raise exception 'A nota é demasiado longa (máximo 2000 caracteres).'; end if;
end $$;
