/*
 * -------------------------------------------------------
 * Section: Blog
 *
 * Database-backed blog, replacing the file-backed Keystatic `posts` collection
 * for the public /blog pages. Content is authored from inside the app by a
 * small set of designated users (public.blog_members) rather than by committing
 * .mdoc files to the repo, so publishing takes effect immediately instead of
 * requiring a redeploy.
 *
 * Keystatic still owns the `documentation` and `changelog` collections -- only
 * `posts` moves here.
 *
 * Access model (deliberately NOT account-scoped -- the blog is a single global
 * marketing surface, not tenant data):
 *   - anonymous + authenticated : read published posts only
 *   - blog member, role 'author': create + edit their own drafts, submit for review
 *   - blog member, role 'editor': edit anything, and the only role that can publish
 *   - super admins              : implicitly editors (also the bootstrap path,
 *                                 since they can insert the first blog_members row)
 *
 * Rollback: docs/migrations-rollback/20260810120000_create_blog_portal.down.sql
 * -------------------------------------------------------
 */

/*
 * Mirrors Cms.ContentItemStatus in packages/cms/types/src/cms-client.ts exactly,
 * so the CMS adapter maps statuses 1:1 with no translation layer.
 */
create type public.blog_post_status as enum ('draft', 'review', 'published', 'pending');

create type public.blog_member_role as enum ('author', 'editor');

/*
 * -------------------------------------------------------
 * Section: Blog members
 * -------------------------------------------------------
 */

create table if not exists
  public.blog_members (
    user_id uuid references auth.users on delete cascade not null,
    role public.blog_member_role not null default 'author',
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    primary key (user_id)
  );

comment on table public.blog_members is 'Users permitted to author or edit blog posts. Not account-scoped: the blog is a single global marketing surface.';

comment on column public.blog_members.role is 'author: create and edit own drafts. editor: edit anything and publish.';

create index if not exists ix_blog_members_role on public.blog_members (role);

create trigger blog_members_set_timestamps
before insert or update on public.blog_members
for each row execute function public.trigger_set_timestamps();

create trigger blog_members_set_user_tracking
before insert or update on public.blog_members
for each row execute function public.trigger_set_user_tracking();

/*
 * -------------------------------------------------------
 * Section: Access helpers
 *
 * Both are SECURITY DEFINER because they are referenced from the RLS policies
 * on public.blog_members itself, which would otherwise recurse infinitely.
 *
 * They are safe to expose: neither takes a parameter, so a caller can only ever
 * learn about their OWN membership -- there is no way to probe another user.
 * -------------------------------------------------------
 */

create or replace function public.is_blog_member () returns boolean
language sql
security definer
set search_path = '' as $$
    select
        public.is_super_admin()
        or exists (
            select 1
            from public.blog_members
            where user_id = (select auth.uid()));
$$;

grant
execute on function public.is_blog_member () to authenticated,
service_role;

create or replace function public.is_blog_editor () returns boolean
language sql
security definer
set search_path = '' as $$
    select
        public.is_super_admin()
        or exists (
            select 1
            from public.blog_members
            where user_id = (select auth.uid())
              and role = 'editor');
$$;

grant
execute on function public.is_blog_editor () to authenticated,
service_role;

/*
 * -------------------------------------------------------
 * Section: Blog posts
 * -------------------------------------------------------
 */

create table if not exists
  public.blog_posts (
    id uuid unique not null default extensions.uuid_generate_v4 (),
    slug text unique not null,
    title text not null,
    description text,
    image_url text,
    content text not null default '',
    status public.blog_post_status not null default 'draft',
    published_at timestamp with time zone,
    author_id uuid references auth.users on delete set null,
    reviewed_by uuid references auth.users on delete set null,
    language varchar(10) not null default 'en',
    categories text[] not null default '{}',
    tags text[] not null default '{}',
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    created_by uuid references auth.users on delete set null,
  updated_by uuid references auth.users on delete set null,
    primary key (id)
  );

