/*
 * -------------------------------------------------------
 * Section: Shipment Comments
 * Collaboration comments on a shipment. A comment is either shipment-scoped
 * (visible only on the shipment it was created on) or PO-scoped (visible on
 * every shipment linked to that PO, via po_shipment_links) -- so a note left
 * against a PO surfaces wherever that PO's freight actually moves, and can be
 * replied to from any of those shipments, not just the one it originated on.
 * -------------------------------------------------------
 */

create table if not exists
  public.shipment_comments (
    id uuid unique not null default extensions.uuid_generate_v4 (),
    account_id uuid references public.accounts (id) on delete cascade not null,
    shipment_id uuid references public.shipments (id) on delete cascade not null,
    scope varchar(20) not null default 'shipment',
    purchase_order_id uuid references public.purchase_orders (id) on delete cascade,
    content text not null,
    assignee_user_id uuid references auth.users (id) on delete set null,
    assignee_account_id uuid references public.accounts (id) on delete set null,
    created_at timestamp with time zone,
    updated_at timestamp with time zone,
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    primary key (id)
  );

comment on table public.shipment_comments is 'Collaboration comments on a shipment, optionally scoped to one of its linked purchase orders and optionally assigned to a team member or LSP partner.';

comment on column public.shipment_comments.account_id is 'The account the commenting user was acting as (informational -- access is governed by shipment/PO visibility, not this column).';

comment on column public.shipment_comments.scope is 'shipment: visible only on shipment_id. po: visible on every shipment linked to purchase_order_id via po_shipment_links.';

comment on column public.shipment_comments.purchase_order_id is 'Set only when scope = po; must be one of the POs linked to shipment_id via po_shipment_links (enforced by the insert RLS policy).';

alter table public.shipment_comments
add constraint shipment_comments_scope_check check (scope in ('shipment', 'po'));

alter table public.shipment_comments
add constraint shipment_comments_po_scope_check check (
  (
    scope = 'po'
    and purchase_order_id is not null
  )
  or (
    scope = 'shipment'
    and purchase_order_id is null
  )
);

alter table public.shipment_comments
add constraint shipment_comments_single_assignee_check check (
  not (
    assignee_user_id is not null
    and assignee_account_id is not null
  )
);

-- Enable RLS
alter table public.shipment_comments enable row level security;

revoke all on public.shipment_comments
from
  authenticated,
  service_role;

grant
select
,
  insert on table public.shipment_comments to authenticated,
  service_role;

-- Indexes
create index if not exists idx_shipment_comments_shipment_id on public.shipment_comments (shipment_id);

create index if not exists idx_shipment_comments_purchase_order_id on public.shipment_comments (purchase_order_id)
where
  purchase_order_id is not null;

create index if not exists idx_shipment_comments_account_id on public.shipment_comments (account_id);

create index if not exists idx_shipment_comments_created_at on public.shipment_comments (created_at);

-- Timestamp / user tracking triggers (shared helpers -- see 02-config.sql)
create trigger shipment_comments_set_timestamps before insert
or
update on public.shipment_comments for each row
execute function public.trigger_set_timestamps ();

create trigger shipment_comments_set_user_tracking before insert
or
update on public.shipment_comments for each row
execute function public.trigger_set_user_tracking ();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------

-- SELECT: shipment-scoped comments are visible to anyone who can see the
-- originating shipment (shipments RLS is evaluated on the inner query).
-- PO-scoped comments are visible to anyone who can see ANY shipment linked to
-- the same PO -- this is what makes a PO comment show up on every shipment
-- that shares that PO, not just the one it was created from.
create policy "shipment_comments_select" on public.shipment_comments for select to authenticated using (
  (
    scope = 'shipment'
    and exists (
      select
        1
      from
        public.shipments s
      where
        s.id = shipment_comments.shipment_id
    )
  )
  or (
    scope = 'po'
    and exists (
      select
        1
      from
        public.po_shipment_links l
        join public.shipments s on s.id = l.shipment_id
      where
        l.purchase_order_id = shipment_comments.purchase_order_id
    )
  )
);

-- INSERT: the author must be able to see the shipment they're posting from.
-- For a PO-scoped comment, that shipment must actually be linked to the given
-- PO -- this is what allows posting/replying from ANY shipment sharing the PO
-- (not just the shipment the thread originated on) while still preventing
-- someone from attaching a comment to an arbitrary, unrelated PO id.
create policy "shipment_comments_insert" on public.shipment_comments for insert to authenticated
with
  check (
    exists (
      select
        1
      from
        public.shipments s
      where
        s.id = shipment_comments.shipment_id
    )
    and (
      scope = 'shipment'
      or (
        scope = 'po'
        and exists (
          select
            1
          from
            public.po_shipment_links l
          where
            l.shipment_id = shipment_comments.shipment_id
            and l.purchase_order_id = shipment_comments.purchase_order_id
        )
      )
    )
  );
