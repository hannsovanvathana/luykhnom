import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, catchError, interval, of, switchMap, take } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { TelegramService } from '../../core/telegram.service';
import { AuthService } from '../../core/auth.service';
import { DebtDetail, DebtDirection, KhqrResult, Money, ReminderResult } from '../../core/models';
import { formatMoney, toMinor } from '../../core/money';

@Component({
  selector: 'app-debt-detail',
  imports: [FormsModule, DatePipe],
  template: `
    <header class="dh">
      <button class="dh__icon" (click)="back()" aria-label="back">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="dh__title">ព័ត៌មានបំណុល</h1>
      <div class="dh__right">
        <button class="dh__icon" (click)="openEdit()" [disabled]="busy()" aria-label="edit">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="18" height="18"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </button>
        <button class="dh__icon dh__icon--del" (click)="remove()" [disabled]="busy()" aria-label="delete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" width="19" height="19"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
        </button>
      </div>
    </header>

    @if (detail(); as det) {
      <section class="card">
        <div class="card__name">{{ det.debt.personName }}</div>
        <div class="card__dir">{{ det.debt.direction === 'Receivable' ? 'គេជំពាក់ខ្ញុំ' : 'ខ្ញុំជំពាក់គេ' }}</div>
        <div class="card__rem">{{ formatMoney(det.debt.remaining) }}</div>
        <div class="card__meta">
          នៅសល់ពី {{ formatMoney(det.debt.principal) }} · សងរួច {{ formatMoney(det.debt.paid) }}
        </div>
        @if (det.debt.note) { <div class="card__note">{{ det.debt.note }}</div> }
        
        <div class="trust-section">
          <div class="trust-badge" [class.trust-badge--good]="det.debt.trustScore >= 800" [class.trust-badge--warn]="det.debt.trustScore < 800 && det.debt.trustScore >= 500" [class.trust-badge--bad]="det.debt.trustScore < 500">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
            ពិន្ទុទុកចិត្ត: {{ det.debt.trustScore }}
          </div>
          <button class="share-trust-btn" (click)="shareTrustCard(det.debt)">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="14" height="14"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>
            ចែករំលែក
          </button>
        </div>
      </section>

      @if (showEdit()) {
        <section class="editp card card--pad">
          <div class="seg editp__seg">
            <button class="seg__b" [class.seg__b--income]="editDir() === 'Receivable'" (click)="editDir.set('Receivable')">គេជំពាក់ខ្ញុំ</button>
            <button class="seg__b" [class.seg__b--expense]="editDir() === 'Payable'" (click)="editDir.set('Payable')">ខ្ញុំជំពាក់គេ</button>
          </div>
          <label class="editp__l">ចំនួនទឹកប្រាក់ ({{ det.debt.principal.currency }})</label>
          <input class="field money" type="number" inputmode="decimal" [(ngModel)]="editAmount" />
          <label class="editp__l">ថ្ងៃផុតកំណត់ (មិនបង្ខំ)</label>
          <input class="field" type="date" [(ngModel)]="editDue" />
          <label class="editp__l">កំណត់ចំណាំ</label>
          <input class="field" [(ngModel)]="editNote" placeholder="ចំណាំ" />
          <div class="editp__btns">
            <button class="act" (click)="showEdit.set(false)">បោះបង់</button>
            <button class="act act--accent" (click)="saveEdit(det)" [disabled]="editAmount <= 0 || busy()">រក្សាទុក</button>
          </div>
        </section>
      }

      <div class="actions">
        @if (det.debt.remaining.amountMinor > 0) {
          <button class="act" (click)="showPay.set(!showPay()); showInst.set(false)">កត់ត្រាការសង</button>
          <button class="act" (click)="showInst.set(!showInst()); showPay.set(false)">បង់រំលស់</button>
          @if (det.debt.direction === 'Receivable') {
            <button class="act" (click)="remind(det)" [disabled]="remindBusy()">
              @if (remindBusy()) { <span>កំពុង…</span> }
              @else if (det.debt.debtorLinked) {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 01-3.46 0"/></svg>
                <span>ផ្ញើការរំលឹក</span>
              } @else {
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
                <span>អញ្ជើញឱ្យភ្ជាប់</span>
              }
            </button>
            @if (det.debt.personPhone && !det.debt.debtorLinked) {
              <button class="act" (click)="smsRemind(det)">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                <span>រំលឹកតាម SMS</span>
              </button>
            }
          }
          <button class="act act--accent" (click)="genKhqr()" [disabled]="khqrBusy()">
            {{ khqrBusy() ? 'កំពុង…' : 'ទារលុយ / KHQR' }}
          </button>
        }
      </div>

      @if (det.debt.direction === 'Receivable' && det.debt.lastRemindedAt) {
        <div class="reminded-at">
          បានរំលឹកចុងក្រោយ៖ {{ formatTimeago(det.debt.lastRemindedAt) }}
        </div>
      }

      @if (showPay()) {
        <section class="pay">
          <input class="field money" type="number" inputmode="decimal" [(ngModel)]="payAmount"
            [placeholder]="'ចំនួនទឹកប្រាក់ (' + det.debt.remaining.currency + ')'" />
          
          <label class="editp__l" style="margin-bottom: 4px;">ភ្ជាប់វិក្កយបត្រ (មិនបង្ខំ)</label>
          <input class="field file-field" type="file" accept="image/*" (change)="onFileSelected($event)" />
          
          <button class="field-btn" (click)="pay(det)" [disabled]="payAmount <= 0 || payBusy()">បញ្ជាក់ការសង</button>
        </section>
      }
      
      @if (showInst()) {
        <section class="editp card card--pad" style="margin-bottom: 16px;">
          <h3 style="margin: 0; font-size: 15px;">បំបែកជាការបង់រំលស់</h3>
          <p style="font-size: 13px; color: var(--text-muted); margin: 4px 0 12px;">បំណុលនេះនឹងត្រូវបំបែកជាបំណុលតូចៗ (Installments)។</p>
          
          <label class="editp__l">ចំនួនដង (ឧ. 4)</label>
          <input class="field" type="number" [(ngModel)]="instCount" />
          
          <label class="editp__l">គម្លាតថ្ងៃពីមួយទៅមួយ (ឧ. 7 សម្រាប់មួយសប្ដាហ៍)</label>
          <input class="field" type="number" [(ngModel)]="instInterval" />
          
          <div class="editp__btns">
            <button class="act" (click)="showInst.set(false)">បោះបង់</button>
            <button class="act act--accent" (click)="createInstallments()" [disabled]="instCount <= 1 || instInterval <= 0 || busy()">បង្កើត</button>
          </div>
        </section>
      }

      @if (err()) { <p class="err">{{ err() }}</p> }

      @if (khqr(); as q) {
        <section class="qr">
          @if (khqrPaid()) {
            <div class="payment-modal">
              <div class="payment-modal-backdrop"></div>
              <canvas id="confetti-canvas"></canvas>
              <div class="payment-modal-card">
                <div class="payment-modal-icon">
                  <svg class="payment-checkmark" viewBox="0 0 52 52" width="52" height="52">
                    <path class="payment-checkmark-path" d="M14 27 L22 35 L39 17" />
                  </svg>
                </div>
                <h2>បានទូទាត់ជោគជ័យ</h2>
                <div class="payment-modal-amount">{{ formatMoney(q.amount) }}</div>
                <p class="payment-modal-text">ការទូទាត់សម្រាប់បំណុលនេះត្រូវបានកត់ត្រាទុកដោយជោគជ័យ។</p>
                <button class="payment-modal-button" (click)="khqrPaid.set(false)">បិទ</button>
              </div>
            </div>
          } @else {
            <!-- Bakong-style KHQR card 100% matched to reference -->
            <div class="khqr-card">
              <div class="khqr-header">
                 <img class="khqr-logo" src="/assets/KHQR_Logo_White.png" alt="KHQR" />
              </div>
              <div class="khqr-body">
                <div class="khqr-summary">
                  <span id="khqr-merchant-name">{{ ownerName() }}</span>
                  <strong id="khqr-amount-value">{{ formatMoney(q.amount) }}</strong>
                </div>
                <div class="qr-stage">
                  <img class="qr-image is-ready" [src]="'data:image/png;base64,' + q.pngBase64" alt="Generated KHQR" />
                  <div class="qr-center-badge" [attr.data-currency]="q.amount.currency">
                    {{ q.amount.currency === 'USD' ? '$' : '៛' }}
                  </div>
                </div>
              </div>
            </div>
            <div class="qr__who">ទារពី {{ q.personName }}</div>
            <div class="qr__waiting"><span class="qr__dot"></span> កំពុងរង់ចាំការទូទាត់…</div>
            <div class="qr__actions">
              <button class="act act--accent" (click)="share(q)">ចែករំលែក</button>
              <button class="act act--ok" (click)="confirmKhqr(q)" [disabled]="confirmBusy()">
                @if (confirmBusy()) { <span>កំពុង…</span> }
                @else {
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="20 6 9 17 4 12"/></svg>
                  <span>បានទទួលប្រាក់ហើយ</span>
                }
              </button>
            </div>
            <p class="qr__hint">បើទទួលប្រាក់ដោយផ្ទាល់រួចហើយ ចុច «បានទទួលប្រាក់ហើយ» ដើម្បីកត់ត្រា។</p>
          }
        </section>
      }

      <h2 class="lbl">ប្រវត្តិការសង</h2>
      @if (det.payments.length === 0) {
        <p class="muted">មិនទាន់មានការសង។</p>
      } @else {
        <div class="list">
          @for (p of det.payments; track p.id) {
            <div class="prow hairline-b">
              <div class="prow__left">
                <div class="prow__amt money money--income">{{ formatMoney(p.amount) }}</div>
                <div class="prow__date">{{ p.paidAt | date:'d MMM y, HH:mm' }}</div>
                <div class="prow__status" [class]="'vs--' + p.verificationStatus.toLowerCase()">
                  {{ vsKh(p.verificationStatus) }}
                </div>
                @if (p.note) { <div class="prow__note">{{ p.note }}</div> }
                @if (p.receiptImage) {
                  <img [src]="'data:image/jpeg;base64,' + p.receiptImage" class="prow__receipt" alt="Receipt" />
                }
                
                @if (p.verificationStatus === 'Pending') {
                  <div class="prow__verify">
                    <button class="v-btn v-btn--appr" (click)="verify(det, p.id, 'Approved')">ទទួលយក</button>
                    <button class="v-btn v-btn--rej" (click)="verify(det, p.id, 'Rejected')">បដិសេធ</button>
                  </div>
                }
              </div>
              @if (!p.khqrMd5 && p.verificationStatus !== 'Approved') {
                <button class="prow__del" (click)="deletePay(det, p.id)" [disabled]="busy()" aria-label="delete payment">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="16" height="16"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>
                </button>
              } @else {
                <span class="prow__locked" title="ទូទាត់ស្វ័យប្រវត្តិ មិនអាចលុបបានទេ">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="15" height="15"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                </span>
              }
            </div>
          }
        </div>
      }
    } @else {
      <p class="muted">កំពុងផ្ទុក…</p>
    }
  `,
  styles: [`
    :host { display:block; padding:var(--space-4); }
    /* 3-col grid (equal side columns) keeps the title truly centered even though
       the right side has two buttons and the left has one. */
    .dh { display:grid; grid-template-columns:1fr auto 1fr; align-items:center; margin-bottom:var(--space-3); }
    .dh__title { font-size:17px; font-weight:600; text-align:center; }
    .dh__icon {
      display:flex; align-items:center; justify-content:center; width:40px; height:40px;
      border:0.5px solid var(--hairline); border-radius:50%; background:var(--surface);
      color:var(--text); cursor:pointer; transition:background .15s ease, transform .12s ease;
    }
    .dh__icon:active { transform:scale(0.94); background:var(--bg); }
    .dh__icon--del { color:var(--danger); }
    .dh__icon:disabled { opacity:.4; }
    .dh__right { display:flex; gap:var(--space-2); justify-self:end; }

    /* Edit panel */
    .editp { margin-top:var(--space-3); display:flex; flex-direction:column; gap:var(--space-2); }
    .editp__seg { margin-bottom:var(--space-1); }
    .editp__l { font-size:12px; color:var(--text-muted); font-weight:500; margin-top:var(--space-1); }
    .editp__btns { display:flex; gap:var(--space-2); margin-top:var(--space-2); }
    .card { background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5); text-align:center; }
    .card__name { font-size:18px; font-weight:600; }
    .card__dir { color:var(--text-muted); font-size:12px; }
    .card__rem { font-size:32px; font-weight:600; margin:var(--space-2) 0; text-align: center; font-variant-numeric: tabular-nums; }
    .card__meta { color:var(--text-muted); font-size:12px; }
    .card__note { margin-top:var(--space-2); font-size:13px; }
    
    .trust-section { margin-top: var(--space-4); display: flex; align-items: center; justify-content: center; gap: var(--space-3); }
    .trust-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600; padding: 6px 12px; border-radius: 99px; }
    .trust-badge--good { background: rgba(30,158,106,0.1); color: var(--success); }
    .trust-badge--warn { background: rgba(240,165,0,0.1); color: #d97706; }
    .trust-badge--bad { background: rgba(210,85,63,0.1); color: var(--danger); }
    
    .share-trust-btn { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500; background: var(--bg); color: var(--text); border: 0.5px solid var(--hairline); padding: 6px 10px; border-radius: 99px; cursor: pointer; font-family: var(--font-app); }
    
    .actions { display:flex; gap:var(--space-2); margin:var(--space-4) 0; }
    .act { flex:1; display:inline-flex; align-items:center; justify-content:center; gap:6px;
      padding:13px; border-radius:var(--radius-md); border:0.5px solid var(--hairline);
      background:var(--surface); color:var(--text); font-weight:500; font-size:14px; cursor:pointer; font-family:var(--font-app); }
    .act svg { flex-shrink:0; }
    .act--accent { background:var(--accent); color:var(--accent-text); border-color:transparent; }
    .act--ok { background:var(--success); color:#fff; border-color:transparent; }
    .act:disabled { opacity:.55; cursor:default; }
    .qr__actions { display:flex; gap:var(--space-2); }
    .qr__hint { color:var(--text-muted); font-size:12px; line-height:1.7; margin-top:var(--space-2); }
    .pay { display:flex; flex-direction:column; gap:var(--space-2); margin-bottom:var(--space-3); }
    .field { flex:1; background:var(--surface); border:0.5px solid var(--hairline);
      border-radius:var(--radius-md); padding:12px; font-size:16px; font-family:var(--font-app); color:var(--text); }
    .file-field { font-size: 14px; padding: 10px; }
    .field-btn { padding:14px; border:none; border-radius:var(--radius-md);
      background:var(--accent); color:var(--accent-text); font-weight:500; cursor:pointer; }
    .qr { background:var(--surface); border-radius:var(--radius-lg); padding:var(--space-5);
      text-align:center; margin-bottom:var(--space-4); }
    .qr__img { width:220px; max-width:80%; height:auto; }
    .qr__amt { font-size:24px; font-weight:600; }
    .qr__who { color:var(--text-muted); font-size:13px; margin-bottom:var(--space-2); }

    /* ---- Bakong KHQR card reference layout ---- */
     .khqr-card {
      width: clamp(220px, 72%, 270px);
      margin: 0 auto var(--space-3);
      aspect-ratio: 20 / 29;
      display: grid;
      grid-template-rows: 12.5% 1fr;
      overflow: hidden;
      border: 0;
      border-radius: 16px;
      background: #ffffff;
      box-shadow:
        0 22px 60px rgba(225, 35, 46, 0.09),
        0 10px 26px rgba(0, 0, 0, 0.07);
      transition: transform 260ms var(--ease-out), box-shadow 260ms ease;
    }
    .khqr-card:hover {
      transform: translateY(-4px) scale(1.006);
    }
    .khqr-header {
      position: relative;
      display: grid;
      place-items: center;
      background: #e1232e; /* Bakong Bravery Red */
    }
    .khqr-logo {
      width: min(30%, 74px);
      height: auto;
      display: block;
      object-fit: contain;
    }
    .khqr-body {
      min-height: 0;
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: clamp(7px, 2.4%, 12px);
      padding: 6.5% 8.5% 8%;
    }
    .khqr-summary {
      display: grid;
      justify-items: start;
      gap: 3px;
      padding-bottom: 8px;
      border-bottom: 1px dashed #b8b8b8;
      color: #000000;
    }
    .khqr-summary span {
      max-width: 100%;
      overflow: hidden;
      color: #1d1d1d;
      font-size: 10px;
      font-weight: 500;
      text-overflow: ellipsis;
      white-space: nowrap;
      text-align: left;
    }
    .khqr-summary strong {
      font-size: 22px;
      font-weight: 700;
      line-height: 1.05;
      text-align: left;
      font-variant-numeric: tabular-nums;
    }
    .qr-stage {
      position: relative;
      min-height: 0;
      display: grid;
      place-items: center;
      padding: 2%;
      border-radius: 14px;
      background:
        radial-gradient(circle at center, rgba(225, 35, 46, 0.035), transparent 45%),
        #ffffff;
    }
    .qr-image {
      width: 100%;
      height: auto;
      display: block;
    }
    .qr-center-badge {
      position: absolute;
      inset: 50% auto auto 50%;
      width: 38px;
      height: 38px;
      display: grid;
      place-items: center;
      transform: translate(-50%, -50%);
      border: 4px solid #ffffff;
      border-radius: 50%;
      background: #000000;
      color: #ffffff;
      font-size: 18px;
      font-weight: 700;
      line-height: 1;
      box-shadow: 0 8px 18px rgba(0, 0, 0, 0.18);
      pointer-events: none;
    }
    .qr-center-badge[data-currency="KHR"] {
      font-size: 17px;
    }
    .qr-center-badge[data-currency="USD"] {
      font-size: 18px;
    }
    .qr__waiting { display:flex; align-items:center; justify-content:center; gap:7px;
      color:var(--text-muted); font-size:12.5px; margin-bottom:var(--space-3); }
    .qr__dot { width:8px; height:8px; border-radius:50%; background:var(--accent);
      animation:qrpulse 1.2s ease-in-out infinite; }
    @keyframes qrpulse { 0%,100%{opacity:.3;transform:scale(.8);} 50%{opacity:1;transform:scale(1);} }
    .lbl { font-size:13px; color:var(--text-muted); font-weight:500; margin:var(--space-4) 0 var(--space-2); }
    .muted { color:var(--text-muted); }
    .err { color:var(--danger); }
    .list { background:var(--surface); border-radius:var(--radius-md); overflow:hidden; }
    .prow { display:flex; align-items:center; justify-content:space-between;
      padding:var(--space-3) var(--space-4); }
    .prow:last-child { border-bottom:none; }
    .prow__left { flex:1; display:flex; flex-direction:column; align-items:flex-start; text-align:left; }
    .prow__amt { font-weight:500; }
    .prow__date { color:var(--text-muted); font-size:12px; }
    .prow__status { font-size: 11px; font-weight: 600; display: inline-block; padding: 2px 6px; border-radius: 4px; margin-top: 4px; }
    .vs--pending { background: rgba(240,165,0,0.15); color: #d97706; }
    .vs--approved { background: rgba(30,158,106,0.15); color: var(--success); }
    .vs--rejected { background: rgba(210,85,63,0.15); color: var(--danger); }
    .prow__note { color:var(--text-muted); font-size:12px; margin-top:4px; }
    .prow__receipt { margin-top: 8px; max-width: 100%; border-radius: 6px; border: 1px solid var(--hairline); }
    .prow__verify { margin-top: 8px; display: flex; gap: 8px; }
    .v-btn { border: none; font-size: 13px; font-weight: 500; padding: 10px 16px; min-height: 40px; border-radius: 8px; cursor: pointer; color: #fff; }
    .v-btn--appr { background: var(--success); }
    .v-btn--rej { background: var(--danger); }

    .prow__del { display:flex; align-items:center; justify-content:center; width:40px; height:40px; border:none; background:transparent; color:var(--text-muted); cursor:pointer; transition:color .12s ease; margin-left:var(--space-1); }
    .prow__del:active { color:var(--danger); }
    .prow__locked { display:flex; align-items:center; justify-content:center; width:40px; height:40px; color:var(--text-muted); opacity:0.45; margin-left:var(--space-1); }
    .reminded-at { text-align: center; color: var(--text-muted); font-size: 12px; margin-top: -8px; margin-bottom: var(--space-4); }
  `],
})
export class DebtDetailComponent implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private tg = inject(TelegramService);
  private auth = inject(AuthService);

  /** Receiver/merchant name shown on the KHQR card (the person collecting). */
  protected ownerName = () => this.auth.user()?.displayName || 'លុយខ្ញុំ';

  /** Amount on the KHQR card without the currency symbol (currency shown separately). */
  protected khqrNum(m: Money): string {
    return m.currency === 'USD'
      ? (m.amountMinor / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })
      : m.amountMinor.toLocaleString('en-US');
  }

  protected detail = signal<DebtDetail | null>(null);
  protected showPay = signal(false);
  protected payAmount = 0;
  protected payBusy = signal(false);
  protected khqr = signal<KhqrResult | null>(null);
  protected khqrBusy = signal(false);
  protected khqrPaid = signal(false);
  protected confirmBusy = signal(false);
  protected remindBusy = signal(false);
  private poll?: Subscription;
  protected busy = signal(false);
  protected err = signal<string | null>(null);
  protected formatMoney = formatMoney;
  private id = 0;

  // Edit panel state
  protected showEdit = signal(false);
  protected editDir = signal<DebtDirection>('Receivable');
  protected editAmount = 0;
  protected editDue = '';
  protected editNote = '';
  
  protected showInst = signal(false);
  protected instCount = 2;
  protected instInterval = 7;
  
  protected receiptBase64 = '';

  vsKh(s: string): string {
    if (s === 'Approved') return 'បានទទួលយក';
    if (s === 'Rejected') return 'បដិសេធ';
    return 'រង់ចាំការផ្ទៀងផ្ទាត់';
  }

  onFileSelected(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result as string;
        this.receiptBase64 = res.split(',')[1];
      };
      reader.readAsDataURL(file);
    } else {
      this.receiptBase64 = '';
    }
  }

  ngOnInit(): void {
    this.id = Number(this.route.snapshot.paramMap.get('id'));
    const autoSend = this.route.snapshot.queryParamMap.get('send') === '1';
    this.load(autoSend);
  }

  private load(autoSend = false): void {
    this.api.getDebt(this.id).subscribe((d) => {
      this.detail.set(d);
      // Triggered right after creating a "people owe me" debt: send the KHQR + message.
      if (autoSend && d.debt.direction === 'Receivable' && d.debt.remaining.amountMinor > 0) {
        this.remind(d);
      }
    });
  }
  back(): void {
    this.router.navigateByUrl('/debts');
  }

  openEdit(): void {
    const d = this.detail()?.debt;
    if (!d) return;
    this.editDir.set(d.direction);
    this.editAmount = d.principal.currency === 'USD' ? d.principal.amountMinor / 100 : d.principal.amountMinor;
    this.editDue = d.dueDate ? d.dueDate.slice(0, 10) : '';
    this.editNote = d.note || '';
    this.err.set(null);
    this.showEdit.set(true);
  }

  saveEdit(det: DebtDetail): void {
    if (this.editAmount <= 0 || this.busy()) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.updateDebt(this.id, {
      direction: this.editDir(),
      principalMinor: toMinor(this.editAmount, det.debt.principal.currency),
      dueDate: this.editDue ? new Date(this.editDue).toISOString() : null,
      note: this.editNote.trim() || null,
    }).subscribe({
      next: (d) => { this.detail.set(d); this.showEdit.set(false); this.busy.set(false); this.tg.haptic(); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || `រក្សាទុកមិនបាន (${e?.status ?? '?'})`); },
    });
  }

  async remove(): Promise<void> {
    if (this.busy()) return;
    if (!(await this.tg.confirm('លុបបំណុលនេះ? ប្រវត្តិការសងនឹងបាត់ផងដែរ។'))) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.deleteDebt(this.id).subscribe({
      next: () => { this.tg.haptic(); this.router.navigateByUrl('/debts'); },
      error: (e) => { this.busy.set(false); this.err.set(e?.error?.error || `លុបមិនបាន (${e?.status ?? '?'})`); },
    });
  }

  pay(det: DebtDetail): void {
    if (this.payAmount <= 0) return;
    this.payBusy.set(true);
    this.err.set(null);
    
    const requestPayload = {
      amountMinor: toMinor(this.payAmount, det.debt.remaining.currency),
      currency: det.debt.remaining.currency,
      note: 'សងប្រាក់'
    };

    const request$ = this.receiptBase64 
      ? this.api.submitProof(this.id, { ...requestPayload, receiptImageBase64: this.receiptBase64 })
      : this.api.recordPayment(this.id, requestPayload);

    request$.subscribe({
      next: (d) => {
        this.detail.set(d);
        this.showPay.set(false);
        this.payAmount = 0;
        this.receiptBase64 = '';
        this.payBusy.set(false);
        this.tg.haptic();
      },
      error: (e) => {
        this.payBusy.set(false);
        this.err.set(e?.error?.error || 'កត់ត្រាមិនបាន');
      },
    });
  }

  verify(det: DebtDetail, paymentId: number, status: import('../../core/models').PaymentVerificationStatus): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.verifyPayment(this.id, paymentId, { status }).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.busy.set(false);
        this.tg.haptic();
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'បរាជ័យ');
      }
    });
  }

  async deletePay(det: DebtDetail, paymentId: number): Promise<void> {
    if (this.busy()) return;
    if (!(await this.tg.confirm('លុបការកត់ត្រាសងប្រាក់នេះ? ទឹកប្រាក់ដែលនៅសល់នឹងត្រូវបានគណនាឡើងវិញ។'))) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.deletePayment(this.id, paymentId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.showEdit.set(false);
        this.busy.set(false);
        this.tg.haptic();
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'លុបការកត់ត្រាសងប្រាក់មិនបាន');
      },
    });
  }

  createInstallments(): void {
    if (this.busy() || this.instCount <= 1 || this.instInterval <= 0) return;
    this.busy.set(true);
    this.err.set(null);
    this.api.createInstallments(this.id, {
      count: this.instCount,
      intervalDays: this.instInterval
    }).subscribe({
      next: () => {
        this.busy.set(false);
        this.tg.haptic();
        // The original debt is cancelled. The new ones are created.
        // It's best to go back to the list so they see all the new installments.
        this.tg.alert('បានបំបែកជាការបង់រំលស់ជោគជ័យ។');
        this.router.navigateByUrl('/debts');
      },
      error: (e) => {
        this.busy.set(false);
        this.err.set(e?.error?.error || 'បរាជ័យ');
      }
    });
  }

  genKhqr(): void {
    this.khqrBusy.set(true);
    this.err.set(null);
    this.api.generateKhqr(this.id).subscribe({
      next: (q) => {
        this.khqr.set(q);
        this.khqrPaid.set(false);
        this.khqrBusy.set(false);
        this.startPolling(q.invoiceId);
      },
      error: (e) => {
        this.khqrBusy.set(false);
        this.err.set(e?.error?.error || 'បង្កើត KHQR មិនបាន');
      },
    });
  }

  /**
   * Poll the invoice status every 4s while the QR is shown. The backend does an
   * on-demand Bakong check + settle, so this flips to "paid" the moment the debtor
   * pays — auto-confirm. Capped (~15 min) and torn down on leave.
   */
  private startPolling(invoiceId: number): void {
    this.poll?.unsubscribe();
    this.poll = interval(4000)
      .pipe(
        take(225),
        switchMap(() =>
          this.api.khqrStatus(invoiceId).pipe(
            catchError(() => of({ invoiceId, status: 'Pending' as const })),
          ),
        ),
      )
      .subscribe((s) => {
        if (s.status === 'Paid') {
          this.khqrPaid.set(true);
          this.tg.haptic();
          this.load(); // refresh remaining + payment history
          this.poll?.unsubscribe();
          setTimeout(() => this.initConfetti(), 100);
        } else if (s.status === 'Expired') {
          this.poll?.unsubscribe();
        }
      });
  }

  /**
   * Owner manually marks the payment received — the fallback to Bakong auto-confirm,
   * which only works KH-hosted. Records the payment, stops polling, shows the success modal.
   */
  async confirmKhqr(q: KhqrResult): Promise<void> {
    if (this.confirmBusy()) return;
    if (!(await this.tg.confirm(`បញ្ជាក់ថាបានទទួលប្រាក់ ${formatMoney(q.amount)} ហើយ?`))) return;
    this.confirmBusy.set(true);
    this.err.set(null);
    this.api.confirmKhqr(q.invoiceId).subscribe({
      next: () => {
        this.confirmBusy.set(false);
        this.poll?.unsubscribe();
        this.khqrPaid.set(true);
        this.tg.haptic();
        this.load(); // refresh remaining + payment history
        setTimeout(() => this.initConfetti(), 100);
      },
      error: (e) => {
        this.confirmBusy.set(false);
        this.err.set(e?.error?.error || 'បញ្ជាក់ការទូទាត់មិនបាន');
      },
    });
  }

  /** Vector math canvas confetti particle physics loop */
  private initConfetti(): void {
    const canvas = document.getElementById('confetti-canvas') as HTMLCanvasElement;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    const colors = ['#42d884', '#E1232E', '#173d56', '#f28b20', '#34a853', '#e5484d', '#ffeb3b'];
    const particles = Array.from({ length: 80 }).map(() => ({
      x: Math.random() * canvas.width,
      y: Math.random() * -100 - 20,
      r: Math.random() * 6 + 4,
      d: Math.random() * canvas.height,
      color: colors[Math.floor(Math.random() * colors.length)],
      tilt: Math.random() * 10 - 5,
      tiltAngleIncremental: Math.random() * 0.07 + 0.02,
      tiltAngle: 0,
      velocity: {
        x: Math.random() * 3 - 1.5,
        y: Math.random() * 3 + 2.5,
      }
    }));

    const update = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;

      particles.forEach((p) => {
        p.tiltAngle += p.tiltAngleIncremental;
        p.y += p.velocity.y;
        p.x += p.velocity.x;
        p.tilt = Math.sin(p.tiltAngle - p.r / 2) * 5;

        if (p.y <= canvas.height) {
          alive = true;
        }

        ctx.beginPath();
        ctx.lineWidth = p.r;
        ctx.strokeStyle = p.color;
        ctx.moveTo(p.x + p.tilt + p.r / 2, p.y);
        ctx.lineTo(p.x + p.tilt, p.y + p.tilt + p.r / 2);
        ctx.stroke();
      });

      if (alive && this.khqrPaid()) {
        requestAnimationFrame(update);
      }
    };

    update();
  }

  ngOnDestroy(): void {
    this.poll?.unsubscribe();
  }

  /** Open the phone's SMS app prefilled, for a debtor with a phone but not on Telegram. */
  async smsRemind(det: DebtDetail): Promise<void> {
    const phone = (det.debt.personPhone ?? '').replace(/[\s-]/g, '');
    if (!phone) return;
    const amt = formatMoney(det.debt.remaining);
    const body = `សួស្ដី! សូមរំលឹក៖ ${det.debt.personName} ជំពាក់ ${amt}។ សូមជួយសងតាមការសម្រួល។ អរគុណ!`;
    // The Telegram webview may block the sms: scheme, so copy the text first as a
    // reliable fallback, then try to open the SMS composer (works in PWA / native).
    let copied = false;
    try { await navigator.clipboard.writeText(body); copied = true; } catch { /* ignore */ }
    window.location.href = `sms:${phone}?body=${encodeURIComponent(body)}`;
    if (copied) this.tg.alert('បានចម្លងសារ — បើ SMS មិនបើក សូម paste ផ្ញើដោយខ្លួនឯង។');
  }

  remind(det: DebtDetail): void {
    if (this.remindBusy()) return;
    this.remindBusy.set(true);
    this.err.set(null);
    this.api.remindDebt(this.id).subscribe({
      next: (r) => {
        this.remindBusy.set(false);
        this.tg.haptic();
        if (r.lastRemindedAt) {
          det.debt.lastRemindedAt = r.lastRemindedAt;
        }

        if (r.channel === 'DebtorTelegram') {
          this.tg.alert(r.message);
        } else if (r.channel === 'OwnerShare') {
          this.shareTextAndPng(r.message, r.khqrPngBase64);
        } else if (r.channel === 'Skipped') {
          this.tg.alert(r.message);
        }
      },
      error: (e) => {
        this.remindBusy.set(false);
        this.err.set(e?.error?.error || 'មិនអាចផ្ញើការរំលឹកបានទេ');
      }
    });
  }

  async share(q: KhqrResult): Promise<void> {
    const msg = `សូមជួយសងប្រាក់ ${formatMoney(q.amount)} តាម Bakong KHQR។ អរគុណ!`;
    await this.shareTextAndPng(msg, q.pngBase64);
  }

  async shareTextAndPng(text: string, pngBase64?: string | null): Promise<void> {
    try {
      const file = pngBase64 ? await this.pngToFile(pngBase64) : null;
      const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
      if (file && nav.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text });
        return;
      }
      if (navigator.share) {
        await navigator.share({ text });
        return;
      }
    } catch {
      /* fall through to copy */
    }
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      this.tg.alert('បានចម្លងតំណទៅក្ដារតម្រៀប (Clipboard)');
    } else {
      this.tg.alert(text);
    }
  }

  shareTrustCard(debt: import('../../core/models').DebtDto): void {
    let msg = ``;
    if (debt.trustScore >= 800) {
      msg = `${debt.personName} មានពិន្ទុទុកចិត្ត ${debt.trustScore}/1000 ល្អណាស់! គាត់តែងតែសងប្រាក់ទាន់ពេលវេលា។`;
    } else if (debt.trustScore >= 500) {
      msg = `${debt.personName} មានពិន្ទុទុកចិត្តត្រឹមតែ ${debt.trustScore}/1000 ប៉ុណ្ណោះ។`;
    } else {
      msg = `បញ្ជីខ្មៅ៖ ${debt.personName} មានពិន្ទុទុកចិត្តទាបបំផុត ${debt.trustScore}/1000! សូមប្រយ័ត្នពេលឱ្យខ្ចីប្រាក់។`;
    }
    this.shareTextAndPng(msg);
  }

  protected formatTimeago(dateStr?: string | null): string {
    if (!dateStr) return '';
    try {
      const date = new Date(dateStr);
      const now = new Date();
      const diffMs = now.getTime() - date.getTime();
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHr = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHr / 24);

      if (diffSec < 60) return 'មុននេះបន្តិច';
      if (diffMin < 60) return `មុននេះ ${diffMin} នាទី`;
      if (diffHr < 24) return `មុននេះ ${diffHr} ម៉ោង`;
      return `មុននេះ ${diffDay} ថ្ងៃ`;
    } catch {
      return '';
    }
  }

  private async pngToFile(b64: string): Promise<File | null> {
    try {
      const res = await fetch(`data:image/png;base64,${b64}`);
      const blob = await res.blob();
      return new File([blob], 'khqr.png', { type: 'image/png' });
    } catch {
      return null;
    }
  }
}
