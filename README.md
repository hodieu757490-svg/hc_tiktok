# hc_tiktok

Resource FiveM cho TikTok Live, dùng Qbox và `ox_lib`. Quà tặng, lượt thích, follow, share và thông báo đăng ký từ livestream có thể kích hoạt hiệu ứng đã cấu hình trong game.

## Yêu cầu

- FiveM server chạy Qbox, có `ox_lib`.
- Node.js 22.19 trở lên trên máy chạy bridge.
- Máy FiveM và người chơi có thể truy cập bridge qua mạng.

## Cài resource FiveM

1. Đặt thư mục `hc_tiktok` trong thư mục resources, ví dụ `resources/[qbx]/hc_tiktok`.
2. Đảm bảo `ox_lib` được cài và khởi động trước resource này.
3. Thêm vào `server.cfg`:

   ```cfg
   ensure ox_lib
   ensure hc_tiktok
   add_ace group.admin hc_tiktok.admin allow
   ```

   Nếu nhóm quản trị của bạn không phải `group.admin`, hãy cấp ACE `hc_tiktok.admin` cho đúng nhóm.

## Cài và chạy TikTok bridge

Bridge là dịch vụ Node.js riêng, phải chạy liên tục khi cần dùng tính năng TikTok Live.

1. Cài Node.js 22.19 trở lên trên máy host bridge.
2. Mở terminal tại thư mục `hc_tiktok/bridge` và cài thư viện:

   ```powershell
   npm install
   ```

3. Tạo file cấu hình riêng từ mẫu:

   ```powershell
   Copy-Item .env.example .env
   notepad .env
   ```

4. Trong `.env`, đặt `BRIDGE_API_KEY` thành chuỗi bí mật dài, ngẫu nhiên. Đặt `PUBLIC_WS_URL` thành địa chỉ WebSocket mà người chơi truy cập được, có dạng `ws://TEN_MAY:3010/ws` hoặc `wss://TEN_MIEN/ws`.
5. Chạy bridge:

   ```powershell
   npm start
   ```

   Kiểm tra `http://TEN_MAY:3010/health`; kết quả bình thường là `{"ok":true}`. Với người chơi ở ngoài mạng LAN, hãy dùng tên miền và HTTPS/WSS qua reverse proxy, đồng thời mở định tuyến mạng cần thiết.

## Kết nối bridge với FiveM

Thêm vào `server.cfg`. Địa chỉ session phải truy cập được từ máy chạy FiveM. Khóa phải giống với `BRIDGE_API_KEY` trong `bridge/.env`:

```cfg
set hc_tiktok_bridge_session_url "http://TEN_MAY:3010/session"
set hc_tiktok_bridge_api_key "CHUOI_BI_MAT_GIONG_TRONG_BRIDGE_ENV"
```

Nếu dùng reverse proxy HTTPS, thay URL bằng `https://TEN_MIEN/session`. Khởi động lại resource hoặc server sau khi đổi cấu hình. Không đặt API key trong file client/NUI hoặc chia sẻ công khai.

## Cấp quyền cho streamer

Quản trị viên có ACE `hc_tiktok.admin` dùng các lệnh:

- `/tiktokgrant <serverId> <username>`: cấp TikTok username cho người chơi.
- `/tiktokrevoke <serverId>`: thu hồi quyền.
- `/tiktoklist`: xem danh sách đã cấp quyền.

Người chơi mở giao diện bằng `/tiktok`. Hiệu ứng và giới hạn có thể chỉnh trong `config.lua`.

## Đưa lên GitHub và giữ kín cấu hình

File `.env` và `node_modules` được loại khỏi Git. Chỉ commit `bridge/.env.example` làm mẫu; không thay nội dung mẫu bằng khóa thật. Trước khi push, kiểm tra danh sách file đã stage bằng `git status`.
