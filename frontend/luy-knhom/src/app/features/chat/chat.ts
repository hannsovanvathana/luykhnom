import { Component, inject, signal, ChangeDetectionStrategy, ViewChild, ElementRef, AfterViewChecked } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="app-bar">
      <button class="icon-btn ah__back" type="button" (click)="goBack()" aria-label="ត្រលប់ក្រោយ">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><polyline points="15 18 9 12 15 6"/></svg>
      </button>
      <h1 class="app-bar__title">អ្នកជំនួយការ AI</h1>
      <div class="app-bar__spacer"></div>
    </header>

    <div class="chat-container">
      <div class="chat-messages" #scrollMe>
        @if (messages().length === 0) {
          <div class="chat-empty">
            <div class="chat-empty__icon">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="48" height="48"><path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/></svg>
            </div>
            <h2>សួរ AI ពីហិរញ្ញវត្ថុរបស់អ្នក</h2>
            <p>អ្នកអាចសួរពីការចំណាយរបស់អ្នក ឬសុំយោបល់ដើម្បីសន្សំប្រាក់។</p>
            <div class="chat-suggestions">
              <button class="suggestion-chip" (click)="askSuggestion('តើខែនេះខ្ញុំចាយអស់ប៉ុន្មានហើយ?')">តើខែនេះខ្ញុំចាយអស់ប៉ុន្មានហើយ?</button>
              <button class="suggestion-chip" (click)="askSuggestion('តើខ្ញុំគួរកាត់បន្ថយចំណាយលើអីខ្លះ?')">តើខ្ញុំគួរកាត់បន្ថយចំណាយលើអីខ្លះ?</button>
            </div>
          </div>
        }

        @for (msg of messages(); track $index) {
          <div class="message-row" [class.message-row--user]="msg.role === 'user'">
            <div class="message-bubble" [class.message-bubble--user]="msg.role === 'user'" [class.message-bubble--assistant]="msg.role === 'assistant'">
              {{ msg.content }}
            </div>
          </div>
        }

        @if (loading()) {
          <div class="message-row">
            <div class="message-bubble message-bubble--assistant message-bubble--typing">
              <span class="dot"></span><span class="dot"></span><span class="dot"></span>
            </div>
          </div>
        }
      </div>

      <div class="chat-input-area">
        <input 
          type="text" 
          class="chat-input" 
          placeholder="សួរ AI នៅទីនេះ..." 
          [(ngModel)]="inputText" 
          (keyup.enter)="sendMessage()"
          [disabled]="loading()">
        <button class="chat-send-btn" [disabled]="!inputText().trim() || loading()" (click)="sendMessage()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="20" height="20"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
        </button>
      </div>
    </div>
  `,
  styles: [`
    :host { display:flex; flex-direction:column; height: var(--app-height); max-width:600px; margin:0 auto; width:100%; }
    .chat-container { flex: 1; display: flex; flex-direction: column; overflow: hidden; position: relative; }
    .chat-messages { flex: 1; overflow-y: auto; padding: var(--space-4); display: flex; flex-direction: column; gap: var(--space-3); scroll-behavior: smooth; }
    .chat-empty { text-align: center; margin-top: 40px; color: var(--text-muted); }
    .chat-empty__icon { display: inline-flex; justify-content: center; align-items: center; width: 80px; height: 80px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); margin-bottom: 16px; }
    .chat-empty h2 { color: var(--text); font-size: 18px; margin-bottom: 8px; }
    .chat-empty p { font-size: 14px; margin-bottom: 24px; }
    .chat-suggestions { display: flex; flex-direction: column; gap: 8px; align-items: center; }
    .suggestion-chip { background: var(--surface); border: 1px solid var(--hairline); border-radius: 20px; padding: 10px 16px; font-size: 14px; color: var(--accent); cursor: pointer; transition: all 0.2s; }
    .suggestion-chip:active { transform: scale(0.95); }

    .message-row { display: flex; width: 100%; }
    .message-row--user { justify-content: flex-end; }
    .message-bubble { max-width: 80%; padding: 12px 16px; border-radius: 18px; font-size: 15px; line-height: 1.4; word-wrap: break-word; }
    .message-bubble--user { background: var(--accent); color: var(--accent-text); border-bottom-right-radius: 4px; font-weight: 500; }
    .message-bubble--assistant { background: var(--surface); color: var(--text); border: 1px solid var(--hairline); border-bottom-left-radius: 4px; }
    
    .message-bubble--typing { padding: 16px; display: flex; gap: 4px; align-items: center; }
    .dot { width: 6px; height: 6px; background: var(--text-muted); border-radius: 50%; animation: bounce 1.4s infinite ease-in-out both; }
    .dot:nth-child(1) { animation-delay: -0.32s; }
    .dot:nth-child(2) { animation-delay: -0.16s; }
    @keyframes bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }

    .chat-input-area { padding: 12px var(--space-4); background: var(--bg); border-top: 1px solid var(--hairline); display: flex; gap: 8px; align-items: center; padding-bottom: max(12px, env(safe-area-inset-bottom)); }
    .chat-input { flex: 1; background: var(--surface); border: 1px solid var(--hairline); color: var(--text); border-radius: 24px; padding: 12px 16px; font-family: var(--font-app); font-size: 15px; outline: none; }
    .chat-input:focus { border-color: var(--accent); }
    .chat-send-btn { width: 44px; height: 44px; border-radius: 50%; background: var(--accent); color: var(--accent-text); display: flex; align-items: center; justify-content: center; border: none; cursor: pointer; transition: transform 0.2s; }
    .chat-send-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    .chat-send-btn:not(:disabled):active { transform: scale(0.9); }
  `]
})
export class ChatComponent implements AfterViewChecked {
  private router = inject(Router);
  private api = inject(ApiService);
  
  @ViewChild('scrollMe') private myScrollContainer!: ElementRef;

  messages = signal<ChatMessage[]>([]);
  inputText = signal('');
  loading = signal(false);

  ngAfterViewChecked() {
    this.scrollToBottom();
  }

  scrollToBottom(): void {
    try {
      this.myScrollContainer.nativeElement.scrollTop = this.myScrollContainer.nativeElement.scrollHeight;
    } catch(err) { }
  }

  goBack(): void {
    this.router.navigate(['/']);
  }

  askSuggestion(text: string) {
    this.inputText.set(text);
    this.sendMessage();
  }

  sendMessage() {
    const text = this.inputText().trim();
    if (!text || this.loading()) return;

    this.messages.update(m => [...m, { role: 'user', content: text }]);
    this.inputText.set('');
    this.loading.set(true);

    this.api.askAi(text).subscribe({
      next: (res: any) => {
        if (res.answer) {
          this.messages.update(m => [...m, { role: 'assistant', content: res.answer }]);
        } else if (res.aiEnabled === false) {
          this.messages.update(m => [...m, { role: 'assistant', content: "សូមអភ័យទោស AI មិនទាន់ត្រូវបានបើកដំណើរការទេ។" }]);
        }
        this.loading.set(false);
      },
      error: () => {
        this.messages.update(m => [...m, { role: 'assistant', content: "សុំទោស ខ្ញុំមានបញ្ហាក្នុងការភ្ជាប់ទៅកាន់ប្រព័ន្ធ AI។ សូមព្យាយាមម្តងទៀត។" }]);
        this.loading.set(false);
      }
    });
  }
}
