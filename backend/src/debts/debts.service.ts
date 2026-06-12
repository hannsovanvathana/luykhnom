import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'crypto';
import { Model } from 'mongoose';
import * as QRCode from 'qrcode';
import { KhqrService } from '../khqr/khqr.service';
import { TelegramService } from '../telegram/telegram.service';
import { Debt, DebtDocument } from './debt.schema';
import { CreateDebtDto } from './dto/create-debt.dto';
import { UpdateDebtDto } from './dto/update-debt.dto';

export type DebtFilter = 'pending' | 'overdue' | 'paid' | undefined;
export type ReminderKind = 'manual' | 'before-due' | 'overdue';

@Injectable()
export class DebtsService {
  constructor(
    @InjectModel(Debt.name) private readonly model: Model<DebtDocument>,
    private readonly khqr: KhqrService,
    private readonly telegram: TelegramService,
  ) {}

  async findAll(userId: string, status: DebtFilter) {
    const query: Record<string, unknown> = { userId };
    const today = todayIso();
    if (status === 'paid') query.status = 'paid';
    if (status === 'pending') {
      query.status = 'pending';
      query.dueDate = { $gte: today };
    }
    if (status === 'overdue') {
      query.status = 'pending';
      query.dueDate = { $lt: today };
    }
    const debts = await this.model.find(query).sort({ status: 1, dueDate: 1 }).lean();
    const username = this.telegram.botUsername;
    return debts.map((d) => ({
      ...d,
      telegramDeepLink: username ? `https://t.me/${username}?start=${d.linkCode}` : null,
    }));
  }

  create(userId: string, dto: CreateDebtDto) {
    return this.model.create({
      ...dto,
      userId,
      linkCode: randomBytes(8).toString('hex'),
    });
  }

  async update(userId: string, id: string, dto: UpdateDebtDto) {
    const debt = await this.findOwned(userId, id);
    Object.assign(debt, dto);
    return debt.save();
  }

  async remove(userId: string, id: string) {
    const debt = await this.findOwned(userId, id);
    await debt.deleteOne();
    return { deleted: true };
  }

  async markPaid(userId: string, id: string) {
    const debt = await this.findOwned(userId, id);
    debt.status = 'paid';
    debt.paidAt = new Date();
    return debt.save();
  }

  async sendReminder(userId: string, id: string, kind: ReminderKind = 'manual') {
    const debt = await this.findOwned(userId, id);
    return this.remind(debt, kind);
  }

  /** Shared by the manual endpoint and the cron job. */
  async remind(debt: DebtDocument, kind: ReminderKind) {
    if (debt.status === 'paid') {
      throw new BadRequestException('Debt is already paid');
    }
    if (!debt.telegramChatId) {
      throw new BadRequestException(
        'Borrower has no Telegram chat linked — share the deep link or set telegramChatId',
      );
    }
    const caption = this.buildReminderText(debt);
    if (this.khqr.configured) {
      const generated = this.khqr.generate(
        debt.amount,
        debt.currency as 'USD' | 'KHR',
        `DEBT-${debt._id.toString().slice(-8)}`,
      );
      debt.lastQrMd5 = generated.md5;
      debt.lastQrExpiresAt = generated.expiresAt;
      const png = await QRCode.toBuffer(generated.qr, { width: 512, margin: 2 });
      await this.telegram.sendPhoto(debt.telegramChatId, png, caption);
    } else {
      await this.telegram.sendMessage(debt.telegramChatId, caption);
    }
    debt.reminders.push({ sentAt: new Date(), kind });
    await debt.save();
    return { sent: true, kind, khqrIncluded: this.khqr.configured };
  }

  /** In-app KHQR display: generate a fresh dynamic QR for the remaining debt. */
  async generateKhqr(userId: string, id: string) {
    const debt = await this.findOwned(userId, id);
    if (debt.status === 'paid') {
      throw new BadRequestException('Debt is already paid');
    }
    const generated = this.khqr.generate(
      debt.amount,
      debt.currency as 'USD' | 'KHR',
      `DEBT-${debt._id.toString().slice(-8)}`,
    );
    debt.lastQrMd5 = generated.md5;
    debt.lastQrExpiresAt = generated.expiresAt;
    await debt.save();
    const qrDataUrl = await QRCode.toDataURL(generated.qr, { width: 480, margin: 2 });
    return {
      qrDataUrl,
      md5: generated.md5,
      expiresAt: generated.expiresAt,
      amount: debt.amount,
      currency: debt.currency,
      merchantName: process.env.BAKONG_MERCHANT_NAME ?? 'LuyKhnom',
    };
  }

  async checkPayment(userId: string, id: string) {
    const debt = await this.findOwned(userId, id);
    if (debt.status === 'paid') {
      return { status: 'paid' as const };
    }
    if (!debt.lastQrMd5) {
      throw new BadRequestException('No KHQR has been sent for this debt yet');
    }
    const result = await this.khqr.checkByMd5(debt.lastQrMd5);
    if (result.state === 'paid') {
      debt.status = 'paid';
      debt.paidAt = new Date();
      debt.paidHash = result.hash;
      await debt.save();
      if (this.telegram.configured && debt.telegramChatId) {
        try {
          await this.telegram.sendMessage(
            debt.telegramChatId,
            `បានទទួលការសងប្រាក់ ${formatAmount(debt)} ។ អរគុណ! · Payment received, thank you!`,
          );
        } catch {
          /* confirmation message is best-effort */
        }
      }
    }
    return { status: debt.status, bakong: result.state };
  }

  private buildReminderText(debt: DebtDocument): string {
    const lines = [
      `សួស្តី ${debt.borrowerName}!`,
      `រំលឹកការសងប្រាក់ · Repayment reminder`,
      ``,
      `ចំនួន · Amount: ${formatAmount(debt)}`,
      `ដល់កំណត់ · Due: ${debt.dueDate}`,
    ];
    if (debt.note) {
      lines.push(`ចំណាំ · Note: ${debt.note}`);
    }
    lines.push(
      ``,
      this.khqr.configured
        ? `ស្កេន KHQR នេះដើម្បីសងប្រាក់ · Scan this KHQR with any bank app to pay`
        : `សូមទាក់ទងម្ចាស់បំណុលដើម្បីសងប្រាក់ · Please contact the lender to repay`,
    );
    return lines.join('\n');
  }

  private async findOwned(userId: string, id: string): Promise<DebtDocument> {
    let debt: DebtDocument | null = null;
    try {
      debt = await this.model.findOne({ _id: id, userId });
    } catch {
      // invalid ObjectId falls through to not-found
    }
    if (!debt) {
      throw new NotFoundException('Debt not found');
    }
    return debt;
  }
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatAmount(debt: { amount: number; currency: string }): string {
  return debt.currency === 'KHR'
    ? `៛${Math.round(debt.amount).toLocaleString('en-US')}`
    : `$${debt.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}
