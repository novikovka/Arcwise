-- Additive: old allocations, accounts and seed markers remain unchanged.
begin;
alter table public.settings add column goal_classes text[] not null default array['bonds','stocks','funds','cash','currency','metals','pds','dfa'];
alter table public.settings add constraint goal_classes_check check(cardinality(goal_classes) between 1 and 8 and goal_classes <@ array['bonds','stocks','funds','cash','currency','metals','pds','dfa'] and array_position(goal_classes,null) is null);
-- Only the atomic RPC may change visibility; ordinary theme/privacy saves omit this column.
revoke insert,update on public.settings from authenticated;
grant insert(user_id,theme,quote_refresh,allow_diary_context,mask_account_names,notification_rules,assistant_model),update(user_id,theme,quote_refresh,allow_diary_context,mask_account_names,notification_rules,assistant_model) on public.settings to authenticated;
create function public.guard_visible_targets() returns trigger language plpgsql security definer set search_path='' as $$
declare selected text[];k text;begin
 select goal_classes into selected from public.settings where user_id=new.user_id;
 if selected is not null then foreach k in array array['bonds','stocks','funds','cash','currency','metals','pds','dfa'] loop
  if not k=any(selected) and (to_jsonb(new)->>k)::numeric<>0 then raise exception 'Скрытый класс должен иметь нулевую цель';end if;
 end loop;end if;return new;
end $$;
create trigger visible_targets before insert or update on public.targets for each row execute function public.guard_visible_targets();
revoke all on function public.guard_visible_targets() from public,anon,authenticated;
create function public.save_goal_preferences(p_classes text[],p_targets jsonb) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();k text;v numeric;total numeric:=0;begin
 if actor is null then raise exception 'Требуется вход' using errcode='42501';end if;
 if p_classes is null or cardinality(p_classes)<1 or cardinality(p_classes)>8 or array_position(p_classes,null) is not null or not p_classes <@ array['bonds','stocks','funds','cash','currency','metals','pds','dfa'] or (select count(distinct x) from unnest(p_classes) x)<>cardinality(p_classes) then raise exception 'Выберите хотя бы один допустимый класс';end if;
 perform 1 from public.settings where user_id=actor for update;if not found then raise exception 'Настройки недоступны';end if;
 perform 1 from public.targets where user_id=actor for update;if not found then raise exception 'Цели недоступны';end if;
 foreach k in array array['bonds','stocks','funds','cash','currency','metals','pds','dfa'] loop
  v:=(p_targets->>k)::numeric;
  if v is null or not v between 0 and 100 or (not k=any(p_classes) and v<>0) then raise exception 'Проверьте цели: скрытый класс должен иметь нулевую долю';end if;total:=total+v;
 end loop;
 if total<>100 then raise exception 'Сумма целей должна быть 100 %%';end if;
 update public.settings set goal_classes=p_classes where user_id=actor;
 update public.targets set bonds=(p_targets->>'bonds')::numeric,stocks=(p_targets->>'stocks')::numeric,funds=(p_targets->>'funds')::numeric,cash=(p_targets->>'cash')::numeric,currency=(p_targets->>'currency')::numeric,metals=(p_targets->>'metals')::numeric,pds=(p_targets->>'pds')::numeric,dfa=(p_targets->>'dfa')::numeric where user_id=actor;
end $$;
revoke all on function public.save_goal_preferences(text[],jsonb) from public,anon;
grant execute on function public.save_goal_preferences(text[],jsonb) to authenticated;
commit;
