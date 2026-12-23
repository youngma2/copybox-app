-- 주문·결제 사본 (Cloudflare D1) — npx wrangler d1 execute copybox-mirror --remote --file mirror-schema.sql
-- payload 에는 되살리기에 필요한 손님 정보가 들어 있어 5일 뒤 비웁니다. 나머지 칸(금액·상태)은 5년 보관합니다.
create table if not exists order_copies (
  order_id        text not null,
  changed_at      text not null,
  saved_at        text not null,
  order_number    text not null,
  ordered_at      text not null,
  product         text,
  status          text,
  payment_status  text,
  payment_method  text,
  total_price     integer,
  customer_id     text,
  withdrawn       integer not null default 0,
  payload         text,
  primary key (order_id, changed_at)
);
create index if not exists order_copies_changed_idx on order_copies (changed_at);
create index if not exists order_copies_customer_idx on order_copies (customer_id);
create index if not exists order_copies_ordered_idx on order_copies (ordered_at);
