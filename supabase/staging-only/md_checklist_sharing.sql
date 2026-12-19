-- Tracker 41 (founder OK, 20 Dec 2026): shared checklists. Applied by hand to the LIVE database, like md_plan_extras.sql.
-- Undo: drop function md_mark_checklist_item, md_guest_checklist, md_checklist_visible; drop table md_checklist_marks;
--       and put md_plan_extras_select back to md_can_view_plan(plan_id).
--
-- 1. Only the host and co-hosts read the whole list (it may have items they keep to themselves).
drop policy if exists md_plan_extras_select on public.md_plan_extras;
create policy md_plan_extras_select on public.md_plan_extras for select to authenticated
  using (public.app_is_plan_host(plan_id) or public.app_is_cohost(plan_id));

-- 2. Each person's own tick and note on a shared item. "contributed" = they took a "anyone can tick it" item.
create table if not exists public.md_checklist_marks (
  plan_id uuid not null references public.plans(id) on delete cascade,
  item_id text not null check (char_length(item_id) between 1 and 100),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  done boolean not null default false,
  contributed boolean not null default false,
  note text check (note is null or char_length(note) <= 500),
  note_shared boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (plan_id, item_id, user_id)
);
alter table public.md_checklist_marks enable row level security;
revoke all on public.md_checklist_marks from public, anon, authenticated;
drop policy if exists md_checklist_marks_own on public.md_checklist_marks;
create policy md_checklist_marks_own on public.md_checklist_marks for select to authenticated using (user_id = auth.uid());
grant select on public.md_checklist_marks to authenticated;
-- No insert/update/delete grants: writes go through md_mark_checklist_item, which checks the item is shared.

-- 3. Who may see an event's shared checklist: the same people who can open the event (get_shared_plan's rule).
create or replace function public.md_checklist_visible(p_plan uuid, p_guest_key text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.plans p where p.id = p_plan and (
    (p.guests_can_invite and not exists (select 1 from public.plan_removed_users x where x.plan_id = p_plan and x.user_id = auth.uid()))
    or public.app_can_view_private_plan(p_plan)
    or public.app_has_plan_pass(p_plan, p_guest_key)));
$$;
revoke execute on function public.md_checklist_visible(uuid, text) from public, anon, authenticated;

-- 4. The shared items only (never ones the host keeps to themselves), with who took each one and shared notes.
-- SECURITY DEFINER: guests can't read md_plan_extras or others' marks directly; this returns only what they may see.
create or replace function public.md_guest_checklist(p_plan uuid, p_guest_key text default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_list jsonb; v_days jsonb; v_items jsonb;
begin
  if not public.md_checklist_visible(p_plan, p_guest_key) then return null; end if;
  select e.checklist, e.stop_days into v_list, v_days from public.md_plan_extras e where e.plan_id = p_plan;
  if v_list is null or jsonb_typeof(v_list) <> 'array' then
    return jsonb_build_object('items', null, 'stop_days', coalesce(v_days, '{}'::jsonb));
  end if;
  select coalesce(jsonb_agg(
    (i.item - 'done' - 'takers' - 'mine') || jsonb_build_object(
      'done', case when (i.item->'contribute') = 'true'::jsonb
        then exists (select 1 from public.md_checklist_marks m where m.plan_id = p_plan and m.item_id = i.item->>'id' and m.contributed)
        else coalesce((select m.done from public.md_checklist_marks m where m.plan_id = p_plan and m.item_id = i.item->>'id' and m.user_id = auth.uid()), false) end,
      'takers', coalesce((select jsonb_agg(jsonb_build_object(
          'name', coalesce(nullif(pr.display_name, ''), pr.username, 'Someone'),
          'contributed', m.contributed and coalesce((i.item->'contribute') = 'true'::jsonb, false),
          'note', case when m.note_shared then m.note end,
          'mine', m.user_id is not distinct from auth.uid()) order by m.updated_at)
        from public.md_checklist_marks m left join public.profiles pr on pr.id = m.user_id
        where m.plan_id = p_plan and m.item_id = i.item->>'id'
          and ((m.contributed and (i.item->'contribute') = 'true'::jsonb) or (m.note_shared and m.note is not null))), '[]'::jsonb),
      'mine', (select jsonb_build_object('done', m.done, 'note', m.note, 'note_shared', m.note_shared)
        from public.md_checklist_marks m where m.plan_id = p_plan and m.item_id = i.item->>'id' and m.user_id = auth.uid())
    ) order by i.ord), '[]'::jsonb)
  into v_items
  from jsonb_array_elements(v_list) with ordinality as i(item, ord)
  where jsonb_typeof(i.item) = 'object' and (i.item->'shared') is distinct from 'false'::jsonb;
  return jsonb_build_object('items', v_items, 'stop_days', coalesce(v_days, '{}'::jsonb));
end $$;
revoke execute on function public.md_guest_checklist(uuid, text) from public;
grant execute on function public.md_guest_checklist(uuid, text) to anon, authenticated;

-- 5. Tick, take or add a note to a shared item: signed-in people who can see the event, their own mark only.
-- SECURITY DEFINER: checks the item exists and is shared, and works out "contributed" itself, so it can't be faked.
create or replace function public.md_mark_checklist_item(p_plan uuid, p_item text, p_done boolean, p_note text default null,
  p_note_shared boolean default false, p_guest_key text default null)
returns void language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare v_item jsonb; v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 500);
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if not public.md_checklist_visible(p_plan, p_guest_key) then raise exception 'Not allowed' using errcode = '42501'; end if;
  select i.item into v_item from public.md_plan_extras e,
    jsonb_array_elements(case when jsonb_typeof(e.checklist) = 'array' then e.checklist else '[]'::jsonb end) i(item)
  where e.plan_id = p_plan and jsonb_typeof(i.item) = 'object' and i.item->>'id' = p_item
    and (i.item->'shared') is distinct from 'false'::jsonb and (i.item->'kind') is distinct from '"heading"'::jsonb
  limit 1;
  if v_item is null then raise exception 'Item not found' using errcode = 'P0002'; end if;
  if not coalesce(p_done, false) and v_note is null then
    delete from public.md_checklist_marks where plan_id = p_plan and item_id = p_item and user_id = auth.uid();
    return;
  end if;
  insert into public.md_checklist_marks (plan_id, item_id, user_id, done, contributed, note, note_shared, updated_at)
  values (p_plan, p_item, auth.uid(), coalesce(p_done, false), coalesce(p_done, false) and coalesce((v_item->'contribute') = 'true'::jsonb, false),
    v_note, coalesce(p_note_shared, false) and v_note is not null, now())
  on conflict (plan_id, item_id, user_id) do update set done = excluded.done, contributed = excluded.contributed,
    note = excluded.note, note_shared = excluded.note_shared, updated_at = now();
end $$;
revoke execute on function public.md_mark_checklist_item(uuid, text, boolean, text, boolean, text) from public, anon;
grant execute on function public.md_mark_checklist_item(uuid, text, boolean, text, boolean, text) to authenticated;
