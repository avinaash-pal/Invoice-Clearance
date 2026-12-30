-- Per-viewer OCR usage, used to cap expensive invoice extraction.
create table if not exists ocr_usage (
  id text primary key,
  viewer_sub text not null,
  created_at timestamptz not null default now()
);

create index if not exists ocr_usage_viewer_created
  on ocr_usage (viewer_sub, created_at);
