create table if not exists case_share_records (
  id text primary key,
  pen_name text not null,
  template_id text not null,
  template_name text not null,
  template_summary text not null default '',
  segments text not null,
  submitted_at double precision not null,
  approved_at double precision,
  status text not null,
  client_nonce text
);

create unique index if not exists case_share_records_client_nonce
  on case_share_records (client_nonce)
  where client_nonce is not null;

create index if not exists case_share_records_template
  on case_share_records (template_id, status);

create table if not exists case_share_sensitive_words (
  word text primary key
);

create table if not exists public_feedback (
  case_id text primary key,
  template_id text not null,
  accurate integer not null default 0,
  inaccurate integer not null default 0
);

create index if not exists public_feedback_template
  on public_feedback (template_id);
