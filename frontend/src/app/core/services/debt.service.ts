import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../api';
import { Debt, DebtInput } from '../models/debt.model';

export interface DebtKhqr {
  qrDataUrl: string;
  md5: string;
  expiresAt: number;
  amount: number;
  currency: 'USD' | 'KHR';
  merchantName: string;
}

@Injectable({ providedIn: 'root' })
export class DebtService {
  private readonly http = inject(HttpClient);

  readonly debts = signal<Debt[]>([]);
  readonly loading = signal(false);

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.debts.set(await firstValueFrom(this.http.get<Debt[]>(`${API_BASE}/debts`)));
    } finally {
      this.loading.set(false);
    }
  }

  byId(id: string): Debt | undefined {
    return this.debts().find((d) => d._id === id);
  }

  async create(input: DebtInput): Promise<void> {
    await firstValueFrom(this.http.post<Debt>(`${API_BASE}/debts`, input));
    await this.load();
  }

  async update(id: string, input: Partial<DebtInput>): Promise<void> {
    await firstValueFrom(this.http.patch<Debt>(`${API_BASE}/debts/${id}`, input));
    await this.load();
  }

  async delete(id: string): Promise<void> {
    await firstValueFrom(this.http.delete(`${API_BASE}/debts/${id}`));
    this.debts.update((list) => list.filter((d) => d._id !== id));
  }

  async markPaid(id: string): Promise<void> {
    await firstValueFrom(this.http.post<Debt>(`${API_BASE}/debts/${id}/mark-paid`, {}));
    await this.load();
  }

  async remind(id: string): Promise<{ sent: boolean; khqrIncluded: boolean }> {
    const res = await firstValueFrom(
      this.http.post<{ sent: boolean; khqrIncluded: boolean }>(
        `${API_BASE}/debts/${id}/remind`,
        {},
      ),
    );
    await this.load();
    return res;
  }

  getKhqr(id: string): Promise<DebtKhqr> {
    return firstValueFrom(this.http.get<DebtKhqr>(`${API_BASE}/debts/${id}/khqr`));
  }

  async checkPayment(id: string): Promise<{ status: string; bakong?: string }> {
    const res = await firstValueFrom(
      this.http.post<{ status: string; bakong?: string }>(
        `${API_BASE}/debts/${id}/check-payment`,
        {},
      ),
    );
    await this.load();
    return res;
  }
}
