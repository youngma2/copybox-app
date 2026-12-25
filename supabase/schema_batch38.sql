-- 카피박스 38차 — 후기를 쓴 손님에게 주는 사진 명함 (2026-12-25)
--
-- 명함 주문에 후기를 남기면 별점과 상관없이 사진 명함(카톡 등으로 보내는 그림)을 줍니다. 그림은 손님 기기에서 만들고 저장하지 않습니다.
-- 대가를 받고 쓴 후기는 그 사실을 후기 옆에 표시해야 하므로(공정위 추천·보증 심사지침 Ⅴ.6), 표시할지는 손님 값이 아니라 DB가 정합니다.
-- 조건은 앱의 src/lib/photo-card-rule.ts 와 같게 둡니다.
--
-- schema_batch36.sql 다음에 실행 (37차가 있으면 그 뒤에, 여러 번 실행해도 안전).

alter table public.reviews add column if not exists photo_card boolean not null default false;
comment on column public.reviews.photo_card is '사진 명함을 받고 쓴 후기 — 공개 화면에 표시. 후기를 남길 때 DB가 정함';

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
      and o.card_info ->> 'fileUse' = 'print'
      and not exists (select 1 from public.card_proof_logs l where l.order_id = o.id and l.kind = 'revision')
      and (
        -- 보관 기간이 끝나 지운 파일은 이름만 남고 storage_path 가 비어 있어 사진을 만들 수 없습니다.
        case when jsonb_typeof(o.card_info -> 'design') = 'object'
          then not coalesce(o.card_info #> '{design,front,items}' @> '[{"kind":"logo"}]' or o.card_info #> '{design,back,items}' @> '[{"kind":"logo"}]', false)
            or exists (select 1 from public.order_files f where f.order_id = o.id and f.role = 'logo' and f.storage_path is not null)
          else exists (select 1 from public.order_files f where f.order_id = o.id and f.role = 'body' and f.storage_path is not null and f.file_name ~* '\.(pdf|png|jpe?g)$')
        end
      )
  );
  return new;
end;
$$;
revoke all on function public.copybox_mark_review_gift() from public, anon, authenticated;

drop trigger if exists reviews_mark_gift on public.reviews;
create trigger reviews_mark_gift
  before insert or update on public.reviews
  for each row execute function public.copybox_mark_review_gift();

-- 사장님이 숨긴 후기도 쓴 손님은 자기 것을 봅니다 — 숨겨도 사진 명함은 그대로 받습니다.
drop policy if exists "reviews select own" on public.reviews;
create policy "reviews select own"
  on public.reviews for select
  to authenticated
  using (exists (select 1 from public.customers c where c.id = reviews.customer_id and c.auth_user_id = auth.uid()));
