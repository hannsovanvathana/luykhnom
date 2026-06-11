import { Pipe, PipeTransform } from '@angular/core';
import { Currency } from '../core/models/transaction.model';

@Pipe({ name: 'money' })
export class MoneyPipe implements PipeTransform {
  transform(amount: number, currency: Currency = 'USD'): string {
    if (currency === 'KHR') {
      return '៛' + Math.round(amount).toLocaleString('en-US');
    }
    return (
      '$' +
      amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    );
  }
}
