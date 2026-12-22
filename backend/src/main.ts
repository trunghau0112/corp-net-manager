import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as dgram from 'dgram';
import * as os from 'os';
import * as path from 'path';
import { AppModule } from './app.module';

function getLanIpv4(): string {
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const net of ifaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function startUdpDiscoveryBeacon(httpPort: number | string) {
  const udp = dgram.createSocket('udp4');
  udp.on('message', (msg, rinfo) => {
    if (msg.toString().trim() === 'LAN_HR_DISCOVER') {
      const ip = getLanIpv4();
      const reply = JSON.stringify({
        service: 'LAN_HR_SERVER',
        apiUrl: `http://${ip}:${httpPort}`,
        webUrl: `http://${ip}:3000`,
      });
      udp.send(reply, rinfo.port, rinfo.address);
    }
  });
  udp.bind(45454, () => {
    console.log('LAN-HR UDP Discovery Beacon listening on port 45454');
  });
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableCors({ origin: true, credentials: true });
  app.useStaticAssets(path.join(process.cwd(), 'uploads'), { prefix: '/uploads/' });
  app.useStaticAssets(path.resolve(process.cwd(), '..', 'desktop-agent', 'src'), {
    prefix: '/agent-ui/',
  });
  app.useStaticAssets(path.resolve(process.cwd(), '..', 'desktop-agent', 'dist-exe'), {
    prefix: '/agent-dist/',
  });

  const port = process.env.PORT || 4000;
  await app.listen(port, '0.0.0.0');
  startUdpDiscoveryBeacon(port);
  console.log(`LAN-HR Enterprise Backend running on http://0.0.0.0:${port}`);
}
bootstrap();
