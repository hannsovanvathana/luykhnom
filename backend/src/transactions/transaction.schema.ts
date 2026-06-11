import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TransactionDocument = HydratedDocument<Transaction>;

@Schema({ timestamps: true })
export class Transaction {
  @Prop({ required: true, index: true })
  userId: string;

  @Prop({ required: true, enum: ['income', 'expense'] })
  type: string;

  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ required: true, enum: ['USD', 'KHR'] })
  currency: string;

  @Prop({ required: true })
  categoryId: string;

  /** ISO date string, e.g. 2026-06-11 */
  @Prop({ required: true })
  date: string;

  @Prop()
  note?: string;

  /** Storage key of an attached receipt photo (R2 or local uploads). */
  @Prop()
  receiptKey?: string;
}

export const TransactionSchema = SchemaFactory.createForClass(Transaction);
TransactionSchema.index({ userId: 1, date: -1 });
