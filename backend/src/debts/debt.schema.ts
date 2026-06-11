import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type DebtDocument = HydratedDocument<Debt>;

@Schema({ _id: false })
export class ReminderLog {
  @Prop({ required: true })
  sentAt: Date;

  @Prop({ required: true, enum: ['manual', 'before-due', 'overdue'] })
  kind: string;
}

const ReminderLogSchema = SchemaFactory.createForClass(ReminderLog);

@Schema({ timestamps: true })
export class Debt {
  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, trim: true })
  borrowerName: string;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ required: true, enum: ['USD', 'KHR'] })
  currency: string;

  /** ISO date string, e.g. 2026-07-01 */
  @Prop({ required: true })
  dueDate: string;

  @Prop()
  note?: string;

  @Prop({ default: 'pending', enum: ['pending', 'paid'] })
  status: string;

  /** Telegram chat id of the borrower, set manually or via /start deep link. */
  @Prop()
  telegramChatId?: string;

  /** Secret code for the t.me/<bot>?start=<code> linking flow. */
  @Prop({ required: true, unique: true })
  linkCode: string;

  /** md5 of the most recent dynamic KHQR, used for payment status checks. */
  @Prop()
  lastQrMd5?: string;

  @Prop()
  lastQrExpiresAt?: number;

  @Prop()
  paidAt?: Date;

  /** Bakong transaction hash once paid via KHQR. */
  @Prop()
  paidHash?: string;

  @Prop({ type: [ReminderLogSchema], default: [] })
  reminders: ReminderLog[];
}

export const DebtSchema = SchemaFactory.createForClass(Debt);
DebtSchema.index({ userId: 1, dueDate: 1 });
DebtSchema.index({ userId: 1, status: 1 });
