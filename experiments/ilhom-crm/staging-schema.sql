-- Apply only in a NEW, isolated Supabase project. Never execute in My Agent Air production.
begin;
create table public.ilhom_crm_deals (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id),
 name text not null check (length(name) between 1 and 200),
 phone text not null check (phone ~ '^\+[0-9]{7,15}$'),
 destination text not null check (length(destination) between 1 and 200),
 product text not null check (product in ('Турпакет','Авиабилет','Отель','Виза','Трансфер','Внутренний тур')),
 source text not null check (source in ('Телефон','Telegram','Instagram','WhatsApp','Офис','Другое')),
 stage text not null check (stage in ('new','contacted','qualified','quoted','won','lost')),
 pax int not null check (pax between 1 and 120),
 amount numeric(15,2) not null check (amount between 0 and 1000000000000),
 currency text not null check (currency in ('USD','UZS')),
 notes text not null default '' check (length(notes)<=2000),
 created_at timestamptz not null default now(),
 unique (id,owner_id)
);
create table public.ilhom_crm_tasks (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id),
 deal_id uuid not null,
 title text not null check (length(title) between 1 and 200),
 due date not null,
 done boolean not null default false,
 created_at timestamptz not null default now(),
 foreign key (deal_id,owner_id) references public.ilhom_crm_deals(id,owner_id)
);
create index ilhom_deals_owner on public.ilhom_crm_deals(owner_id,created_at desc);
create index ilhom_tasks_owner on public.ilhom_crm_tasks(owner_id,due);
create unique index ilhom_one_open_task on public.ilhom_crm_tasks(deal_id) where not done;
alter table public.ilhom_crm_deals enable row level security;
alter table public.ilhom_crm_tasks enable row level security;
revoke all on public.ilhom_crm_deals,public.ilhom_crm_tasks from public,anon,authenticated;
grant select on public.ilhom_crm_deals,public.ilhom_crm_tasks to authenticated;
grant insert(name,phone,destination,product,source,stage,pax,amount,currency,notes), update(name,phone,destination,product,source,stage,pax,amount,currency,notes) on public.ilhom_crm_deals to authenticated;
grant insert(deal_id,title,due,done), update(title,due,done) on public.ilhom_crm_tasks to authenticated;
create policy deals_select on public.ilhom_crm_deals for select to authenticated using (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
create policy deals_insert on public.ilhom_crm_deals for insert to authenticated with check (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
create policy deals_update on public.ilhom_crm_deals for update to authenticated using (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false') with check (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
create policy tasks_select on public.ilhom_crm_tasks for select to authenticated using (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
create policy tasks_insert on public.ilhom_crm_tasks for insert to authenticated with check (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
create policy tasks_update on public.ilhom_crm_tasks for update to authenticated using (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false') with check (owner_id=(select auth.uid()) and coalesce((select auth.jwt()->>'is_anonymous'),'true')='false');
commit;
