-- Phiên bản thiệp (vd. "v" = tiệc nhà trai ở /v): khách mời được gán phiên bản, phản hồi RSVP ghi lại phiên bản khách đã xem
-- '' = bản gốc (mọi khách và phản hồi đã có giữ nguyên ở bản gốc)
ALTER TABLE guests ADD COLUMN variant TEXT NOT NULL DEFAULT '';
ALTER TABLE rsvp ADD COLUMN variant TEXT NOT NULL DEFAULT '';
