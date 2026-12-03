# Thiệp cưới online

Thiệp cưới phong cách vintage (cảm hứng từ mẫu *Twilight Meadow*), kèm trang quản trị để thay ảnh, chữ, lịch trình, nhạc nền và xem danh sách khách xác nhận.

## Chạy

Cần Node.js 18 trở lên, không phải cài thêm thư viện.

```powershell
node server.js
```

- Thiệp: http://localhost:3000
- Quản trị: http://localhost:3000/admin — mật khẩu mặc định **admin123** (đổi ngay trong mục *Tài khoản*).
  Có thể đặt mật khẩu ban đầu bằng biến môi trường `ADMIN_PASSWORD` trước lần chạy đầu tiên.

## Trang quản trị

| Mục | Chức năng |
|---|---|
| Hình ảnh | Thay 9 ảnh trên thiệp (ảnh bìa, chuyển cảnh, nền, mã QR…). Ảnh tự nén còn tối đa 2400px. |
| Album ảnh | Thêm nhiều ảnh / kéo thả, sắp xếp, xoá |
| Cô dâu & Chú rể, Ngày & Địa điểm, Lời chào… | Sửa toàn bộ chữ trên thiệp |
| Lịch trình | Thêm/xoá/sắp xếp mốc giờ, chọn biểu tượng |
| Nhạc nền | Tải MP3 |
| Màu chủ đạo | Đổi bảng màu |
| Khách xác nhận | Thống kê, xuất CSV mở bằng Excel |

Nhớ bấm **Lưu thay đổi** (hoặc Ctrl+S) sau khi chỉnh.

## Dữ liệu

- `data/content.json` — nội dung thiệp (tạo từ `content.default.json` lần chạy đầu)
- `data/rsvp.json` — phản hồi của khách
- `data/config.json` — mật khẩu đã mã hoá
- `uploads/` — ảnh/nhạc đã tải lên

Sao lưu thư mục `data/` và `uploads/` là giữ được toàn bộ thiệp.

## Đưa lên mạng

Chạy được trên mọi VPS/hosting hỗ trợ Node.js (đặt biến `PORT` nếu cần). Nên đặt sau HTTPS (Nginx/Caddy, hoặc Cloudflare Tunnel) để bảo mật đăng nhập quản trị.
Lưu ý: các nền tảng serverless không có ổ đĩa lưu lâu dài (Vercel, Netlify) sẽ không giữ được ảnh tải lên.
