import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AnalyticsService } from './analytics.service';
import { AnalyticsSummaryDto } from './dto/analytics-response.dto';

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('summary')
  @ApiOperation({
    summary:
      'Get aggregated inventory analytics for charts (totals, monthly timeline, product types, condition, warranty)',
  })
  @ApiOkResponse({ type: AnalyticsSummaryDto })
  getSummary(): Promise<AnalyticsSummaryDto> {
    return this.analyticsService.getSummary();
  }
}
