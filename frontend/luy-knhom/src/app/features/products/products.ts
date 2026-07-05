import { Component, inject, signal, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../core/api.service';
import { ProductDto, CategoryDto, Currency } from '../../core/models';
import { formatMinor } from '../../core/money';

/**
 * Saved products: teach once (photo + price + category), then log the expense
 * with one tap here — or by just sending the product's photo to the bot.
 */
@Component({
  selector: 'app-products',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="app-bar">
      <button class="icon-btn" type="button" (click)="back()" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="app-bar__title">ទំនិញរបស់ខ្ញុំ</h1>
      <button class="icon-btn" type="button" (click)="startAdd()" aria-label="បន្ថែមទំនិញ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      </button>
    </header>

    <div>
      @if (editing()) {
        <div class="card card--pad">
          <h2 style="font-size: 17px; font-weight: 600; margin-bottom: 16px;">{{ editId() ? 'កែទំនិញ' : 'បន្ថែមទំនិញ' }}</h2>

          <label class="fld__lbl" style="margin-bottom:8px;">រូបភាព (រហូតដល់ ៣)</label>
          <div class="photos">
            @for (img of images(); track $index) {
              <div class="photo-slot photo-slot--has">
                <img [src]="img.preview" alt="" (click)="openViewer(img.preview)">
                @if (img.enhancing) {
                  <div class="photo-slot__busy"><span class="mini-spin"></span></div>
                }
                <button class="photo-slot__x" type="button" (click)="removeImage($index)" aria-label="delete" [disabled]="img.enhancing">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" width="14" height="14"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
                <button class="photo-slot__enh" type="button" (click)="enhanceImage($index)" [disabled]="img.enhancing" title="បង្កើនគុណភាព (ផ្ទៃស)">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 3l1.9 4.8L18.7 9l-4.8 1.9L12 15.7l-1.9-4.8L5.3 9l4.8-1.2L12 3z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8L19 14z"/></svg>
                  <span>ស</span>
                </button>
              </div>
            }
            @if (images().length < 3) {
              <label class="photo-slot photo-slot--add">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="26" height="26"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                <span>បន្ថែម</span>
                <input type="file" accept="image/*" (change)="onPhoto($event)">
              </label>
            }
          </div>
          @if (imgErr()) { <p class="img-err">{{ imgErr() }}</p> }

          <label class="fld">
            <span class="fld__lbl">ឈ្មោះទំនិញ</span>
            <input class="fld__in" type="text" [(ngModel)]="fName" placeholder="ឧ. កាហ្វេទឹកដោះគោ">
          </label>

          <div style="display:flex; gap:12px;">
            <label class="fld" style="flex:1;">
              <span class="fld__lbl">តម្លៃ</span>
              <input class="fld__in" type="number" inputmode="decimal" [(ngModel)]="fPrice" placeholder="0">
            </label>
            <label class="fld" style="width:110px;">
              <span class="fld__lbl">រូបិយប័ណ្ណ</span>
              <select class="fld__in" [(ngModel)]="fCurrency">
                <option value="KHR">៛ KHR</option>
                <option value="USD">$ USD</option>
              </select>
            </label>
          </div>

          <label class="fld">
            <span class="fld__lbl">ប្រភេទ</span>
            <select class="fld__in" [(ngModel)]="fCategoryId">
              <option [ngValue]="null">— គ្មាន —</option>
              @for (c of categories(); track c.id) {
                <option [ngValue]="c.id">{{ c.nameKh }}</option>
              }
            </select>
          </label>

          <div style="display:flex; gap:12px; margin-top: 16px;">
            <button class="btn btn--ghost" style="flex:1;" type="button" (click)="cancelEdit()">បោះបង់</button>
            <button class="btn btn--primary" style="flex:1;" type="button" (click)="save()" [disabled]="saving()">
              {{ saving() ? 'កំពុងរក្សាទុក...' : 'រក្សាទុក' }}
            </button>
          </div>
          @if (editId()) {
            <button class="del-link" type="button" (click)="remove()">លុបទំនិញនេះ</button>
          }
        </div>
      } @else {
        @if (loading()) {
          <div class="card card--pad"><div class="skeleton" style="height: 72px;"></div></div>
        } @else if (products().length === 0) {
          <div class="card card--pad" style="text-align:center; padding: 40px 20px;">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="56" height="56" style="margin: 0 auto 12px; color: var(--accent);"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>
            <h2 style="font-size: 17px; margin-bottom: 8px;">មិនទាន់មានទំនិញទេ</h2>
            <p style="color: var(--text-muted); font-size: 14px; margin-bottom: 20px; line-height: 1.7;">
              បង្រៀនម្ដង៖ រូបថត + តម្លៃ + ប្រភេទ។<br>
              ក្រោយមក គ្រាន់តែផ្ញើរូបទំនិញទៅ Bot<br>វានឹងកត់ត្រាចំណាយឲ្យស្វ័យប្រវត្តិ។
            </p>
            <button class="btn btn--primary" type="button" (click)="startAdd()">បន្ថែមទំនិញដំបូង</button>
          </div>
        } @else {
          <p style="color: var(--text-muted); font-size: 13px; margin: 0 0 12px; line-height: 1.7;">
            ចុច <b>កត់ត្រា</b> ដើម្បីចំណាយភ្លាម ឬផ្ញើរូបទំនិញទៅ Bot ឲ្យវាស្គាល់ដោយខ្លួនឯង។
          </p>
          <div class="plist">
            @for (p of products(); track p.id) {
              <div class="prow">
                <!-- Tap the photo to view it full-screen; tap the text to edit. -->
                <div class="prow__thumb" (click)="thumbs()[p.id] ? openViewer(thumbs()[p.id]) : startEdit(p)">
                  @if (thumbs()[p.id]) {
                    <img [src]="thumbs()[p.id]" alt="">
                  } @else {
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="22" height="22" style="color: var(--text-muted);"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/></svg>
                  }
                </div>
                <div class="prow__body" (click)="startEdit(p)">
                  <div class="prow__name">{{ p.name }}</div>
                  <div class="prow__meta">
                    <span class="money">{{ fmt(p.priceMinor, p.currency) }}</span>
                    @if (p.categoryNameKh) { <span class="prow__cat">{{ p.categoryNameKh }}</span> }
                  </div>
                </div>
                <button class="btn btn--primary prow__log" type="button" (click)="log(p)" [disabled]="loggingId() === p.id">
                  {{ loggingId() === p.id ? '...' : 'កត់ត្រា' }}
                </button>
              </div>
            }
          </div>
        }
      }

      @if (toast()) { <div class="toast">{{ toast() }}</div> }
      @if (error()) {
        <div style="margin-top: 12px; padding: 12px; background: var(--danger-soft); color: var(--danger); border-radius: var(--radius-md); text-align:center; font-size: 14px;">{{ error() }}</div>
      }

      <!-- Full-screen image viewer: tap anywhere to close. -->
      @if (viewer(); as v) {
        <div class="viewer" (click)="viewer.set(null)">
          <img [src]="v" alt="">
          <button class="viewer__x" type="button" aria-label="close">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" width="20" height="20"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); max-width:600px; margin:0 auto; width:100%; }
    .fld { display:block; margin-bottom: 12px; }
    .fld__lbl { display:block; font-size: 13px; color: var(--text-muted); margin-bottom: 6px; }
    .fld__in { width:100%; padding: 12px; border: 1px solid var(--hairline); border-radius: var(--radius-sm); background: var(--surface); font-family: var(--font-app); font-size: 15px; }
    /* Multi-image gallery: up to 3 square (1:1) slots + an add tile. */
    .photos { display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px; }
    .photo-slot { position:relative; width:96px; height:96px; border-radius:var(--radius-md); overflow:hidden; flex-shrink:0; }
    .photo-slot--has { border:0.5px solid var(--hairline); background:var(--bg); }
    .photo-slot--has img { width:100%; height:100%; object-fit:cover; display:block; }
    .photo-slot--add { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:4px; border:1px dashed var(--hairline); color:var(--text-muted); cursor:pointer; font-size:11px; background:var(--bg); }
    .photo-slot--add input { display:none; }
    .photo-slot__x { position:absolute; top:5px; right:5px; width:22px; height:22px; border:none; border-radius:50%; background:rgba(0,0,0,0.55); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer; padding:0; }
    .photo-slot__x:disabled { opacity:0.4; }
    .photo-slot__enh { position:absolute; left:5px; bottom:5px; display:inline-flex; align-items:center; gap:3px; border:none; border-radius:99px; background:rgba(0,0,0,0.62); color:#fff; font-size:11px; font-weight:600; padding:3px 8px; cursor:pointer; font-family:var(--font-app); }
    .photo-slot__enh:disabled { opacity:0.55; }
    .photo-slot__busy { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:rgba(255,255,255,0.62); }
    .mini-spin { width:24px; height:24px; border-radius:50%; border:3px solid var(--hairline); border-top-color:var(--accent); animation:pspin .7s linear infinite; }
    @keyframes pspin { to { transform:rotate(360deg); } }
    .img-err { color:var(--danger); font-size:12.5px; margin:-8px 0 12px; }
    .photo-slot--has img { cursor:zoom-in; }

    /* Full-screen image viewer (100% not vh — Telegram webview). */
    .viewer { position:fixed; inset:0; z-index:200; background:rgba(0,0,0,0.88); display:flex; align-items:center; justify-content:center; padding:28px; }
    .viewer img { max-width:100%; max-height:100%; object-fit:contain; border-radius:12px; }
    .viewer__x { position:absolute; top:calc(var(--safe-top, 0px) + 14px); right:14px; width:38px; height:38px; border:none; border-radius:50%; background:rgba(255,255,255,0.16); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer; }
    .del-link { display:block; width:100%; margin-top: 14px; background:none; border:none; color: var(--danger); font-size: 14px; font-family: var(--font-app); cursor:pointer; }
    .plist { display:flex; flex-direction:column; gap: 8px; }
    .prow { display:flex; align-items:center; gap: 12px; background: var(--surface); border: 0.5px solid var(--hairline); border-radius: var(--radius-md); padding: 10px 12px; }
    .prow__thumb { width: 52px; height: 52px; border-radius: var(--radius-sm); background: var(--bg); display:flex; align-items:center; justify-content:center; overflow:hidden; flex-shrink:0; cursor:pointer; }
    .prow__thumb img { width:100%; height:100%; object-fit: cover; }
    .prow__body { flex:1; min-width:0; cursor:pointer; }
    .prow__name { font-weight: 500; font-size: 15px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .prow__meta { display:flex; align-items:center; gap: 8px; font-size: 13px; color: var(--text-muted); }
    .prow__cat { padding: 1px 8px; border-radius: 999px; border: 0.5px solid var(--hairline); font-size: 12px; }
    .prow__log { width: auto; padding: 9px 16px; font-size: 14px; flex-shrink:0; }
    .toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%); background: var(--text); color: var(--surface); padding: 10px 18px; border-radius: 999px; font-size: 14px; z-index: 50; }
  `]
})
export class ProductsComponent implements OnInit {
  private router = inject(Router);
  private api = inject(ApiService);

  loading = signal(true);
  saving = signal(false);
  loggingId = signal<number | null>(null);
  error = signal('');
  toast = signal('');
  products = signal<ProductDto[]>([]);
  categories = signal<CategoryDto[]>([]);
  thumbs = signal<Record<number, string>>({});

  editing = signal(false);
  editId = signal<number | null>(null);
  fName = '';
  fPrice: number | null = null;
  fCurrency: Currency = 'KHR';
  fCategoryId: number | null = null;
  /** Up to 3 photos. base64 = raw (no data-URL prefix), what we send on save. */
  images = signal<{ preview: string; base64: string; enhancing: boolean }[]>([]);
  imgErr = signal('');
  /** Full-screen image viewer source (null = closed). */
  viewer = signal<string | null>(null);

  openViewer(src: string | null | undefined) {
    if (src) this.viewer.set(src);
  }

  ngOnInit() {
    this.api.listCategories('Expense').subscribe({ next: cs => this.categories.set(cs), error: () => {} });
    this.reload();
  }

  back() { this.router.navigate(['/']); }
  fmt(minor: number, currency: string) { return formatMinor(minor, currency as Currency); }

  private reload() {
    this.loading.set(true);
    this.api.listProducts().subscribe({
      next: ps => {
        this.products.set(ps);
        this.loading.set(false);
        for (const p of ps.filter(x => x.hasImage)) {
          this.api.getProductImage(p.id).subscribe({
            next: blob => this.thumbs.update(t => ({ ...t, [p.id]: URL.createObjectURL(blob) })),
            error: () => {}
          });
        }
      },
      error: () => { this.error.set('មិនអាចទាញយកទំនិញបានទេ។'); this.loading.set(false); }
    });
  }

  startAdd() {
    this.editId.set(null);
    this.fName = ''; this.fPrice = null; this.fCurrency = 'KHR'; this.fCategoryId = null;
    this.images.set([]); this.imgErr.set('');
    this.error.set('');
    this.editing.set(true);
  }

  startEdit(p: ProductDto) {
    this.editId.set(p.id);
    this.fName = p.name;
    this.fPrice = p.currency === 'USD' ? p.priceMinor / 100 : p.priceMinor;
    this.fCurrency = p.currency as Currency;
    this.fCategoryId = p.categoryId ?? null;
    this.images.set([]); this.imgErr.set('');
    this.error.set('');
    this.editing.set(true);
    // Load each existing photo → base64 so save() (replace-all) can re-send them.
    for (let i = 0; i < (p.imageCount || 0); i++) {
      this.api.getProductImageAt(p.id, i).subscribe({
        next: async (blob) => {
          const dataUrl = await this.blobToDataUrl(blob);
          this.images.update(list => [...list, { preview: dataUrl, base64: dataUrl.split(',')[1], enhancing: false }]);
        },
        error: () => {},
      });
    }
  }

  cancelEdit() { this.editing.set(false); }

  async onPhoto(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.images().length >= 3) return;
    this.imgErr.set('');
    try {
      const dataUrl = await this.compressImage(file);
      this.images.update(list => [...list, { preview: dataUrl, base64: dataUrl.split(',')[1], enhancing: false }]);
    } catch {
      this.imgErr.set('មានបញ្ហាក្នុងការដំណើរការរូបភាព។');
    }
  }

  removeImage(index: number) {
    this.images.update(list => list.filter((_, i) => i !== index));
  }

  /** Send the photo to the AI enhancer; swap the slot with the white-bg result. */
  enhanceImage(index: number) {
    const img = this.images()[index];
    if (!img || img.enhancing) return;
    this.imgErr.set('');
    this.images.update(list => list.map((x, i) => i === index ? { ...x, enhancing: true } : x));
    this.api.enhanceProductImage(img.base64).subscribe({
      next: (res) => {
        const preview = `data:image/png;base64,${res.base64Image}`;
        this.images.update(list => list.map((x, i) => i === index ? { preview, base64: res.base64Image, enhancing: false } : x));
        this.flash('បង្កើនគុណភាពរួចរាល់ ✓');
      },
      error: (e) => {
        this.images.update(list => list.map((x, i) => i === index ? { ...x, enhancing: false } : x));
        this.imgErr.set(e?.status === 503 ? 'មុខងារ AI មិនទាន់បើក។' : 'បង្កើនគុណភាពមិនបាន សូមព្យាយាមម្ដងទៀត។');
      },
    });
  }

  save() {
    const name = this.fName.trim();
    const price = this.fPrice ?? 0;
    if (!name || price <= 0) { this.error.set('សូមបំពេញឈ្មោះ និងតម្លៃ។'); return; }
    if (this.images().some(i => i.enhancing)) { this.error.set('សូមរង់ចាំការបង្កើនគុណភាពរូបភាព។'); return; }
    const priceMinor = this.fCurrency === 'USD' ? Math.round(price * 100) : Math.round(price);

    const dto = {
      name, priceMinor, currency: this.fCurrency,
      categoryId: this.fCategoryId, base64Image: null,
      base64Images: this.images().map(i => i.base64),
    };
    this.saving.set(true);
    this.error.set('');
    const req = this.editId() ? this.api.updateProduct(this.editId()!, dto) : this.api.createProduct(dto);
    req.subscribe({
      next: () => { this.saving.set(false); this.editing.set(false); this.reload(); this.flash('រក្សាទុករួចរាល់ ✓'); },
      error: () => { this.saving.set(false); this.error.set('មានបញ្ហាក្នុងការរក្សាទុក។'); }
    });
  }

  private blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  remove() {
    const id = this.editId();
    if (!id) return;
    if (!confirm('លុបទំនិញនេះមែនទេ?')) return;
    this.api.deleteProduct(id).subscribe({
      next: () => { this.editing.set(false); this.reload(); this.flash('បានលុប'); },
      error: () => this.error.set('មិនអាចលុបបានទេ។')
    });
  }

  log(p: ProductDto) {
    this.loggingId.set(p.id);
    this.api.logProduct(p.id).subscribe({
      next: () => {
        this.loggingId.set(null);
        this.flash(`បានកត់ត្រា ${p.name} ${this.fmt(p.priceMinor, p.currency)} ✓`);
        const tg = (window as any).Telegram?.WebApp?.HapticFeedback;
        if (tg) tg.notificationOccurred('success');
      },
      error: () => { this.loggingId.set(null); this.error.set('មិនអាចកត់ត្រាបានទេ។'); }
    });
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(''), 2200);
  }

  /** Client-side pre-compress (800px JPEG) — the server re-compresses to its own policy. */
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
          canvas.getContext('2d')?.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.7));
        };
        img.onerror = (e) => reject(e);
      };
      reader.onerror = (e) => reject(e);
    });
  }
}
