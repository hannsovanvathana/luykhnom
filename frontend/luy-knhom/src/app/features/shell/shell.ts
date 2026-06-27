import { Component, inject } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

const ICON_HOME = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V10.5z"/><path d="M9 21V13h6v8"/></svg>`;
const ICON_DEBT = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>`;
const ICON_STATS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></svg>`;
const ICON_SETTINGS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`;

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <main class="shell__content"><router-outlet /></main>

      <nav class="tabbar">
        <a class="tab" routerLink="/home" routerLinkActive="tab--active">
          <span class="tab__icon" [innerHTML]="iconHome"></span>
          <span class="tab__label">ទំព័រដើម</span>
        </a>
        <a class="tab" routerLink="/debts" routerLinkActive="tab--active">
          <span class="tab__icon" [innerHTML]="iconDebt"></span>
          <span class="tab__label">បំណុល</span>
        </a>
        <a class="tab tab--add" routerLink="/add" routerLinkActive="tab--active">
          <span class="tab__plus">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </span>
        </a>
        <a class="tab" routerLink="/insights" routerLinkActive="tab--active">
          <span class="tab__icon" [innerHTML]="iconStats"></span>
          <span class="tab__label">ស្ថិតិ</span>
        </a>
        <a class="tab" routerLink="/settings" routerLinkActive="tab--active">
          <span class="tab__icon" [innerHTML]="iconSettings"></span>
          <span class="tab__label">កំណត់</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    /* Webview-safe height: --app-height is driven from Telegram's
       viewportStableHeight (TelegramService), falling back to 100dvh. Never 100vh. */
    .shell {
      min-height: var(--app-height);
      display: flex;
      flex-direction: column;
      max-width: 500px;
      margin: 0 auto;
      width: 100%;
      position: relative;
    }
    @media (min-width: 501px) {
      .shell {
        border-left: 0.5px solid var(--hairline);
        border-right: 0.5px solid var(--hairline);
        box-shadow: 0 0 32px rgba(0, 0, 0, 0.02);
        background: var(--surface);
      }
    }
    .shell__content {
      flex:1;
      /* Clear Telegram's header / the notch at the top, and the fixed tab bar
         (64px) + the home indicator at the bottom. Uses Telegram-aware insets. */
      padding-top:var(--safe-top);
      padding-bottom:calc(64px + var(--space-5) + var(--safe-bottom));
    }
    .tabbar {
      position: fixed;
      left: 50%;
      transform: translateX(-50%);
      width: 100%;
      max-width: 500px;
      bottom: 0;
      display: flex;
      align-items: center;
      justify-content: space-around;
      /* Solid background — a translucent backdrop-filter blur here janks scrolling
         badly on mobile webviews. The hairline keeps the separation clean. */
      background: var(--surface);
      border-top: 0.5px solid var(--hairline);
      /* Bar content sits in a fixed 64px row; padding-bottom lifts it above the
         home indicator without shrinking the tap targets. */
      min-height: 64px;
      padding-bottom: var(--safe-bottom);
      z-index: 100;
    }
    @media (min-width: 501px) {
      .tabbar {
        border-left: 0.5px solid var(--hairline);
        border-right: 0.5px solid var(--hairline);
      }
    }
    .tab {
      display:flex; flex-direction:column; align-items:center; gap:3px;
      text-decoration:none; color:var(--text-muted); font-size:10px;
      font-weight:500; letter-spacing:0.01em; flex:1; padding:4px 0;
      transition:color 0.15s ease;
    }
    .tab--active { color:var(--accent); }
    .tab--active .tab__icon { transform:translateY(-1px); }
    .tab__icon { display:flex; align-items:center; justify-content:center; transition:transform .15s ease; }
    .tab--add { flex:0 0 auto; }
    .tab__plus {
      display:flex; align-items:center; justify-content:center;
      width:54px; height:54px; margin-top:-22px; border-radius:50%;
      background:var(--accent-grad); color:var(--accent-text);
      box-shadow:var(--shadow-accent);
      transition:transform 0.15s ease;
    }
    .tab__plus:active { transform:scale(0.94); }
  `],
})
export class ShellComponent {
  private sanitizer = inject(DomSanitizer);
  // bypassSecurityTrustHtml: icons are hard-coded constants, never user input.
  // Without this Angular's default sanitizer strips inline <svg> markup.
  iconHome: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(ICON_HOME);
  iconDebt: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(ICON_DEBT);
  iconStats: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(ICON_STATS);
  iconSettings: SafeHtml = this.sanitizer.bypassSecurityTrustHtml(ICON_SETTINGS);
}
