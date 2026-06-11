import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TelegramService } from '../telegram/telegram.service';
import { Debt, DebtDocument } from './debt.schema';
import { DebtsService, todayIso } from './debts.service';

@Injectable()
export class RemindersService {
  private readonly logger = new Logger(RemindersService.name);

  constructor(
    @InjectModel(Debt.name) private readonly model: Model<DebtDocument>,
    private readonly debts: DebtsService,
    private readonly telegram: TelegramService,
  ) {}

  /** Daily 09:00 Phnom Penh time: remind debts due soon and overdue ones. */
  @Cron('0 9 * * *', { timeZone: 'Asia/Phnom_Penh' })
  async sendScheduledReminders(): Promise<void> {
    if (!this.telegram.configured) return;
    const daysBefore = Number.parseInt(process.env.REMINDER_DAYS_BEFORE ?? '3', 10);
    const today = todayIso();
    const horizon = addDays(today, daysBefore);

    const dueSoonOrOverdue = await this.model.find({
      status: 'pending',
      telegramChatId: { $nin: [null, ''] },
      dueDate: { $lte: horizon },
    });

    for (const debt of dueSoonOrOverdue) {
      const kind = debt.dueDate < today ? 'overdue' : 'before-due';
      try {
        await this.debts.remind(debt, kind);
        this.logger.log(`Sent ${kind} reminder for debt ${debt._id} (${debt.borrowerName})`);
      } catch (err) {
        this.logger.warn(`Reminder for debt ${debt._id} failed: ${String(err)}`);
      }
    }
  }

  /**
   * Links borrowers who tapped the t.me/<bot>?start=<linkCode> deep link.
   * Runs every minute; cheap no-op when the bot is not configured.
   */
  @Cron(CronExpression.EVERY_MINUTE)
  async linkTelegramAccounts(): Promise<void> {
    if (!this.telegram.configured) return;
    const updates = await this.telegram.getUpdates();
    for (const update of updates) {
      const text = update.message?.text ?? '';
      const chatId = update.message?.chat?.id;
      if (!chatId || !text.startsWith('/start ')) continue;
      const code = text.slice('/start '.length).trim();
      const debt = await this.model.findOne({ linkCode: code });
      if (!debt) continue;
      debt.telegramChatId = String(chatId);
      await debt.save();
      try {
        await this.telegram.sendMessage(
          String(chatId),
          `ជោគជ័យ! អ្នកនឹងទទួលបានការរំលឹកការសងប្រាក់នៅទីនេះ។ · Linked! You will receive repayment reminders here.`,
        );
      } catch (err) {
        this.logger.warn(`Link confirmation failed: ${String(err)}`);
      }
    }
  }
}

function addDays(iso: string, days: number): string {
  const d = new Date(iso);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
