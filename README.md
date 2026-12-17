# Bia Hơi POS — Ứng dụng Web Quản lý Phục vụ Bàn Nhà hàng

Ứng dụng web chạy cục bộ bằng **HTML5 + Tailwind CSS (CDN) + Vanilla JavaScript (ES6 Modules)** theo kiến trúc Clean Architecture 4 tầng (`domain`, `infrastructure`, `application`, `presentation`), hỗ trợ đầy đủ 5 vai trò nghiệp vụ và đồng bộ đa tab qua `BroadcastChannel`.

## Cách chạy trên Windows (1-click)

Nháy đúp chuột vào tệp `start_local.bat` ở thư mục gốc. Script tự động chọn cổng trống (`5502`+) và mở trình duyệt theo thứ tự dự phòng:
1. Python 3 (`scripts/local_server.py`)
2. Node.js (`scripts/local_server.cjs`)
3. Windows PowerShell tích hợp sẵn (`scripts/local_server.ps1`)

## Tài khoản Demo (Mật khẩu chung: `123456`)

| Số điện thoại | Họ tên | Vai trò |
| :--- | :--- | :--- |
| `0901000001` | Nguyễn Văn Quản | Quản lý nhà hàng |
| `0901000002` | Đỗ Tùng Dương | Nhân viên phục vụ |
| `0901000003` | Trần Thị Thu | Thu ngân |
| `0901000004` | Lê Văn Bếp | Bếp (`Bep`) |
| `0901000005` | Phạm Văn Bar | Quầy Bar (`QuayBar`) |
| `0901000006` | Hoàng Văn Kho | Thủ kho |

## Kiến trúc Clean Architecture (4 tầng)

- `js/domain`: Thực thể, enums, máy trạng thái, sự kiện miền (`events.js`) và toàn bộ hàm quy tắc nghiệp vụ thuần (`rules.js`).
- `js/infrastructure`: Lưu trữ 22 bảng + các bảng phụ trợ (`storageRepository.js`, `seedData.js`), hàng đợi ngoại tuyến chống trùng đơn (`IndexedDB` — `offlineQueue.js`), đồng bộ đa tab (`BroadcastChannel` — `syncChannel.js`), cổng mô phỏng VietQR & Webhook (`vietQrGateway.js`).
- `js/application`: 5 service điều phối nghiệp vụ (`authAdminService.js`, `tableOrderService.js`, `kitchenService.js`, `billingShiftService.js`, `inventoryMenuService.js`).
- `js/presentation`: Giao diện theo 5 vai trò (`PhucVu`, `BepPhaChe`, `ThuNgan`, `ThuKho`, `QuanLy`), mẫu in nhiệt 80mm, xuất CSV/JSON và bộ điều phối `app.js`.

## Phạm vi nghiệp vụ đã cài đặt

- Bao phủ đủ **11 Use Case (`UC-1`..`UC-11`)**, **12 Yêu cầu chức năng (`FR-1`..`FR-12`)**, **9 Yêu cầu phi chức năng (`NFR1`..`NFR9`)**, **32 Quy tắc nghiệp vụ (`BR-01`..`BR-32`)** và **17 tác nghiệp phục vụ (`NV01`..`NV17`)**.
- Hỗ trợ thanh toán tách phần hỗn hợp Tiền mặt + VietQR động (hết hạn 5 phút), xuất hóa đơn điện tử, kiểm kho lệch > 3% chờ Quản lý duyệt, phân ca/nhận ca đầu giờ, hàng đợi offline tự đồng bộ và xuất báo cáo CSV/JSON.

## Kiểm thử quy tắc nghiệp vụ

```bash
node tests/verify_business_rules.mjs
```

Bộ kiểm thử gồm **13 nhóm test tự động** bao phủ `BR-01`..`BR-32`, `UC-1`..`UC-11`, hàng đợi Offline (`idempotencyKey`) và xuất báo cáo `NFR9`.
