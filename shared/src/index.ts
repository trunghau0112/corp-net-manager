export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  IT_HELPDESK = 'IT_HELPDESK',
  HR = 'HR',
  LEADER = 'LEADER',
  STAFF = 'STAFF',
  FIELD_SALE = 'FIELD_SALE',
}

export enum WorkStatus {
  ONLINE = 'ONLINE',
  IN_MEETING = 'IN_MEETING',
  CLIENT_VISIT = 'CLIENT_VISIT',
  LUNCH_BREAK = 'LUNCH_BREAK',
  DO_NOT_DISTURB = 'DO_NOT_DISTURB',
  IDLE = 'IDLE',
  OFFLINE = 'OFFLINE',
}

export enum LeaveCategory {
  PAID_FULL = 'PAID_FULL',         // Nghỉ có phép cả ngày (1.0)
  PAID_MORNING = 'PAID_MORNING',   // Nghỉ có phép buổi sáng (0.5)
  PAID_AFTERNOON = 'PAID_AFTERNOON', // Nghỉ có phép buổi chiều (0.5)
  UNPAID_FULL = 'UNPAID_FULL',     // Nghỉ không phép cả ngày (1.0)
  UNPAID_MORNING = 'UNPAID_MORNING', // Nghỉ không phép buổi sáng (0.5)
  UNPAID_AFTERNOON = 'UNPAID_AFTERNOON', // Nghỉ không phép buổi chiều (0.5)
  WORK_ON_HOLIDAY = 'WORK_ON_HOLIDAY',   // Yêu cầu làm việc ngày nghỉ
  OVERTIME = 'OVERTIME',           // Yêu cầu làm thêm ngoài giờ (OT)
  WFH_BUSINESS_TRIP = 'WFH_BUSINESS_TRIP', // Công tác / WFH
}

export enum ApprovalStatus {
  PENDING_LEADER = 'PENDING_LEADER',
  PENDING_HR = 'PENDING_HR',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

export enum AttendanceSource {
  PC_LAN_QR = 'PC_LAN_QR',
  MOBILE_SALE_GPS = 'MOBILE_SALE_GPS',
  MANUAL_CORRECTION = 'MANUAL_CORRECTION',
}
