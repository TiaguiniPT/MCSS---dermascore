-- O médico cria a conta sozinho. O código chega-lhe por email, enviado pelo Supabase Auth, e prova que o email é dele.
-- Só são aceites emails das instituições em dermascore.instituicoes. Prova que a pessoa tem email da instituição, não
-- que é médica: outros funcionários podem ter a mesma terminação (ver LEIA-ME.md).
--
-- Só acrescenta uma tabela e duas funções. Só funciona com "Confirm email" ligado: com essa opção desligada o Supabase dá o email
-- como confirmado sem enviar nada, confirmation_sent_at fica vazio e a função recusa.

-- Uma linha por terminação de email, sem a arroba. Só o administrador a altera, no editor de SQL.
create table dermascore.instituicoes(
  dominio text primary key check (dominio = lower(dominio) and dominio ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  nome text not null
);
-- Terminações encontradas em contactos públicos do hospital: a da unidade local de saúde e a do antigo centro hospitalar.
insert into dermascore.instituicoes(dominio, nome) values
  ('ulssjoao.min-saude.pt', 'Hospital de São João, Porto'),
  ('chsj.min-saude.pt', 'Hospital de São João, Porto');

-- Lista para o ecrã de registo, que se vê antes de haver sessão. Não tem dados de pessoas.
create function public.instituicoes() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'dominio', dominio) order by nome, dominio), '[]') from dermascore.instituicoes;
$$;

create function public.criar_conta_medico(p_nome text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists(select 1 from dermascore.perfis where user_id = auth.uid()) then raise exception 'Esta conta já está ativada.'; end if;
  if not exists(select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null and u.confirmation_sent_at is not null)
  then raise exception 'Confirme primeiro o seu email, com o código que recebeu.'; end if;
  -- Compara tudo o que vem depois da última arroba: "@hospital.pt.outro.com" e "@xhospital.pt" não passam.
  if not exists(select 1 from auth.users u join dermascore.instituicoes i on i.dominio = lower(substring(u.email from '@([^@]+)$')) where u.id = auth.uid())
  then raise exception 'Para criar conta de médico, use o email da sua instituição.'; end if;
  if length(n) not between 3 and 120 or position(' ' in n) = 0 then raise exception 'Indique o nome e o apelido.'; end if;
  insert into dermascore.perfis(user_id, papel, nome) values (auth.uid(), 'medico', n);
  return public.eu();
end $$;

revoke all on dermascore.instituicoes from public, anon, authenticated;
revoke all on function public.instituicoes() from public, anon, authenticated;
grant execute on function public.instituicoes() to anon, authenticated;
revoke all on function public.criar_conta_medico(text) from public, anon, authenticated;
grant execute on function public.criar_conta_medico(text) to authenticated;
