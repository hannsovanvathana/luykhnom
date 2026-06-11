import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { KhqrService } from '../khqr/khqr.service';
import { TelegramService } from '../telegram/telegram.service';
import { Debt, DebtSchema } from './debt.schema';
import { DebtsController } from './debts.controller';
import { DebtsService } from './debts.service';
import { RemindersService } from './reminders.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: Debt.name, schema: DebtSchema }])],
  controllers: [DebtsController],
  providers: [DebtsService, RemindersService, KhqrService, TelegramService],
})
export class DebtsModule {}
