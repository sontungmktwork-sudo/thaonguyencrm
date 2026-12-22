# Thảo Nguyên Inbox

Hộp thư gộp cho bán hàng online: **Facebook Fanpage · Instagram · Zalo OA** trong một màn hình.
Chạy trên **Supabase** (cơ sở dữ liệu, đăng nhập, máy chủ Edge Function, cập nhật tức thì) và **GitHub Pages** (giao diện web).
App riêng, tách biệt hoàn toàn với CRM.

## Tính năng
- **Hội thoại**: tin nhắn và bình luận của mọi kênh, hiện ngay khi khách gửi. Lọc: Chưa đọc, Chưa trả lời, Tin nhắn, Bình luận, Có SĐT, Của tôi, theo kênh, theo thẻ. Tìm theo tên, SĐT, nội dung.
- **Tự nhận số điện thoại** khách gửi trong tin nhắn/bình luận (0912.345.678, +84…).
- **Thẻ** và **mẫu trả lời nhanh**: gõ `/chao` trong ô chat; `{ten}` tự điền tên khách.
- **Bình luận**: trả lời công khai, nhắn riêng sang Messenger, ẩn/hiện, thích, xóa (quản lý).
- **Tự động từng kênh**: ẩn bình luận có SĐT (hoặc ẩn tất cả), tự trả lời bình luận đầu tiên, tự nhắn riêng người bình luận, tự chào khách nhắn lần đầu. Nhiều mẫu cách nhau bằng dòng `---` để chọn ngẫu nhiên.
- **Lên đơn trong chat**: sản phẩm, phí giao, giảm giá, COD; một bấm gửi tin xác nhận đơn. Trang Đơn hàng theo trạng thái.
- **Tự chia hội thoại mới** lần lượt cho nhân viên.
- **Khách hàng**: danh sách khách tự gom từ hội thoại và đơn hàng (30 phút/lần, hoặc bấm *Cập nhật từ hội thoại*), tải file Excel/CSV lên (trùng SĐT tự gộp), lấy người quan tâm Zalo OA, xuất file. Mục **Cần chăm sóc**: đến hẹn, lâu chưa liên hệ (mặc định 30 ngày, đổi ở ⚙), hỏi nhưng chưa mua. Ghi lịch sử chăm sóc, hẹn ngày gọi lại, mở chat với khách.
- **Phân quyền**: Chủ / Quản lý đủ quyền. Từng Nhân viên được chọn: phạm vi hội thoại (tất cả / của mình + chưa giao / chỉ của mình), xem SĐT, lên đơn, giao việc, ẩn bình luận, xem báo cáo, xem/sửa/nhập/xuất khách. Phạm vi, lên đơn, giao việc, khách hàng được chặn ở cơ sở dữ liệu (RLS); ẩn SĐT là che trên màn hình. Nhân viên không bao giờ xóa được tin nhắn hay gỡ kênh.
- **Tải hội thoại cũ**: Cài đặt → kênh → *⟲ Tải hội thoại cũ* kéo các cuộc trò chuyện có trước lúc kết nối (Fanpage, Instagram, Zalo OA) vào app.
- **Dùng trên điện thoại**: giao diện tự co giãn; cài như app qua *Thêm vào màn hình chính*.
- **Báo cáo** theo kênh và nhân viên, kèm **chăm khách & trễ khách** từng nhân viên: tin đã gửi, phản hồi trung bình, số lượt trả lời trễ (mặc định quá 15 phút, đổi được), khách đang chờ, lần chăm sóc, quá hẹn chăm sóc, khách lâu chưa liên hệ.

## Cấu trúc
- `docs/` – giao diện web (JavaScript thuần, không cần build), GitHub Pages chạy thẳng thư mục này. Sửa `docs/config.js` cho đúng dự án.
- `supabase/migrations/001_init.sql` – bảng, phân quyền (RLS), hàm `ingest` ghi tin nhắn, realtime.
- `supabase/functions/inbox/` – máy chủ (Edge Function `inbox`):
  - `POST /functions/v1/inbox` – app web gọi (gửi tin, trả lời/ẩn bình luận, kết nối kênh, nhân viên)
  - `/functions/v1/inbox/webhook/facebook` – Facebook + Instagram gửi tin về
  - `/functions/v1/inbox/webhook/zalo` – Zalo OA gửi tin về
  - `/functions/v1/inbox/zalo/callback` – Zalo chuyển về sau khi chủ OA cấp quyền
  - `/functions/v1/inbox/cron` – pg_cron gọi 6 giờ/lần để làm mới mã Zalo

Khóa ứng dụng Facebook/Zalo (App ID, App Secret, OA Secret) nhập được ngay trong app: **Cài đặt → 🔑 Ứng dụng Facebook & Zalo** (chỉ tài khoản Chủ), lưu ở bảng `secrets` chỉ máy chủ đọc; hoặc đặt trong Supabase Secrets (ưu tiên).

Bảo mật: mã truy cập Fanpage/Zalo nằm ở bảng `secrets`, trình duyệt không đọc được. Tin nhắn chỉ máy chủ được ghi. Đăng ký tự do bị tắt: chỉ chủ/quản lý tạo tài khoản nhân viên.

## Cài đặt

