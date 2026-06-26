import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';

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
        <a class="tab" routerLink="/settings" routerLinkActive="tab--active">
          <span class="tab__icon" [innerHTML]="iconSettings"></span>
          <span class="tab__label">កំណត់</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    .shell { min-height:100vh; display:flex; flex-direction:column; }
    .shell__content { flex:1; padding-bottom:84px; }
    .tabbar {
      position:fixed; left:0; right:0; bottom:0; height:64px;
      display:flex; align-items:center; justify-content:space-around;
      background:var(--surface); border-top:0.5px solid var(--hairline);
      padding-bottom:env(safe-area-inset-bottom);
      backdrop-filter:blur(12px);
    }
    .tab {
      display:flex; flex-direction:column; align-items:center; gap:3px;
      text-decoration:none; color:var(--text-muted); font-size:10.5px;
      font-weight:500; letter-spacing:0.01em; flex:1; padding:4px 0;
      transition:color 0.15s ease;
    }
    .tab--active { color:var(--accent); }
    .tab__icon { display:flex; align-items:center; justify-content:center; }
    .tab--add { flex:0 0 auto; }
    .tab__plus {
      display:flex; align-items:center; justify-content:center;
      width:52px; height:52px; margin-top:-20px; border-radius:50%;
      background:var(--accent); color:var(--accent-text);
      box-shadow:0 4px 16px rgba(47,109,246,0.38);
      transition:transform 0.15s ease;
    }
    .tab__plus:active { transform:scale(0.94); }
  `],
})
export class ShellComponent {
  iconHome = ICON_HOME;
  iconDebt = ICON_DEBT;
  iconStats = ICON_STATS;
  iconSettings = ICON_SETTINGS;
}
