import { Component, inject, ChangeDetectionStrategy } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';

const ICON_HOME = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5L12 3l9 7.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V10.5z"/><path d="M9 21V13h6v8"/></svg>`;
const ICON_DEBT = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><line x1="8" y1="8" x2="16" y2="8"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="12" y2="16"/></svg>`;
const ICON_STATS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></svg>`;
const ICON_SETTINGS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z"/></svg>`;

@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <main class="shell__content"><router-outlet /></main>

      <nav class="tabbar" aria-label="រុករកមេ">
        <a class="tab" routerLink="/home" routerLinkActive="tab--active" aria-label="ទំព័រដើម">
          <span class="tab__icon" aria-hidden="true" [innerHTML]="iconHome"></span>
          <span class="tab__label">ទំព័រដើម</span>
        </a>
        <a class="tab" routerLink="/debts" routerLinkActive="tab--active" aria-label="បំណុល">
          <span class="tab__icon" aria-hidden="true" [innerHTML]="iconDebt"></span>
          <span class="tab__label">បំណុល</span>
        </a>
        <a class="tab tab--add" routerLink="/add" routerLinkActive="tab--active" aria-label="បន្ថែមប្រតិបត្តិការ">
          <span class="tab__plus" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          </span>
        </a>
        <a class="tab" routerLink="/insights" routerLinkActive="tab--active" aria-label="ស្ថិតិ">
          <span class="tab__icon" aria-hidden="true" [innerHTML]="iconStats"></span>
          <span class="tab__label">ស្ថិតិ</span>
        </a>
        <a class="tab" routerLink="/settings" routerLinkActive="tab--active" aria-label="កំណត់">
          <span class="tab__icon" aria-hidden="true" [innerHTML]="iconSettings"></span>
          <span class="tab__label">កំណត់</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    /* Webview-safe height: --app-height is driven from Telegram's
       viewportStableHeight (TelegramService), falling back to 100dvh. Never 100vh. */
    .shell {
      /* Telegram Desktop often keeps the Mini App narrow (<768px), so this
         constraint must apply at every width. It creates the real scrollport
         used by both mouse wheels and mobile touch gestures. */
      height: var(--app-height);
      min-height: 0;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      max-width: 500px;
      margin: 0 auto;
      width: 100%;
      position: relative;
    }
    
    .shell__content {
      flex:1;
      min-height: 0;
      padding-top:var(--safe-top);
      padding-bottom:calc(64px + var(--space-5) + var(--safe-bottom));
      width: 100%;
      overflow-y: auto;
      overflow-x: hidden;
      overscroll-behavior-y: contain;
      -webkit-overflow-scrolling: touch;
    }
        .tabbar {
      position: fixed;
      left: var(--space-4);
      right: var(--space-4);
      margin: 0 auto;
      width: calc(100% - var(--space-4) * 2);
      max-width: 500px;
      bottom: calc(var(--safe-bottom) + var(--space-4));
      display: flex;
      align-items: center;
      justify-content: space-around;
      background: var(--surface);
      backdrop-filter: var(--glass-blur);
      -webkit-backdrop-filter: var(--glass-blur);
      border: var(--glass-border);
      border-radius: var(--radius-xl);
      box-shadow: 0 4px 20px rgba(0,0,0,0.10);
      min-height: 68px;
      padding: 0 var(--space-2);
      z-index: 100;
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
      background:var(--accent); color:var(--accent-text);
      box-shadow:var(--shadow-md);
      transition:transform 0.15s ease;
    }
    .tab__plus:active { transform:scale(0.94); }

    /* Desktop/Tablet Responsive Overrides */
    @media (min-width: 768px) {
      .shell {
        max-width: 1200px;
        /* A nested overflow area only receives mouse-wheel scrolling when its
           height is constrained. min-height alone let the content grow forever,
           so Telegram Desktop had no actual scroll container. */
        height: var(--app-height);
        min-height: 0;
        overflow: hidden;
        flex-direction: row;
        align-items: flex-start;
        border-left: 0.5px solid var(--hairline);
        border-right: 0.5px solid var(--hairline);
        box-shadow: 0 0 32px rgba(0, 0, 0, 0.02);
        background: var(--surface);
      }
      .shell__content {
        height: 100%;
        min-height: 0;
        padding-bottom: var(--space-5);
        padding-top: var(--space-5);
        padding-left: 0; width: auto; flex: 1;
        background: var(--surface);
        overflow-y: auto;
        overflow-x: hidden;
        overscroll-behavior-y: contain;
        scrollbar-gutter: stable;
        scrollbar-width: thin;
        scrollbar-color: var(--text-tertiary) transparent;
        -webkit-overflow-scrolling: touch;
      }
      .shell__content::-webkit-scrollbar { width: 7px; }
      .shell__content::-webkit-scrollbar-track { background: transparent; }
      .shell__content::-webkit-scrollbar-thumb {
        background: var(--text-tertiary);
        border-radius: 999px;
        border: 2px solid transparent;
        background-clip: padding-box;
      }
      .tabbar {
        position: sticky;
        top: 0;
        bottom: 0;
        left: 0;
        margin: 0;
        width: 240px;
        max-width: 240px;
        height: 100dvh;
        flex-direction: column;
        justify-content: flex-start;
        align-items: flex-start;
        border-right: 0.5px solid var(--hairline);
        border-top: none;
        padding-top: var(--space-6);
        padding-left: var(--space-4);
        padding-right: var(--space-4);
        background: var(--bg);
      }
      .tab {
        flex-direction: row;
        width: 100%;
        font-size: 15px;
        padding: 12px 16px;
        margin-bottom: var(--space-2);
        border-radius: var(--radius-md);
      }
      .tab:hover {
        background: var(--bg);
      }
      .tab--active {
        background: var(--accent-soft);
      }
      .tab__plus {
        margin-top: 0;
        width: 100%;
        height: 48px;
        border-radius: var(--radius-md);
        gap: 8px;
      }
      .tab__plus::after {
        content: "បន្ថែមប្រតិបត្តិការ";
        font-size: 15px;
        font-weight: 500;
        font-family: var(--font-app);
      }
      .tab--add {
        width: 100%;
        margin-top: var(--space-4);
        padding: 0;
      }
      .tab--add:hover { background: none; }
    }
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


