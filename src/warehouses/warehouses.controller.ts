import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { WarehouseDto } from './dto/warehouse-response.dto';
import { WarehousesService } from './warehouses.service';

@ApiTags('Warehouses')
@ApiBearerAuth()
@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  @ApiOperation({
    summary: 'List all warehouses with coordinates and aggregated order totals',
  })
  @ApiOkResponse({ type: [WarehouseDto] })
  findAll(): Promise<WarehouseDto[]> {
    return this.warehousesService.findAll();
  }
}