### 1. Supabase
1. supabase.com → New project (vùng Singapore). Ghi lại **Project ref** (phần đầu của `https://<ref>.supabase.co`).
2. Chạy lần lượt `supabase/migrations/001_init.sql` rồi `002_customers_perms.sql`, `003_staff_report.sql` (SQL Editor, hoặc `supabase db push`).
3. Authentication → Sign In / Providers → tắt **Allow new users to sign up**.
4. Triển khai máy chủ: `supabase functions deploy inbox --no-verify-jwt --project-ref <ref>`
5. Đặt biến bí mật cho máy chủ (Edge Functions → Secrets, hoặc `supabase secrets set`):
   | Tên | Giá trị |
   |---|---|
   | `APP_URL` | địa chỉ web, vd `https://<tai-khoan>.github.io/thaonguyen-inbox` |
   | `FB_APP_ID`, `FB_APP_SECRET` | từ ứng dụng Facebook |
   | `FB_VERIFY_TOKEN` | chuỗi tự đặt, điền giống ở Webhook Facebook |
   | `ZALO_APP_ID`, `ZALO_APP_SECRET`, `ZALO_OA_SECRET` | từ ứng dụng Zalo |
   | `CRON_SECRET` | chuỗi ngẫu nhiên, giống trong lệnh cron dưới |
6. Lịch làm mới mã Zalo (SQL Editor):
   ```sql
   select cron.schedule('zalo-refresh', '17 */6 * * *', $$
     select net.http_post(url := 'https://<ref>.supabase.co/functions/v1/inbox/cron',
                          headers := '{"x-cron-secret": "<CRON_SECRET>"}'::jsonb) $$);
   ```
7. Điền `SUPABASE_URL` vào `docs/config.js` (khóa công khai và FB App ID app tự lấy từ máy chủ).

### 2. GitHub Pages
Settings → Pages → Source: **Deploy from a branch**, Branch: `main`, thư mục `/docs` → Save. Mỗi lần thay đổi trong `docs/`, trang web tự cập nhật.

### 5. Dùng
1. Mở trang web → **Cài đặt lần đầu** → tạo tài khoản chủ.
2. Cài đặt → **Kết nối Facebook / Instagram**, **Kết nối Zalo OA**.
3. Bấm **⚡ Tự động** ở từng kênh để bật ẩn bình luận có SĐT, tự trả lời…
4. Thêm nhân viên, thẻ, mẫu trả lời nhanh, sản phẩm.

## Kết nối Fanpage Facebook / Instagram
Cài 1 lần (người cài đặt), sau đó chủ shop chỉ bấm **Cài đặt → Kết nối Fanpage** và đăng nhập Facebook:
1. developers.facebook.com → Create App (Business). App domains: tên miền trang app; Privacy Policy / Data Deletion URL: `.../privacy.html`.
2. Facebook Login → bật Login with JavaScript SDK, Allowed Domains = tên miền trang app.
3. Messenger → Webhooks: Callback `https://<ref>.supabase.co/functions/v1/inbox/webhook/facebook`, Verify token = secret `FB_VERIFY_TOKEN`; trường `messages, message_echoes, messaging_postbacks, feed`.
4. App ID / App Secret nhập trong app: **Cài đặt → 🔑 Ứng dụng Facebook** (tài khoản Chủ).
5. Xác minh doanh nghiệp + App Review (quyền pages_*), chuyển Live.

Kết nối **Zalo** đã gỡ (làm lại sau).

## Giới hạn của nền tảng
- Facebook/Instagram chỉ cho nhắn khách **trong 24 giờ** kể từ tin cuối của khách. Nhắn riêng từ bình luận: **1 lần mỗi bình luận**.
- Zalo OA: chỉ nhắn được khách tương tác với OA trong **7 ngày** gần nhất; một số gói OA giới hạn số tin.
- Bình luận bị ẩn: khách và bạn bè của khách vẫn thấy, người khác không thấy.
- Tin nhắn trước khi kết nối không được tải về.

## Sao lưu tự động (phần mềm bán hàng)
- Mỗi đêm 2 giờ sáng (giờ Việt Nam), lịch `auto-backup` (pg_cron) gọi `POST /functions/v1/banhang/backup` với khóa trong bảng `bh_sys`.
  Máy chủ xuất mọi bảng `public` (trừ `secrets`, `bh_sys`, `pending`) thành 1 file JSON nén gzip, đọc lại kiểm tra số dòng,
  cất ở kho riêng tư `backups` của Supabase Storage, ghi vào bảng `bh_backups`, giữ 30 ngày (luôn giữ ít nhất 7 bản).
- Chủ / quản lý xem, tải về, hoặc bấm "Sao lưu ngay" ở Thiết lập → Sao lưu dữ liệu. Chuông thông báo nhắc khi quá 7 ngày chưa tải bản nào về máy
  hoặc khi sao lưu tự động không chạy quá 2 ngày.
- Khôi phục: file có dạng `{ "tables": { "<tên bảng>": [ ...các dòng ] } }`; nạp lại từng bảng bằng tài khoản kỹ thuật
  (tạm tắt các trigger chặn sửa tồn kho/công nợ khi nạp). Tài khoản đăng nhập (auth) không nằm trong file: tạo lại rồi gắn `user_id` cho `bh_staff`.
