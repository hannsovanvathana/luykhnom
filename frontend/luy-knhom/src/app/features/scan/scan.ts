import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';

@Component({
  selector: 'app-scan',
  template: `
    <header class="app-bar">
      <button class="icon-btn ah__back" type="button" (click)="goBack()" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="app-bar__title">ស្កេនវិក្កយបត្រ</h1>
      <div class="app-bar__spacer"></div>
    </header>

    <div class="card card--pad" style="text-align: center; margin-top: 24px;">
      @if (loading()) {
        <div style="padding: 40px 0;">
          <div class="skeleton" style="width: 64px; height: 64px; border-radius: 50%; margin: 0 auto 16px;"></div>
          <h2 style="font-size: 18px; margin-bottom: 8px;">កំពុងវិភាគ...</h2>
          <p style="color: var(--text-muted); font-size: 14px;">AI កំពុងអានវិក្កយបត្ររបស់អ្នក</p>
        </div>
      } @else {
        <div style="padding: 20px 0;">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="64" height="64" style="margin: 0 auto 16px; color: var(--accent);"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M12 12v9"/><path d="m8 17 4-4 4 4"/></svg>
          <h2 style="font-size: 18px; margin-bottom: 12px;">ថតរូបវិក្កយបត្រ</h2>
          <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 24px;">ប្រព័ន្ធ AI នឹងទាញយកទិន្នន័យ (ហាង, លុយសរុប, ប្រភេទ) ដោយស្វ័យប្រវត្តិ។</p>
          
          <div class="scan-actions">
            <label class="btn btn--primary scan-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
              <span>ថតរូបវិក្កយបត្រ</span>
              <input type="file" accept="image/*" capture="environment" (change)="onFileSelected($event)">
            </label>
            <label class="btn btn--ghost scan-btn">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.6-3.6a2 2 0 0 0-2.8 0L6 20"/></svg>
              <span>ជ្រើសរូបពីឧបករណ៍</span>
              <input type="file" accept="image/*" (change)="onFileSelected($event)">
            </label>
          </div>
        </div>
      }
    </div>
    
    @if (error()) {
      <div style="margin-top: 16px; padding: 12px; background: var(--danger-soft); color: var(--danger); border-radius: var(--radius-md); text-align: center; font-size: 14px;">
        {{ error() }}
      </div>
    }
  `,
  styles: [`
    :host { display: block; padding: var(--space-4); }
    .scan-actions { display: flex; flex-direction: column; gap: var(--space-3); }
    .scan-btn { display: flex; align-items: center; justify-content: center; gap: 8px; cursor: pointer; }
    .scan-btn input { display: none; }
  `]
})
export class ScanComponent {
  private router = inject(Router);
  private api = inject(ApiService);

  loading = signal(false);
  error = signal('');

  goBack(): void {
    this.router.navigate(['/']);
  }

  async onFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // Reset so selecting the same file again re-fires (change) on retry.
    input.value = '';
    if (!file) return;

    this.loading.set(true);
    this.error.set('');

    try {
      // Compress image before uploading
      const base64 = await this.compressImage(file);
      // Remove data:image/jpeg;base64, prefix
      const cleanBase64 = base64.split(',')[1];

      this.api.scanReceipt(cleanBase64).subscribe({
        next: (dto) => {
          // Immediately create the transaction since the DTO is returned as CreateTransaction
          this.api.createTransaction(dto).subscribe({
            next: (tx) => {
              if ((window as any).Telegram?.WebApp?.HapticFeedback) {
                (window as any).Telegram.WebApp.HapticFeedback.notificationOccurred('success');
              }
              // Navigate to edit screen so they can review the AI's extraction
              this.router.navigate(['/edit', tx.id]);
            },
            error: () => {
              this.error.set('មានបញ្ហាក្នុងការរក្សាទុក។');
              this.loading.set(false);
            }
          });
        },
        error: (e) => {
          this.error.set(
            e?.status === 0
              ? 'ភ្ជាប់ម៉ាស៊ីនមេមិនបាន។ សូមពិនិត្យអ៊ីនធឺណិត។'
              : 'មិនអាចអានវិក្កយបត្របានទេ។ សូមថតឱ្យច្បាស់ ហើយព្យាយាមម្តងទៀត។');
          this.loading.set(false);
        }
      });
    } catch (e) {
      this.error.set('មានបញ្ហាក្នុងការដំណើរការរូបភាព។');
      this.loading.set(false);
    }
  }

  private compressImage(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target?.result as string;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          
          // Max dimension 800px to save tokens and upload time
          const maxDim = 800;
          if (width > height && width > maxDim) {
            height *= maxDim / width;
            width = maxDim;
          } else if (height > maxDim) {
            width *= maxDim / height;
            height = maxDim;
          }

          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, width, height);
          
          // Return as JPEG quality 0.7
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = (e) => reject(e);
      };
      reader.onerror = (e) => reject(e);
    });
  }
}
