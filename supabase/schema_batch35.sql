-- 카피박스 35차 — 안료 잉크 혼합: 어느 쪽을 컬러로, 어느 쪽을 흑백으로 뽑는지 (영민님 2026-12-25)
--
-- color_page_list — 컬러로 뽑는 쪽 번호. 개수는 color_pages 와 같아야 합니다.
-- gray_page_list  — 색이 있지만 손님이 [흑백으로 뽑기]를 고른 쪽 번호. mono_pages 안에 들어갑니다.
-- 번호는 본문 파일을 순서대로 이어 붙인 쪽(1부터)이고, 쪽수를 직접 적은 주문은 둘 다 null 입니다.
-- 금액은 color_pages·mono_pages 로만 정해지므로 copybox_validate_new_order() 는 그대로입니다.
--
-- schema_batch33.sql 다음에 실행 (여러 번 실행해도 안전).

alter table public.orders add column if not exists color_page_list integer[];
alter table public.orders add column if not exists gray_page_list integer[];
comment on column public.orders.color_page_list is '안료 잉크 혼합 — 컬러로 뽑는 쪽 번호(본문을 이어 붙인 순서, 1부터). 직접 적은 쪽수면 null';
comment on column public.orders.gray_page_list is '안료 잉크 혼합 — 색이 있지만 손님이 흑백으로 뽑기로 한 쪽 번호. 없으면 null';

-- 작은 번호부터 겹치지 않게 적힌 1~최대쪽 번호인지
create or replace function public.copybox_page_list_ok(p_list integer[], p_pages integer)
returns boolean
language sql
immutable
set search_path = public
as $$
  select array_ndims(p_list) = 1
     and array_position(p_list, null) is null
     and p_list = (select array_agg(distinct page order by page) from unnest(p_list) as page)
     and p_list[1] >= 1
     and p_list[array_length(p_list, 1)] <= p_pages;
$$;
revoke all on function public.copybox_page_list_ok(integer[], integer) from public, anon, authenticated;

create or replace function public.copybox_check_page_lists()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.color_page_list = '{}' then new.color_page_list := null; end if;
  if new.gray_page_list = '{}' then new.gray_page_list := null; end if;
  if new.product <> 'ink' or new.color_mode <> 'mixed' then
    new.color_page_list := null;
    new.gray_page_list := null;
    return new;
  end if;
  if new.color_page_list is null and new.gray_page_list is null then
    return new;
  end if;
  if new.color_page_list is null
    or public.copybox_page_list_ok(new.color_page_list, new.pages) is not true
    or array_length(new.color_page_list, 1) is distinct from new.color_pages then
    raise exception '컬러 쪽 번호가 쪽수와 맞지 않아요. 파일을 다시 올려 주세요.';
  end if;
  if new.gray_page_list is not null and (
    public.copybox_page_list_ok(new.gray_page_list, new.pages) is not true
    or array_length(new.gray_page_list, 1) > coalesce(new.mono_pages, 0)
    or new.gray_page_list && new.color_page_list
  ) then
    raise exception '흑백으로 뽑을 쪽 번호가 맞지 않아요. 파일을 다시 올려 주세요.';
  end if;
  return new;
end;
$$;
revoke all on function public.copybox_check_page_lists() from public, anon, authenticated;

drop trigger if exists orders_check_page_lists on public.orders;
create trigger orders_check_page_lists before insert on public.orders
  for each row execute function public.copybox_check_page_lists();
