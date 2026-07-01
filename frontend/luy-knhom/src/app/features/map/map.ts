import { Component, OnInit, ElementRef, ViewChild, inject, signal } from '@angular/core';
import { ApiService } from '../../core/api.service';
import { TransactionDto } from '../../core/models';
import * as L from 'leaflet';
import { formatMinor } from '../../core/money';

interface TopPlace { name: string; total: number; currency: string; count: number; }

@Component({
  selector: 'app-map',
  standalone: true,
  template: `
    <header class="app-bar">
      <h1 class="app-bar__title">ផែនទីចំណាយ</h1>
      <div class="range">
        <button [class.range__on]="months() === 1" (click)="setRange(1)">១ខែ</button>
        <button [class.range__on]="months() === 3" (click)="setRange(3)">៣ខែ</button>
        <button [class.range__on]="months() === 0" (click)="setRange(0)">ទាំងអស់</button>
      </div>
    </header>
    <div class="map-container">
      <div #map id="map"></div>

      @if (!loading() && count() === 0) {
        <div class="overlay-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="40" height="40"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
          <p>មិនទាន់មានប្រតិបត្តិការដែលមានទីតាំងទេ</p>
          <span>បើកទីតាំងនៅពេលបញ្ចូលប្រតិបត្តិការ ដើម្បីមើលវានៅទីនេះ។</span>
        </div>
      }

      @if (topPlaces().length > 0) {
        <div class="places" [class.places--open]="placesOpen()">
          <button class="places__handle" (click)="placesOpen.set(!placesOpen())">
            កន្លែងចំណាយច្រើន
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16" [style.transform]="placesOpen() ? 'rotate(180deg)' : ''"><polyline points="18 15 12 9 6 15"/></svg>
          </button>
          @if (placesOpen()) {
            <div class="places__list">
              @for (p of topPlaces(); track p.name) {
                <div class="places__row">
                  <span class="places__name">{{ p.name }}</span>
                  <span class="places__amt">{{ fmt(p.total, p.currency) }}<small> · {{ p.count }}</small></span>
                </div>
              }
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: flex; flex-direction: column; height: 100%; width: 100%; }
    .app-bar { display:flex; align-items:center; justify-content:space-between; }
    .range { display:flex; gap:4px; background:var(--bg); padding:3px; border-radius:var(--radius-md); }
    .range button { border:none; background:none; font-size:12px; font-weight:500; color:var(--text-muted); padding:5px 9px; border-radius:var(--radius-sm); cursor:pointer; }
    .range__on { background:var(--surface); color:var(--text); box-shadow:0 1px 2px rgba(0,0,0,.06); }
    .map-container { flex: 1; position: relative; width: 100%; height: 100%; }
    #map { position: absolute; top: 0; bottom: 0; left: 0; right: 0; width: 100%; height: 100%; z-index: 1; }
    .leaflet-popup-content-wrapper { border-radius: var(--radius-md); font-family: var(--font-app); }

    .overlay-empty { position:absolute; inset:0; z-index:2; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:6px; text-align:center; color:var(--text-muted); background:rgba(255,255,255,0.82); padding:var(--space-5); }
    .overlay-empty p { font-size:15px; font-weight:600; color:var(--text); margin:6px 0 0; }
    .overlay-empty span { font-size:12.5px; max-width:260px; }

    .places { position:absolute; left:var(--space-3); right:var(--space-3); bottom:var(--space-3); z-index:3; background:var(--surface); border:0.5px solid var(--hairline); border-radius:var(--radius-lg); box-shadow:0 4px 16px rgba(0,0,0,.12); overflow:hidden; transition:box-shadow .2s ease; }
    .places--open { box-shadow:0 8px 28px rgba(0,0,0,.18); }
    .places__handle { width:100%; display:flex; align-items:center; justify-content:space-between; background:none; border:none; padding:var(--space-3) var(--space-4); font-size:13px; font-weight:600; color:var(--text); cursor:pointer; }
    .places__handle svg { transition:transform .2s ease; }
    .places__list { max-height:calc(var(--app-height) * 0.4); overflow-y:auto; padding:0 var(--space-4) var(--space-3); }
    .places__row { display:flex; justify-content:space-between; align-items:center; padding:var(--space-2) 0; border-top:0.5px solid var(--hairline); }
    .places__name { font-size:13px; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .places__amt { font-size:13px; font-weight:600; font-variant-numeric:tabular-nums; color:var(--danger); flex-shrink:0; margin-left:var(--space-3); }
    .places__amt small { color:var(--text-muted); font-weight:400; }
  `]
})
export class MapComponent implements OnInit {
  @ViewChild('map', { static: true }) mapElement!: ElementRef;
  private api = inject(ApiService);
  private map!: L.Map;
  private markerLayer = L.featureGroup();

