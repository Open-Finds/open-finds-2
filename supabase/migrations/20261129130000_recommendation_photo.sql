/*
# Photo on Quick Share links

A recommendation published from a saved venue now also returns that venue's
photo address, so its link preview can show the real place.

- Only the photo is added; nothing else about the saved venue is returned.
- Only while the saved venue still has the published name and address, so a
  venue edited afterwards can't put another place's photo on the old link.
- Recommendations without a saved venue, or without a photo, are unchanged.

Rollback: restore read_venue_recommendation from 20261108120000_ai_save_quick_share.sql.
*/
create or replace function public.read_venue_recommendation(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when v.photo_url is null then r.snapshot
    else r.snapshot || jsonb_build_object('photo_url', v.photo_url) end
  from public.venue_recommendations r
  left join public.saved_venues v on v.id = r.venue_id
    and btrim(v.name) = btrim(r.snapshot->>'name')
    and btrim(v.address) = btrim(r.snapshot->>'address')
  where r.id = p_id;
$$;
revoke all on function public.read_venue_recommendation(uuid) from public;
grant execute on function public.read_venue_recommendation(uuid) to anon, authenticated;
