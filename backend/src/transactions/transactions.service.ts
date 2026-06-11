import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { Transaction, TransactionDocument } from './transaction.schema';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectModel(Transaction.name) private readonly model: Model<TransactionDocument>,
  ) {}

  findAll(userId: string) {
    return this.model.find({ userId }).sort({ date: -1, createdAt: -1 }).lean();
  }

  create(userId: string, dto: CreateTransactionDto) {
    return this.model.create({ ...dto, userId });
  }

  async remove(userId: string, id: string) {
    let deletedCount = 0;
    try {
      ({ deletedCount } = await this.model.deleteOne({ _id: id, userId }));
    } catch {
      // invalid ObjectId falls through to not-found
    }
    if (deletedCount === 0) {
      throw new NotFoundException('Transaction not found');
    }
    return { deleted: true };
  }
}