  protected months = signal(1);
  protected loading = signal(true);
  protected count = signal(0);
  protected topPlaces = signal<TopPlace[]>([]);
  protected placesOpen = signal(false);

  ngOnInit() {
    this.initMap();
    this.loadData();
  }

  fmt(minor: number, currency: string) { return formatMinor(minor, currency as any); }

  setRange(m: number) {
    if (this.months() === m) return;
    this.months.set(m);
    this.loadData();
  }

  private initMap() {
    this.map = L.map(this.mapElement.nativeElement).setView([11.5564, 104.9282], 12);
    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      subdomains: 'abcd',
      maxZoom: 20
    }).addTo(this.map);
    this.markerLayer.addTo(this.map);
  }

  private loadData() {
    this.loading.set(true);
    this.api.transactionLocations(this.months()).subscribe({
      next: (txs) => this.render(txs),
      error: () => this.loading.set(false),
    });
  }

  private render(txs: TransactionDto[]) {
    this.markerLayer.clearLayers();
    const withGeo = txs.filter(t => t.latitude != null && t.longitude != null);
    this.count.set(withGeo.length);

    withGeo.forEach(t => {
      const icon = L.divIcon({
        className: 'custom-pin',
        html: `<div style="background: ${t.type === 'Expense' ? 'var(--danger)' : 'var(--success)'}; width: 12px; height: 12px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 4px rgba(0,0,0,0.3);"></div>`,
        iconSize: [16, 16],
        iconAnchor: [8, 8]
      });

      const money = formatMinor(t.amount.amountMinor, t.amount.currency);
      const place = t.placeName ? `<div style="color: var(--text-muted); font-size: 12px;">${t.placeName}</div>` : '';
      const popupHtml = `
        <div style="text-align: center;">
          <div style="font-weight: 600; font-size: 15px; margin-bottom: 2px;">${t.categoryNameKh ?? t.note ?? 'ផ្សេងៗ'}</div>
          ${place}
          <div style="color: ${t.type === 'Expense' ? 'var(--danger)' : 'var(--success)'}; font-weight: 700; font-size: 16px; margin-top: 2px;">${money}</div>
          <div style="color: var(--text-muted); font-size: 12px; margin-top: 4px;">${new Date(t.occurredAt).toLocaleDateString()}</div>
        </div>
      `;

      L.marker([t.latitude!, t.longitude!], { icon })
        .addTo(this.markerLayer)
        .bindPopup(popupHtml);
    });

    if (withGeo.length > 0) {
      this.map.fitBounds(this.markerLayer.getBounds(), { padding: [50, 50] });
    }

    this.computeTopPlaces(withGeo);
    this.loading.set(false);
  }

  /** Group expenses by place name (per currency) and rank by total spent. */
  private computeTopPlaces(txs: TransactionDto[]) {
    const map = new Map<string, TopPlace>();
    for (const t of txs) {
      if (t.type !== 'Expense' || !t.placeName) continue;
      const key = `${t.placeName}|${t.amount.currency}`;
      const existing = map.get(key);
      if (existing) { existing.total += t.amount.amountMinor; existing.count++; }
      else map.set(key, { name: t.placeName, currency: t.amount.currency, total: t.amount.amountMinor, count: 1 });
    }
    this.topPlaces.set([...map.values()].sort((a, b) => b.total - a.total).slice(0, 8));
  }
}
