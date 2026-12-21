# LAN-HR Enterprise Suite (`corp-net-manager`)

Hệ thống Quản trị Nhân sự, Chấm công LAN (thay thế Jobcan), Chat nội bộ, Quản trị Thiết bị mạng LAN, Điều khiển IT từ xa & Check-in Sale thị trường.

---

## 1. Yêu Cầu Cài Đặt (Prerequisites)

### Trên Máy Chủ (Server văn phòng)
- **Node.js >= 20** (khuyên dùng v22/v24 LTS) + **npm**
- **Git**
- *(Tùy chọn cho Production > 50 nhân sự)*: **Docker Desktop** (chạy `docker-compose.yml` gồm PostgreSQL 16 + Redis 7 + MinIO)
- **Windows Firewall**: Cho phép mở các cổng sau trên mạng LAN (`Private/Domain`):
  - `TCP 4000` (Backend API & Socket.IO)
  - `TCP 3000` (Web Admin & PWA)
  - `UDP 45454` (Auto-Discovery để máy nhân viên tự tìm thấy IP Server trong LAN)

### Trên Máy Nhân Viên (Client PC/Laptop)
- **Windows 10 / Windows 11**
- **Node.js >= 20** (nếu chạy bản dev qua `START_DESKTOP.bat`; khi đóng gói `.exe` thì không cần cài Node.js)

### Trên Điện Thoại (Mobile App)
- Tải app **Expo Go** trên App Store (iPhone) hoặc CH Play (Android) để chạy test trực tiếp, hoặc mở trình duyệt vào `http://<IP-Máy-Chủ>:3000`.

---

## 2. Hướng Dẫn Cài Đặt Từ Đầu Sau Khi Clone Repo

```bash
git clone https://github.com/trunghau0112/corp-net-manager.git
cd corp-net-manager
```

### Bước 1: Cài đặt Backend & Khởi tạo Database (Trên Máy Chủ)
```bash
cd backend
npm install
```

Tạo file `backend/.env` với nội dung:
```env
PORT=4000
DATABASE_URL="file:./dev.db"
JWT_SECRET="lan_hr_super_secret_key_change_in_prod"
LAN_SUBNET_PREFIXES="127.0.0.1,::1,192.168.,10.,172.16."
```

Khởi tạo bảng database và dữ liệu mẫu (các tài khoản demo: `admin`, `hr`, `helpdesk`, `trantrunghau`, `hanhduyen`, `anhdung` — mật khẩu mặc định `123456`):
```bash
npx prisma generate
npx prisma db push
npx tsx prisma/seed.ts
```

### Bước 2: Cài đặt Web Admin & PWA (Trên Máy Chủ)
```bash
cd ../web-admin
npm install
```

### Bước 3: Cài đặt Desktop Agent (Trên Máy Nhân Viên hoặc Máy Chủ)
```bash
cd ../desktop-agent
npm install
```

### Bước 4: Cài đặt Mobile App (Nếu test Expo trên điện thoại)
```bash
cd ../mobile-app
npm install
```

---

## 3. Cách Chạy Hệ Thống Để Test Trên Mạng LAN Công Ty

1. **Trên 1 máy đóng vai Máy Chủ**:
   - Chạy `START_DEV.bat` (mở Backend cổng `4000` + Web Admin cổng `3000` + UDP Discovery `45454`).
   - Xem IP LAN của Máy Chủ bằng lệnh `ipconfig` (VD: `192.168.1.50`).
2. **Trên các máy tính Nhân Viên khác trong công ty**:
   - Chỉ cần chạy `START_DESKTOP.bat` (`desktop-agent`).
   - App PC tự động quét UDP trong mạng LAN để tìm ra IP Máy Chủ (`192.168.1.50:4000`), không cần nhập IP thủ công.
3. **Trên Điện Thoại (cùng Wifi LAN công ty)**:
   - Chạy `START_MOBILE.bat` trên máy tính và dùng **Expo Go** quét mã QR, nhập địa chỉ Server là `http://<IP-Máy-Chủ>:4000` (VD: `http://192.168.1.50:4000`).
   - Hoặc mở trình duyệt điện thoại vào `http://<IP-Máy-Chủ>:3000`.

---

## 4. Tài Khoản Demo Mặc Định (Mật khẩu: `123456`)

| Username | Vai trò | Quyền hạn |
| :--- | :--- | :--- |
| `admin` | `SUPER_ADMIN` | Toàn quyền hệ thống |
| `helpdesk` | `IT_HELPDESK` | Thiết bị LAN, Ticket, Cấp lại MK, Điều khiển từ xa |
| `hr` | `HR` | Nhân sự, Quỹ phép, Duyệt đơn cấp 2, Chốt lương & Xuất Excel |
| `trantrunghau` | `LEADER` | Quản lý nhóm `VP 37D39`, Duyệt đơn cấp 1, Xin tạo user |
| `hanhduyen` | `FIELD_SALE` | Sale thị trường (Check-in GPS, Xin đi gặp khách, Chat) |
| `anhdung` | `STAFF` | Nhân viên văn phòng (Chỉ LAN, Check-in PC, Đơn từ, Chat) |
