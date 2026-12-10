import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class RealtimeHealthController {
  @Get()
  getHealth(): { status: string; service: string; timestamp: string } {
    return {
      status: 'ok',
      service: 'realtime-gateway',
      timestamp: new Date().toISOString(),
    };
  }
}
