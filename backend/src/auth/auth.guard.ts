import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import * as os from 'os';
import { PrismaService } from '../prisma/prisma.service';

let cachedOfficePublicIpv4: string | null = null;
let cachedOfficePublicIpv6Prefix: string | null = null;
let lastIpRefreshAt = 0;

function getIpv6Prefix64(ip: string): string | null {
  if (!ip.includes(':')) return null;
  const parts = ip.split(':');
  return parts.length >= 4 ? parts.slice(0, 4).join(':') + ':' : null;
}

export async function refreshOfficePublicIps() {
  lastIpRefreshAt = Date.now();
  try {
    const res4 = await fetch('https://api4.ipify.org?format=text');
    if (res4.ok) {
      const txt = (await res4.text()).trim();
      if (txt && !txt.includes(':')) cachedOfficePublicIpv4 = txt;
    }
  } catch {}
  try {
    const res6 = await fetch('https://api6.ipify.org?format=text');
    if (res6.ok) {
      const ip6 = (await res6.text()).trim();
      const pref = getIpv6Prefix64(ip6);
      if (pref) cachedOfficePublicIpv6Prefix = pref;
    }
  } catch {}
  if (!cachedOfficePublicIpv6Prefix) {
    const ifaces = os.networkInterfaces();
    for (const list of Object.values(ifaces)) {
      for (const net of list || []) {
        if (net.family === 'IPv6' && !net.internal && !net.address.startsWith('fe80')) {
          cachedOfficePublicIpv6Prefix = getIpv6Prefix64(net.address);
          if (cachedOfficePublicIpv6Prefix) break;
        }
      }
      if (cachedOfficePublicIpv6Prefix) break;
    }
  }
}

refreshOfficePublicIps();
setInterval(() => {
  refreshOfficePublicIps().catch(() => {});
}, 5 * 60 * 1000);

export function getClientIp(req: any): string {
  const cfIp = req.headers?.['cf-connecting-ip'];
  if (cfIp) {
    return String(cfIp).trim();
  }
  const forwarded = req.headers?.['x-forwarded-for'];
  if (forwarded) {
    return String(forwarded).split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

export function isLanIp(ip: string): boolean {
  const cleanIp = ip.replace(/^::ffff:/, '').trim();
  if (Date.now() - lastIpRefreshAt > 5 * 60 * 1000 || !cachedOfficePublicIpv4) {
    refreshOfficePublicIps().catch(() => {});
  }
  if (cachedOfficePublicIpv4 && cleanIp === cachedOfficePublicIpv4) {
    return true;
  }
  if (cachedOfficePublicIpv6Prefix && cleanIp.startsWith(cachedOfficePublicIpv6Prefix)) {
    return true;
  }
  if (cleanIp === '127.0.0.1' || cleanIp === '::1' || cleanIp === 'localhost') {
    return true;
  }
  // Full RFC1918 private IPv4 ranges (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)
  if (cleanIp.startsWith('192.168.') || cleanIp.startsWith('10.')) {
    return true;
  }
  if (cleanIp.startsWith('172.')) {
    const second = Number(cleanIp.split('.')[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const extraPrefixes = (process.env.LAN_SUBNET_PREFIXES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return extraPrefixes.some((p) => cleanIp === p || cleanIp.startsWith(p));
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const authHeader = req.headers['authorization'];
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Chưa đăng nhập');
    }
    const token = authHeader.slice(7);
    let payload: any;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET || 'lan_hr_super_secret_key_change_in_prod');
    } catch {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { department: true, shift: true },
    });
    if (!user || !user.isActive || user.offboardedAt) {
      throw new UnauthorizedException('Tài khoản đã bị khóa hoặc ngừng hoạt động');
    }

    const clientIp = getClientIp(req);
    if (!isLanIp(clientIp) && !user.allowExternalAccess) {
      throw new ForbiddenException('Tài khoản của bạn chỉ được phép truy cập trong mạng LAN công ty');
    }

    req.user = user;
    req.clientIp = clientIp;
    return true;
  }
}

export function Roles(...roles: string[]) {
  return (target: any, key?: string, descriptor?: PropertyDescriptor) => {
    Reflect.defineMetadata('roles', roles, descriptor ? descriptor.value : target);
  };
}

@Injectable()
export class RolesGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const roles: string[] = Reflect.getMetadata('roles', context.getHandler());
    if (!roles || roles.length === 0) return true;
    const req = context.switchToHttp().getRequest();
    if (!req.user) return false;
    if (req.user.role === 'SUPER_ADMIN') return true;
    if (!roles.includes(req.user.role)) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này');
    }
    return true;
  }
}
