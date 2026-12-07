-- Arkid Migration 007: custom pixel avatar config on the profile.
-- Safe to run more than once. Adds a nullable column and a shape check only;
-- no existing row, account, progress or cloud snapshot is touched.
--
-- The avatar is a tiny JSON object (no files, no uploads), e.g.
--   {"v":1,"face":"oval","skin":"sand","eyes":"round","brows":"soft",
--    "mouth":"smile","hair":"short","hairColor":"midnight",
--    "outfit":"hoodie","outfitColor":"teal","accessory":"none"}
-- NULL means "use the classic avatar index stored in the local arcade profile".

alter table public.profiles
  add column if not exists avatar_config jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_avatar_config_shape'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_avatar_config_shape check (
        avatar_config is null
        or (
          jsonb_typeof(avatar_config) = 'object'
          and (avatar_config->>'v') = '1'
          and jsonb_typeof(avatar_config->'face') = 'string'
          and char_length(avatar_config->>'face') between 1 and 16
          and jsonb_typeof(avatar_config->'skin') = 'string'
          and char_length(avatar_config->>'skin') between 1 and 16
          and jsonb_typeof(avatar_config->'eyes') = 'string'
          and char_length(avatar_config->>'eyes') between 1 and 16
          and jsonb_typeof(avatar_config->'brows') = 'string'
          and char_length(avatar_config->>'brows') between 1 and 16
          and jsonb_typeof(avatar_config->'mouth') = 'string'
          and char_length(avatar_config->>'mouth') between 1 and 16
          and jsonb_typeof(avatar_config->'hair') = 'string'
          and char_length(avatar_config->>'hair') between 1 and 16
          and jsonb_typeof(avatar_config->'hairColor') = 'string'
          and char_length(avatar_config->>'hairColor') between 1 and 16
          and jsonb_typeof(avatar_config->'outfit') = 'string'
          and char_length(avatar_config->>'outfit') between 1 and 16
          and jsonb_typeof(avatar_config->'outfitColor') = 'string'
          and char_length(avatar_config->>'outfitColor') between 1 and 16
          and jsonb_typeof(avatar_config->'accessory') = 'string'
          and char_length(avatar_config->>'accessory') between 1 and 16
        )
      );
  end if;
end;
$$;

comment on column public.profiles.avatar_config is
  'Arkid custom pixel-avatar options (JSON, no images). NULL = classic avatar.';

-- Row level security already limits updates to the signed-in owner,
-- so no extra policy is required for this column.
