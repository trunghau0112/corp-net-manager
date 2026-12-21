import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('123456', 10);

  // 1. System Settings
  const defaultSettings = [
    { key: 'enable_idle_tracking', value: 'false' },
    { key: 'grace_period_minutes', value: '10' },
    { key: 'monthly_late_quota', value: '3' },
    { key: 'company_name', value: 'Công ty TNHH Xuân Thu Toàn Phát' },
    { key: 'company_code', value: 'xttp' },
  ];
  for (const s of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  // 2. Default Shift
  const mainShift = await prisma.shift.upsert({
    where: { id: 'shift-main' },
    update: {},
    create: {
      id: 'shift-main',
      name: 'Ca hành chính',
      startTime: '08:30',
      endTime: '17:30',
      graceMinutes: 10,
    },
  });

  // 3. Departments
  const deptIT = await prisma.department.upsert({
    where: { code: 'IT' },
    update: {},
    create: { name: 'Phòng Công Nghệ / IT', code: 'IT' },
  });
  const deptHR = await prisma.department.upsert({
    where: { code: 'HR' },
    update: {},
    create: { name: 'Phòng Nhân Sự', code: 'HR' },
  });
  const deptSale = await prisma.department.upsert({
    where: { code: 'VP37D39' },
    update: {},
    create: { name: 'VP 37D39 -> Mr. Trung Hậu', code: 'VP37D39' },
  });

  // 4. Users across all roles
  const admin = await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      employeeCode: '80001',
      username: 'admin',
      passwordHash,
      fullName: 'Dev Super Admin',
      phone: '0901000001',
      cccdLast4: '0001',
      role: 'SUPER_ADMIN',
      departmentId: deptIT.id,
      shiftId: mainShift.id,
      allowExternalAccess: true,
      workStatus: 'OFFLINE',
    },
  });

  const helpdesk = await prisma.user.upsert({
    where: { username: 'helpdesk' },
    update: {},
    create: {
      employeeCode: '80002',
      username: 'helpdesk',
      passwordHash,
      fullName: 'Kỹ Thuật IT Helpdesk',
      phone: '0901000002',
      cccdLast4: '0002',
      role: 'IT_HELPDESK',
      departmentId: deptIT.id,
      shiftId: mainShift.id,
      allowExternalAccess: true,
      workStatus: 'OFFLINE',
    },
  });

  const hr = await prisma.user.upsert({
    where: { username: 'hr' },
    update: {},
    create: {
      employeeCode: '80003',
      username: 'hr',
      passwordHash,
      fullName: 'Quản Lý Nhân Sự (HR)',
      phone: '0901000003',
      cccdLast4: '0003',
      role: 'HR',
      departmentId: deptHR.id,
      shiftId: mainShift.id,
      allowExternalAccess: true,
      workStatus: 'OFFLINE',
    },
  });

  const leader = await prisma.user.upsert({
    where: { username: 'trantrunghau' },
    update: {},
    create: {
      employeeCode: '80028',
      username: 'trantrunghau',
      passwordHash,
      fullName: 'Trần Trung Hậu',
      phone: '0901000028',
      cccdLast4: '0028',
      role: 'LEADER',
      departmentId: deptSale.id,
      shiftId: mainShift.id,
      allowExternalAccess: true,
      workStatus: 'OFFLINE',
    },
  });

  await prisma.department.update({
    where: { id: deptSale.id },
    data: { leaderId: leader.id },
  });

  const sale1 = await prisma.user.upsert({
    where: { username: 'hanhduyen' },
    update: {},
    create: {
      employeeCode: '80032',
      username: 'hanhduyen',
      passwordHash,
      fullName: 'Đặng Thị Hạnh Duyên',
      phone: '0901000032',
      cccdLast4: '0032',
      role: 'FIELD_SALE',
      departmentId: deptSale.id,
      shiftId: mainShift.id,
      allowExternalAccess: false,
      workStatus: 'OFFLINE',
    },
  });

  const sale2 = await prisma.user.upsert({
    where: { username: 'thanhsang' },
    update: {},
    create: {
      employeeCode: '80167',
      username: 'thanhsang',
      passwordHash,
      fullName: 'Phạm Hoàng Thanh Sang',
      phone: '0901000167',
      cccdLast4: '0167',
      role: 'FIELD_SALE',
      departmentId: deptSale.id,
      shiftId: mainShift.id,
      allowExternalAccess: false,
      workStatus: 'OFFLINE',
    },
  });

  const staff1 = await prisma.user.upsert({
    where: { username: 'anhdung' },
    update: {},
    create: {
      employeeCode: '80443',
      username: 'anhdung',
      passwordHash,
      fullName: 'Nguyễn Anh Dũng',
      phone: '0901000443',
      cccdLast4: '0443',
      role: 'STAFF',
      departmentId: deptSale.id,
      shiftId: mainShift.id,
      allowExternalAccess: false,
      workStatus: 'OFFLINE',
    },
  });

  // 5. Leave Quotas
  const expiresAt = new Date('2027-03-31T23:59:59Z');
  for (const [u, days] of [
    [sale1, 2.0],
    [sale2, 2.0],
    [staff1, 1.0],
  ] as const) {
    const existing = await prisma.leaveQuota.findFirst({ where: { userId: u.id } });
    if (!existing) {
      await prisma.leaveQuota.create({
        data: {
          userId: u.id,
          totalDays: days,
          usedDays: 0,
          expiresAt,
          grantedById: hr.id,
          note: 'Cấp phép năm 2026-2027',
        },
      });
    }
  }

  // 6. Default General Chat Room
  const existingRoom = await prisma.chatRoom.findFirst({ where: { name: 'Toàn Công Ty' } });
  if (!existingRoom) {
    const room = await prisma.chatRoom.create({
      data: {
        name: 'Toàn Công Ty',
        type: 'GROUP',
        createdById: admin.id,
      },
    });
    for (const u of [admin, helpdesk, hr, leader, sale1, sale2, staff1]) {
      await prisma.chatMember.create({
        data: {
          roomId: room.id,
          userId: u.id,
          role: u.id === admin.id ? 'OWNER' : 'MEMBER',
        },
      });
    }
    await prisma.chatMessage.create({
      data: {
        roomId: room.id,
        senderId: admin.id,
        content: 'Chào mừng anh em đến với hệ thống LAN-HR Enterprise Suite! Mọi người có thể chat, gửi sticker, chấm công QR và gửi đơn trực tiếp tại đây.',
        messageType: 'TEXT',
      },
    });
  }

  console.log('Seeded LAN-HR database successfully!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
