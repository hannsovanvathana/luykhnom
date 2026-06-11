import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get('health')
  health() {
    return {
      status: 'ok',
      service: 'luykhnom-api',
      db: process.env.MONGODB_URI ? 'configured' : 'not configured',
      time: new Date().toISOString(),
    };
  }
}