comment on table public.blog_posts is 'Blog posts rendered by the public  
/blog pages. Body is Markdown, rendered through Markdoc.';

comment on column public.blog_posts.content is 'Markdown/Markdoc source. Rendered server-side with raw HTML disabled.';

comment on column public.blog_posts.published_at is 'Stamped automatically the first time the post transitions to published.';

comment on column public.blog_posts.reviewed_by is 'The editor who published the post. Null while it has never been published.';

-- slugs go straight into a URL, so keep them to a predictable shape
alter table public.blog_posts
add constraint blog_posts_slug_format_check check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$');

alter table public.blog_posts
add constraint blog_posts_title_not_blank_check check (length(trim(title)) > 0);

-- the public list orders by published_at desc and filters on status
create index if not exists ix_blog_posts_status_published_at on public.blog_posts (status, published_at desc);

create index if not exists ix_blog_posts_author_id on public.blog_posts (author_id);

create index if not exists ix_blog_posts_tags on public.blog_posts using gin (tags);

create index if not exists ix_blog_posts_categories on public.blog_posts using gin (categories);

create trigger blog_posts_set_timestamps
before insert or update on public.blog_posts
for each row execute function public.trigger_set_timestamps();

create trigger blog_posts_set_user_tracking
before insert or update on public.blog_posts
for each row execute function public.trigger_set_user_tracking();

/*
 * -------------------------------------------------------
 * Section: Publishing guard
 *
 * The "authors cannot publish" rule lives in a trigger rather than only in the
 * UPDATE policy. A policy alone is not enough: an author editing their own
 * draft passes the USING/WITH CHECK clauses, and could flip status to
 * 'published' inside an otherwise-legal update.
 * -------------------------------------------------------
 */

/*
 * Deliberately SECURITY INVOKER (the default). A SECURITY DEFINER trigger would
 * report `current_user` as the function owner (postgres) rather than the calling
 * role, so the `authenticated` check below would never match and any author
 * could publish. It needs no elevated privileges: the only function it calls,
 * public.is_blog_editor(), is itself SECURITY DEFINER.
 */
create or replace function kit.protect_blog_post_publishing () returns trigger
language plpgsql
set search_path = '' as $$
begin
    -- service_role and superuser paths (seeds, backfills, admin scripts) are not
    -- subject to the editor check, but still get published_at stamped below.
    if current_user in ('authenticated', 'anon') then
        if tg_op = 'INSERT' then
            if new.status = 'published' and not public.is_blog_editor() then
                raise exception 'Only blog editors can publish posts';
            end if;
        elsif tg_op = 'UPDATE' then
            if new.status is distinct from old.status
                and ('published' in (new.status, old.status))
                and not public.is_blog_editor() then
                raise exception 'Only blog editors can publish or unpublish posts';
            end if;
        end if;
    end if;

    if new.status = 'published' then
        if new.published_at is null then
            new.published_at := current_timestamp;
        end if;

        if new.reviewed_by is null then
            new.reviewed_by := (select auth.uid());
        end if;
    end if;

    return new;
end;
$$;

create trigger blog_posts_protect_publishing
before insert or update on public.blog_posts
for each row execute function kit.protect_blog_post_publishing ();

/*
 * -------------------------------------------------------
 * Section: Grants and RLS
 * -------------------------------------------------------
 */

revoke all on public.blog_posts
from
  anon,
  authenticated,
  service_role;

revoke all on public.blog_members
from
  anon,
  authenticated,
  service_role;

-- NOTE: schemas/00-privileges.sql revokes USAGE on schema public from `anon`
-- project-wide, so this grant (and the anon policy below) cannot actually be
-- exercised today -- an anonymous PostgREST call fails with "permission denied
-- for schema public" before RLS is ever consulted.
--
-- The public /blog pages therefore read through the service-role client, which
-- hard-filters status = 'published' in the adapter (packages/cms/supabase).
-- Both are kept as defense-in-depth: they document intent, and they make the
-- table correct-by-construction if the anon baseline is ever relaxed.
grant
select
  on table public.blog_posts to anon;

