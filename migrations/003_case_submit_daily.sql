-- 确认分享的日上限按 IP 和上海自然日计数。过期的日子会删掉。
create table if not exists case_submit_daily (
  ip text not null,
  day text not null,
  count integer not null default 0,
  primary key (ip, day)
);
