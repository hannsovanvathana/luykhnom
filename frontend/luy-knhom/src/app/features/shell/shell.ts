import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <main class="shell__content"><router-outlet /></main>

      <nav class="tabbar">
        <a class="tab" routerLink="/home" routerLinkActive="tab--active">
          <span class="tab__icon">🏠</span><span class="tab__label">ទំព័រដើម</span>
        </a>
        <a class="tab" routerLink="/debts" routerLinkActive="tab--active">
          <span class="tab__icon">📑</span><span class="tab__label">បំណុល</span>
        </a>
        <a class="tab tab--add" routerLink="/add" routerLinkActive="tab--active">
          <span class="tab__plus">+</span>
        </a>
        <a class="tab" routerLink="/settings" routerLinkActive="tab--active">
          <span class="tab__icon">⚙️</span><span class="tab__label">កំណត់</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    .shell { min-height:100vh; display:flex; flex-direction:column; }
    .shell__content { flex:1; padding-bottom:84px; }
    .tabbar { position:fixed; left:0; right:0; bottom:0; height:64px;
      display:flex; align-items:center; justify-content:space-around;
      background:var(--surface); border-top:0.5px solid var(--hairline);
      padding-bottom:env(safe-area-inset-bottom); }
    .tab { display:flex; flex-direction:column; align-items:center; gap:2px;
      text-decoration:none; color:var(--text-muted); font-size:11px; flex:1; }
    .tab--active { color:var(--accent); }
    .tab__icon { font-size:20px; }
    .tab--add { flex:0 0 auto; }
    .tab__plus { display:flex; align-items:center; justify-content:center;
      width:52px; height:52px; margin-top:-18px; border-radius:50%;
      background:var(--accent); color:var(--accent-text); font-size:30px; font-weight:400;
      box-shadow:0 4px 12px rgba(47,109,246,0.35); }
  `],
})
export class ShellComponent {}
