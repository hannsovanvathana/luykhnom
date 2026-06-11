import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateTransactionDto {
  @IsIn(['income', 'expense'])
  type: 'income' | 'expense';

  @IsNumber()
  @IsPositive()
  amount: number;

  @IsIn(['USD', 'KHR'])
  currency: 'USD' | 'KHR';

  @IsString()
  @IsNotEmpty()
  categoryId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @Matches(/^[a-f0-9]{24}\/[\w-]+\.(webp|jpe?g|png)$/, { message: 'invalid receiptKey' })
  receiptKey?: string;
}
