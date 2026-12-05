-- khách đồng ý hiện lời chúc ở cuối thiệp (phiếu cũ: ẩn, chủ thiệp tự bật trong trang quản trị)
ALTER TABLE rsvp ADD COLUMN pub INTEGER NOT NULL DEFAULT 0;
