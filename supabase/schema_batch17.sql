-- =============================================================================
-- 카피박스 17차 — 명함 '지난번 확정 시안과 같게': 3060(AI) 시안 주문도 이어지게
--
-- 6차의 확인 규칙은 시안 파일이 DB(proof_url)에 있을 때만 원래 주문을 연결했습니다.
-- 9차부터 3060 시안 그림은 R2에 두고 image_key 만 적으므로, 손님이 골라도 reorder_of 가 비워졌습니다.
-- → proof_url 또는 image_key 가 있으면 연결합니다. 나머지 조건(같은 손님·명함·[보관] 체크)은 그대로입니다.
--
-- 9차(image_key 칸) 뒤에 실행합니다. 여러 번 실행해도 됩니다.
-- =============================================================================

create or replace function public.copybox_check_reorder_of()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reorder_of is not null and not exists (
    select 1
    from public.orders o
    join public.card_proof_logs l on l.order_id = o.id
    where o.id = new.reorder_of
      and o.customer_id = new.customer_id
      and o.product = 'card'
      and new.product = 'card'
      and l.kind = 'proof'
      and l.retain
      and (l.proof_url is not null or l.image_key is not null)
  ) then
    new.reorder_of := null;
  end if;
  return new;
end;
$$;
