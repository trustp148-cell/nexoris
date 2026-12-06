create or replace function public.apply_user_record_batch(p_operations jsonb)
returns integer
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  operation jsonb;
  current_user_id uuid := auth.uid();
  collection_value text;
  record_value text;
  operation_kind text;
  data_value jsonb;
  merge_value boolean;
  applied_count integer := 0;
begin
  if current_user_id is null then raise exception 'Authentication required.'; end if;
  if jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) > 250 then
    raise exception 'Invalid or oversized batch.';
  end if;
  for operation in select value from jsonb_array_elements(p_operations)
  loop
    operation_kind := operation->>'kind';
    collection_value := operation->>'collectionName';
    record_value := operation->>'recordId';
    if collection_value is null or collection_value !~ '^[a-zA-Z][a-zA-Z0-9_]{0,63}$'
       or record_value is null or char_length(record_value) < 1 or char_length(record_value) > 160 then
      raise exception 'Invalid record reference in batch.';
    end if;
    if operation_kind = 'set' then
      data_value := coalesce(operation->'data', '{}'::jsonb);
      merge_value := coalesce((operation->>'merge')::boolean, false);
      insert into public.user_records (user_id, collection_name, record_id, data, created_at, updated_at)
      values (current_user_id, collection_value, record_value, data_value, now(), now())
      on conflict (user_id, collection_name, record_id)
      do update set data = case when merge_value then public.user_records.data || excluded.data else excluded.data end,
                    updated_at = now();
    elsif operation_kind = 'delete' then
      delete from public.user_records where user_id = current_user_id
        and collection_name = collection_value and record_id = record_value;
    else raise exception 'Unsupported batch operation.';
    end if;
    applied_count := applied_count + 1;
  end loop;
  return applied_count;
end;
$$;
revoke all on function public.apply_user_record_batch(jsonb) from public;
revoke all on function public.apply_user_record_batch(jsonb) from anon;
grant execute on function public.apply_user_record_batch(jsonb) to authenticated;
