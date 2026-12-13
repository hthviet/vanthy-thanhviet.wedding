-- Danh sách khách mời: mỗi khách có 1 mã 5 ký tự (A-Z a-z 0-9) để tạo link riêng /?t=MÃ
CREATE TABLE IF NOT EXISTS guests (
  code TEXT PRIMARY KEY, name TEXT NOT NULL, side TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);
