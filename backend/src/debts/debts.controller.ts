import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { DebtFilter, DebtsService } from './debts.service';
import { CreateDebtDto } from './dto/create-debt.dto';
import { UpdateDebtDto } from './dto/update-debt.dto';

interface AuthedRequest {
  user: { sub: string; email: string };
}

@Controller('debts')
@UseGuards(JwtAuthGuard)
export class DebtsController {
  constructor(private readonly debts: DebtsService) {}

  @Get()
  list(@Req() req: AuthedRequest, @Query('status') status?: string) {
    const filter = ['pending', 'overdue', 'paid'].includes(status ?? '')
      ? (status as DebtFilter)
      : undefined;
    return this.debts.findAll(req.user.sub, filter);
  }

  @Post()
  create(@Req() req: AuthedRequest, @Body() dto: CreateDebtDto) {
    return this.debts.create(req.user.sub, dto);
  }

  @Patch(':id')
  update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateDebtDto) {
    return this.debts.update(req.user.sub, id, dto);
  }

  @Delete(':id')
  remove(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.debts.remove(req.user.sub, id);
  }

  @Get(':id/khqr')
  khqr(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.debts.generateKhqr(req.user.sub, id);
  }

  @Post(':id/mark-paid')
  markPaid(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.debts.markPaid(req.user.sub, id);
  }

  @Post(':id/remind')
  remind(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.debts.sendReminder(req.user.sub, id, 'manual');
  }

  @Post(':id/check-payment')
  checkPayment(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.debts.checkPayment(req.user.sub, id);
  }
}
