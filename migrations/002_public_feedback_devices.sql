-- 同一设备对同一篇公开案例只能记一次投票。计数仍在 public_feedback。
create table if not exists public_feedback_devices (
  case_id text not null,
  device_id text not null,
  mark text not null,
  voted_at double precision not null,
  primary key (case_id, device_id)
);

create index if not exists public_feedback_devices_device
  on public_feedback_devices (device_id);
