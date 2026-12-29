-- O médico cria a conta sozinho. O código chega-lhe por email, enviado pelo Supabase Auth, e prova que o email é dele.
-- Não prova que é médico: antes de haver doentes reais, limitar os emails aceites (ver LEIA-ME.md).
--
-- Só acrescenta uma função. Só funciona com "Confirm email" ligado: com essa opção desligada o Supabase dá o email
-- como confirmado sem enviar nada, confirmation_sent_at fica vazio e a função recusa.

create function public.criar_conta_medico(p_nome text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare n text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
begin
  if auth.uid() is null then raise exception 'Inicie sessão primeiro.'; end if;
  if exists(select 1 from dermascore.perfis where user_id = auth.uid()) then raise exception 'Esta conta já está ativada.'; end if;
  if not exists(select 1 from auth.users u where u.id = auth.uid() and u.email_confirmed_at is not null and u.confirmation_sent_at is not null)
  then raise exception 'Confirme primeiro o seu email, com o código que recebeu.'; end if;
  if length(n) not between 3 and 120 or position(' ' in n) = 0 then raise exception 'Indique o nome e o apelido.'; end if;
  insert into dermascore.perfis(user_id, papel, nome) values (auth.uid(), 'medico', n);
  return public.eu();
end $$;

revoke all on function public.criar_conta_medico(text) from public, anon, authenticated;
grant execute on function public.criar_conta_medico(text) to authenticated;