grant
select
,
  insert,
update,
delete on table public.blog_posts to authenticated,
service_role;

grant
select
,
  insert,
update,
delete on table public.blog_members to authenticated,
service_role;

alter table public.blog_posts enable row level security;

alter table public.blog_members enable row level security;

-- SELECT(blog_posts): anyone, signed in or not, may read published posts.
-- Without this the public /blog page renders empty for logged-out visitors.
create policy blog_posts_public_read on public.blog_posts for
select
  to anon,
  authenticated using (status = 'published');

-- SELECT(blog_posts): blog members additionally see drafts and posts in review.
create policy blog_posts_member_read on public.blog_posts for
select
  to authenticated using (public.is_blog_member ());

-- INSERT(blog_posts): members create posts attributed to themselves.
create policy blog_posts_insert on public.blog_posts for insert to authenticated
with
  check (
    public.is_blog_member ()
    and author_id = (
      select
        auth.uid ()
    )
  );

-- UPDATE(blog_posts): editors edit anything; authors edit only their own
-- unpublished work.
create policy blog_posts_update on public.blog_posts
for update
  to authenticated using (
    public.is_blog_editor ()
    or (
      public.is_blog_member ()
      and author_id = (
        select
          auth.uid ()
      )
      and status in ('draft', 'review')
    )
  )
with
  check (
    public.is_blog_editor ()
    or (
      public.is_blog_member ()
      and author_id = (
        select
          auth.uid ()
      )
      and status in ('draft', 'review')
    )
  );

-- DELETE(blog_posts): editors delete anything; authors only their own drafts.
create policy blog_posts_delete on public.blog_posts for delete to authenticated using (
  public.is_blog_editor ()
  or (
    public.is_blog_member ()
    and author_id = (
      select
        auth.uid ()
    )
    and status = 'draft'
  )
);

-- SELECT(blog_members): a member can see their own row; editors see the roster.
create policy blog_members_read on public.blog_members for
select
  to authenticated using (
    user_id = (
      select
        auth.uid ()
    )
    or public.is_blog_editor ()
  );

-- ALL(blog_members): only editors (and super admins) manage the roster.
create policy blog_members_manage on public.blog_members for all to authenticated using (public.is_blog_editor ())
with
  check (public.is_blog_editor ());

/*
 * -------------------------------------------------------
 * Section: Storage
 *
 * NOTE: this bucket intentionally departs from the account_id-in-the-path
 * convention used by every other bucket in this project. Blog media is not
 * tenant data -- it belongs to the single public marketing site -- so there is
 * no account to scope it to. Writes are instead gated on blog membership, and
 * objects are pathed by author id (<user_id>/<filename>) so an author can only
 * remove their own uploads.
 * -------------------------------------------------------
 */

insert into
  storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
  )
values
  (
    'blog_media',
    'blog_media',
    true,
    10485760, -- 10MB
    array[
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/avif'
    ]
  )
on conflict (id) do nothing;

-- cover images are shown to anonymous visitors on the public blog
create policy blog_media_read on storage.objects for
select
  to anon,
  authenticated using (bucket_id = 'blog_media');

create policy blog_media_insert on storage.objects for insert to authenticated
with
  check (
    bucket_id = 'blog_media'
    and public.is_blog_member ()
    and (storage.foldername(name))[1] = (
      select
        auth.uid ()
    )::text
  );

create policy blog_media_update on storage.objects
for update
  to authenticated using (
    bucket_id = 'blog_media'
    and (
      public.is_blog_editor ()
      or (storage.foldername(name))[1] = (
        select
          auth.uid ()
      )::text
    )
  );

create policy blog_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'blog_media'
  and (
    public.is_blog_editor ()
    or (storage.foldername(name))[1] = (
      select
        auth.uid ()
    )::text
  )
);
