-- 카피박스 15차 DB 마이그레이션 — 방문 수령 확인 [받았어요] (Supabase 운영 모드용)
--
--   영민님 지시(2026-12-23): 매장에서 물건을 건넬 때 사장님이 그 물건 사진을 찍어 그 주문에 올리면,
--   손님은 내 주문 이력에서 사진을 보고 [받았어요]를 누릅니다. 누른 시각을 주문에 남깁니다.
--   사진은 건넨 물건만 찍습니다(얼굴·다른 손님 물건·서류 속 글자가 보이지 않게).
--   사진 보관은 인쇄 파일과 같은 규칙: 출고·배송 완료 뒤 14일(pdf_purge_at)이 지나면 매일 새벽 Worker 가 지웁니다.
--   적용 순서: schema.sql → batch4 … → batch14 → 이 파일. 여러 번 실행해도 됩니다.

-- 1) 손님이 [받았어요]를 누른 시각 ---------------------------------------------
alter table public.orders add column if not exists pickup_confirmed_at timestamptz;
comment on column public.orders.pickup_confirmed_at is '방문 수령: 손님이 건네받은 물건 사진을 보고 [받았어요]를 누른 시각';

-- 2) [받았어요] — 본인 주문 · 방문 수령 · 사진이 있을 때만 -------------------------
--    완료·출고 상태면 '배송 완료'로 넘기고, 파기 예정일(14일 뒤)을 잡습니다.
create or replace function public.copybox_confirm_pickup(p_order_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_owner uuid;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception '주문을 찾을 수 없어요.'; end if;
  select auth_user_id into v_owner from public.customers where id = v_order.customer_id;
  if v_owner is distinct from auth.uid() then
    raise exception '본인 주문만 확인할 수 있어요.';
  end if;
  if v_order.pickup <> 'store' then raise exception '방문 수령 주문만 [받았어요]를 누를 수 있어요.'; end if;
  if v_order.status = 'canceled' then raise exception '취소된 주문이에요.'; end if;
  if not exists (select 1 from public.pickup_photos where order_id = p_order_id) then
    raise exception '사장님이 건넨 물건 사진을 올린 뒤에 누를 수 있어요.';
  end if;
  if v_order.pickup_confirmed_at is not null then return v_order.pickup_confirmed_at; end if;

  update public.orders
    set pickup_confirmed_at = now(),
        status = case when status in ('done', 'shipped') then 'delivered' else status end,
        pdf_purge_at = case when status in ('done', 'shipped', 'delivered')
                            then coalesce(pdf_purge_at, now() + interval '14 days') else pdf_purge_at end,
        updated_at = now()
    where id = p_order_id;
  return now();
end;
$$;

revoke all on function public.copybox_confirm_pickup(uuid) from public, anon;
grant execute on function public.copybox_confirm_pickup(uuid) to authenticated;

-- 3) 사진 파기 — 파기 예정일이 지난 주문의 방문 수령 사진을 지웁니다 (Worker cron 이 서비스 키로만) -----
--    [받았어요] 시각은 주문에 그대로 남습니다.
create or replace function public.copybox_purge_due_pickup_photos()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  delete from public.pickup_photos p
    using public.orders o
    where o.id = p.order_id
      and o.pdf_purge_at is not null
      and o.pdf_purge_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.copybox_purge_due_pickup_photos() from public, anon, authenticated;
grant execute on function public.copybox_purge_due_pickup_photos() to service_role;
