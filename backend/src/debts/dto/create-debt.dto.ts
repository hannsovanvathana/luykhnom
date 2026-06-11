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

export class CreateDebtDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  borrowerName: string;

  @IsNumber()
  @IsPositive()
  amount: number;

  @IsIn(['USD', 'KHR'])
  currency: 'USD' | 'KHR';

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'dueDate must be YYYY-MM-DD' })
  dueDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  telegramChatId?: string;
}
