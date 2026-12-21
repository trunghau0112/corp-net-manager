# LAN-HR Enterprise Suite

Hệ thống Quản trị Nhân sự, Chấm công (thay thế Jobcan), Chat nội bộ chuẩn Zalo, Quản trị Thiết bị mạng LAN & Check-in Sale thị trường.

## Cấu trúc Monorepo

- `backend/`: NestJS + Prisma + Socket.IO (REST API, RBAC, QR Check-in, Leave/Payroll, Chat, LAN Device Admin)
- `web-admin/`: Next.js (App Router) + Tailwind CSS + shadcn/ui (Admin/HR/Leader/IT/Employee/Sale PWA)
- `desktop-agent/`: Windows Desktop Agent (Auto-start Tray, Hardware UUID/MAC, Dynamic QR Check-in, Chat LAN)
- `shared/`: Shared TypeScript types, RBAC permissions, enums

## Khởi chạy nhanh (Dev)

```bash
# 1. Cài dependencies
npm install

# 2. Chạy Backend
npm run dev:backend

# 3. Chạy Web Admin & PWA
npm run dev:web
```
