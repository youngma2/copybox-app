-- 카피박스 39차 — AI로 만든 명함도 사진 명함 주기 (2026-12-26)
--
-- AI 시안과 [내 정보만 바꾸기] 명함은 완성 그림이 3060에만 있습니다. 확정할 때 3060이 워터마크 없는 앞면 그림을 올리면
-- (Worker /pc/jobs/card-image) 여기에 적어 두고, 결제하고 후기를 남긴 손님에게만 줍니다. 그 전에는 저장 위치를 어디에도 내보내지 않습니다.
-- 가장 나중 확정 작업이 끝났고(ready) 그 작업의 그림일 때만 씁니다. 다시 확정했는데 새 그림이 안 왔으면 옛 그림을 주지 않습니다.
-- 그림은 확정한 시안과 같은 날 지웁니다 (37차 copybox_order_files_ended).
--
-- schema_batch38.sql 다음에 실행 (여러 번 실행해도 안전). Worker·홈페이지 배포보다 먼저 실행합니다.
-- 38차를 다시 실행하면 이 파일도 다시 실행합니다.

create table if not exists public.card_pictures (
  order_id   uuid primary key references public.orders (id) on delete cascade,
  job_id     uuid not null references public.ai_proof_jobs (id) on delete cascade,
  image_key  text not null,
  created_at timestamptz not null default now()
);
comment on table public.card_pictures is '사진 명함용 앞면 그림(워터마크 없음)의 R2 위치. 주문마다 하나. Worker와 아래 함수만 읽습니다';
alter table public.card_pictures enable row level security;
revoke all on public.card_pictures from public, anon, authenticated;

-- 1) 3060이 올린 그림 적기 — 전에 있던 그림의 위치를 돌려주면 Worker가 R2에서 지웁니다 --------------
create or replace function public.copybox_pc_set_card_picture(p_job_id uuid, p_image_key text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job   public.ai_proof_jobs%rowtype;
  v_order public.orders%rowtype;
  v_old   text;
begin
  select * into v_job from public.ai_proof_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'claimed' or v_job.kind <> 'make_print_pdf' then
    raise exception '가져간 확정 작업이 아닙니다.';
  end if;
  select * into v_order from public.orders where id = v_job.order_id;
  if not public.copybox_job_order_open(v_order.id) then
    raise exception '취소했거나 정보를 지운 주문입니다.';
  end if;
  if coalesce(p_image_key, '') not like 'proofs/' || v_order.customer_id || '/' || v_order.order_number || '/%' or p_image_key like '%..%' then
    raise exception '이 주문의 그림 경로가 아닙니다.';
  end if;
  select image_key into v_old from public.card_pictures where order_id = v_order.id for update;
  insert into public.card_pictures (order_id, job_id, image_key) values (v_order.id, p_job_id, p_image_key)
  on conflict (order_id) do update set job_id = excluded.job_id, image_key = excluded.image_key, created_at = now();
  return v_old;
end;
$$;

-- 2) 사진 명함으로 쓸 그림이 있는지 --------------------------------------------------------
create or replace function public.copybox_card_picture_ready(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.card_pictures p
    where p.order_id = p_order_id
      and p.job_id = (
        select j.id from public.ai_proof_jobs j
        where j.order_id = p_order_id and j.kind = 'make_print_pdf'
        order by j.created_at desc limit 1
      )
      and exists (select 1 from public.ai_proof_jobs j where j.id = p.job_id and j.status = 'done')
  );
$$;

-- 내 주문 목록에서 orders?select=*,card_picture 로 같이 읽습니다. 있는지만 알려 줍니다.
create or replace function public.card_picture(public.orders)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.copybox_card_picture_ready($1.id);
$$;

-- 3) 후기를 남긴 본인에게만 그림 위치 — Worker가 손님 토큰으로 부릅니다 --------------------------
create or replace function public.copybox_my_card_picture(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.image_key
    from public.card_pictures p
    join public.orders o on o.id = p.order_id
    join public.customers c on c.id = o.customer_id
    join public.reviews r on r.order_id = o.id and r.photo_card
   where p.order_id = p_order_id
     and c.auth_user_id = auth.uid()
     and c.deleted_at is null
     and o.status <> 'canceled'
     and o.payment_status = 'confirmed'
     and public.copybox_card_picture_ready(o.id);
$$;

-- 4) 받고 쓴 후기인지 — 38차와 같고, 3060 그림이 있는 명함을 더함 (앱은 src/lib/photo-card-rule.ts) -----
create or replace function public.copybox_mark_review_gift()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' then
    new.photo_card := old.photo_card;
    return new;
  end if;
  new.photo_card := exists (
    select 1 from public.orders o
    where o.id = new.order_id
      and o.product = 'card'
      and o.status <> 'canceled'
      and o.payment_status = 'confirmed'
      and o.proof_status = 'confirmed'
      and (
        public.copybox_card_picture_ready(o.id)
        or (
          o.card_info ->> 'fileUse' = 'print'
          and not exists (select 1 from public.card_proof_logs l where l.order_id = o.id and l.kind = 'revision')
          and (
            -- 사진은 앞면만 만듭니다. 보관 기간이 끝나 지운 파일은 이름만 남고 storage_path 가 비어 있어 사진을 만들 수 없습니다.
            case when jsonb_typeof(o.card_info -> 'design') = 'object'
              then not coalesce(o.card_info #> '{design,front,items}' @> '[{"kind":"logo"}]', false)
                or exists (select 1 from public.order_files f where f.order_id = o.id and f.role = 'logo' and f.storage_path is not null)
              else exists (select 1 from public.order_files f where f.order_id = o.id and f.role = 'body' and f.storage_path is not null and f.file_name ~* '\.(pdf|png|jpe?g)$')
            end
          )
        )
      )
  );
  return new;
end;
$$;

-- 5) 매일 지울 그림 (Worker cron) — R2에서 지운 뒤 줄을 지웁니다 ------------------------------
create or replace function public.copybox_due_card_pictures()
returns table (order_id uuid, image_key text)
language sql
stable
security definer
set search_path = public
as $$
  select p.order_id, p.image_key
    from public.card_pictures p
    join public.orders o on o.id = p.order_id
    join public.customers c on c.id = o.customer_id
   where c.deleted_at is not null
      or o.info_purged_at is not null
      or public.copybox_order_files_ended(o.id)
   limit 500;
$$;

create or replace function public.copybox_card_picture_purged(p_order_id uuid, p_image_key text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.card_pictures where order_id = p_order_id and image_key = p_image_key;
$$;

revoke all on function public.copybox_pc_set_card_picture(uuid, text) from public, anon, authenticated;
revoke all on function public.copybox_card_picture_ready(uuid) from public, anon, authenticated;
revoke all on function public.card_picture(public.orders) from public, anon;
revoke all on function public.copybox_my_card_picture(uuid) from public, anon;
revoke all on function public.copybox_mark_review_gift() from public, anon, authenticated;
revoke all on function public.copybox_due_card_pictures() from public, anon, authenticated;
revoke all on function public.copybox_card_picture_purged(uuid, text) from public, anon, authenticated;
grant execute on function public.copybox_pc_set_card_picture(uuid, text) to service_role;
grant execute on function public.card_picture(public.orders) to authenticated, service_role;
grant execute on function public.copybox_my_card_picture(uuid) to authenticated;
grant execute on function public.copybox_due_card_pictures() to service_role;
grant execute on function public.copybox_card_picture_purged(uuid, text) to service_role;
