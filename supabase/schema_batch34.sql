-- 카피박스 34차 — 명함 추천 뒷면 (2026-12-25)
--
-- 단면 손님이 [이 뒷면 넣기]를 누르면 인쇄 면이 양면이 되고, 고른 뒷면 그림을 role 'back' 파일로 같이 올립니다.
-- 금액은 그대로입니다(양면 컬러 값, copybox_validate_new_order 변경 없음).
--
-- schema_batch33.sql 다음에 실행 (여러 번 실행해도 안전). 7·8·9차를 다시 실행하면 이 파일도 다시 실행합니다.
-- 이 파일을 실행한 뒤 Worker 를 배포합니다.

-- 1) 파일 종류에 back 추가 ------------------------------------------------------------
alter table public.order_files drop constraint if exists order_files_role_check;
alter table public.order_files add constraint order_files_role_check
  check (role in ('body', 'cover', 'logo', 'sample', 'back', 'print', 'design'));
comment on column public.order_files.role is
  '본문(body) / 표지(cover) / AI 시안용 로고(logo)·기존 명함 사진(sample)·손님이 고른 추천 뒷면(back) / PC가 만든 확정 파일(사장님만): 인쇄용 PDF(print, 글자 전부 아웃라인) · 시안용 PDF(design, 글꼴 살아 있음)';

-- 2) 손님이 자기 주문에 올릴 수 있게 --------------------------------------------------------
drop policy if exists "order_files insert own" on public.order_files;
create policy "order_files insert own"
  on public.order_files for insert
  to authenticated
  with check (
    order_files.role in ('body', 'cover', 'logo', 'sample', 'back')
    and exists (
      select 1
      from public.orders o
      join public.customers c on c.id = o.customer_id
      where o.id = order_files.order_id
        and o.customer_id = order_files.customer_id
        and c.auth_user_id = auth.uid()
    )
  );

-- 3) 시안 PC에 넘기는 파일에도 추가 ----------------------------------------------------------
-- 작업 넘기는 함수(9차)는 이 목록만 바꿉니다.
do $$
declare
  v_def text := pg_get_functiondef('public.copybox_pc_claim_job(text, boolean)'::regprocedure);
begin
  if position('''sample'', ''back''' in v_def) = 0 then
    if position('f.role in (''logo'', ''sample'')' in v_def) = 0 then raise exception 'copybox_pc_claim_job 의 파일 종류를 찾지 못했어요.'; end if;
    execute replace(v_def, 'f.role in (''logo'', ''sample'')', 'f.role in (''logo'', ''sample'', ''back'')');
  end if;
end;
$$;
