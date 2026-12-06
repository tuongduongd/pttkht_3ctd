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

## Kiểm thử quy tắc nghiệp vụ

```bash
node tests/verify_business_rules.mjs
```
