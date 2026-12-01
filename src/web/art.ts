/**
 * Drawn objects for hotspots. Each surface returns markup for the hotspot body;
 * parts that move carry a data-part attribute so the physics bindings in
 * main.ts can find them after every render. All vector, no image files.
 */
import type { Hotspot, Surface } from '../rules';

export interface Palette {
  wall: string;
  floor: string;
  trim: string;
  accent: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Surfaces with their own drawing; anything else gets the CSS-styled icon. */
export const DRAWN: ReadonlySet<Surface> = new Set<Surface>(['clock', 'keypad', 'cabinet', 'door', 'fusebox', 'vent', 'drawer', 'books']);

export function renderBody(h: Hotspot, open: boolean, pal: Palette): string {
  const icon = esc(h.icon ?? '◻');
  switch (h.surface) {
    case 'clock':
      return `
<svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid meet" class="art">
  <defs><radialGradient id="clk-${h.id}" cx="40%" cy="35%"><stop offset="0" stop-color="#fff9ea"/><stop offset="1" stop-color="#d9c9a8"/></radialGradient></defs>
  <rect x="26" y="78" width="48" height="58" rx="4" fill="${pal.trim}" stroke="#1a110a" stroke-width="1.5"/>
  <rect x="33" y="84" width="34" height="46" rx="2" fill="#120c07" opacity="0.85"/>
  <g data-part="pendulum" style="transform-origin: 50px 82px">
    <line x1="50" y1="82" x2="50" y2="118" stroke="#e9c77a" stroke-width="2"/>
    <circle cx="50" cy="122" r="7" fill="url(#clk-${h.id})" stroke="#8a6a2a" stroke-width="1.5"/>
  </g>
  <circle cx="50" cy="42" r="40" fill="${pal.trim}" stroke="#1a110a" stroke-width="2"/>
  <circle cx="50" cy="42" r="33" fill="url(#clk-${h.id})" stroke="#5a4320" stroke-width="1.5"/>
  ${Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    const r1 = i % 3 === 0 ? 25 : 28;
    return `<line x1="${50 + Math.sin(a) * r1}" y1="${42 - Math.cos(a) * r1}" x2="${50 + Math.sin(a) * 31}" y2="${42 - Math.cos(a) * 31}" stroke="#3b2a12" stroke-width="${i % 3 === 0 ? 2.2 : 1}"/>`;
  }).join('')}
  <line x1="50" y1="42" x2="50" y2="24" stroke="#1d1408" stroke-width="3.2" stroke-linecap="round"/>
  <line x1="50" y1="42" x2="74" y2="42" stroke="#1d1408" stroke-width="2.4" stroke-linecap="round"/>
  <circle cx="50" cy="42" r="2.6" fill="#1d1408"/>
</svg>`;
    case 'keypad':
      return `
<div class="box3d">
  <div class="box-base"></div>
  <div class="box-lid" data-part="lid"></div>
  <div class="box-face">
    <div class="keys">${Array.from({ length: 12 }, (_, i) => `<i>${i === 9 ? '*' : i === 10 ? '0' : i === 11 ? '#' : i + 1}</i>`).join('')}</div>
    <span class="box-led${open ? ' on' : ''}"></span>
  </div>
  <span class="box-inside">${icon}</span>
</div>`;
    case 'cabinet':
      return `
<div class="cab">
  <div class="cab-inside"><span>${open ? icon : ''}</span><i class="shelf-line"></i></div>
  <div class="cab-leaf" data-part="leaf"><span class="cab-handle"></span><span class="cab-label">${esc(h.label ?? h.name.replace(/cabinet/i, '').trim().slice(0, 1).toUpperCase())}</span></div>
</div>`;
    case 'door':
      return `
<div class="door">
  <div class="door-frame"></div>
  <div class="door-beyond"></div>
  <div class="door-leaf" data-part="leaf">
    <i class="panel top"></i><i class="panel bottom"></i>
    <span class="door-knob"></span>
    <span class="door-slots">${h.interactions.some((x) => x.kind === 'interact' && x.requires?.items?.length) ? '<b></b><b></b><b></b>' : ''}</span>
  </div>
</div>`;
    case 'fusebox':
      return `
<div class="fuse">
  <div class="fuse-door">
    <span class="fuse-row">${Array.from({ length: 6 }, (_, i) => `<i class="fuse-slot${i === 2 && !open ? ' empty' : ''}"></i>`).join('')}</span>
    <span class="fuse-lever" data-part="lever"></span>
    <span class="fuse-led${open ? ' on' : ''}"></span>
  </div>
</div>`;
    case 'vent':
      return `
<div class="vent">
  <div class="vent-duct">${open ? `<span>${icon}</span>` : ''}</div>
  <div class="vent-grille" data-part="grille">${Array.from({ length: 6 }, () => '<i></i>').join('')}<b class="screw tl"></b><b class="screw tr"></b><b class="screw bl"></b><b class="screw br"></b></div>
</div>`;
    case 'drawer':
      return `
<div class="drawer">
  <div class="drawer-slot"></div>
  <div class="drawer-tray" data-part="tray"><span class="drawer-felt">${icon}</span><span class="drawer-pull"></span></div>
</div>`;
    case 'books': {
      const colors = ['#b5443a', '#2f5f9e', '#3f8a4a', '#d9b43a', '#6a4b8b', '#8a5a33'];
      const spines = Array.from({ length: 9 }, (_, i) => {
        const c = colors[(i * 5) % colors.length]!;
        const hgt = 70 + ((i * 37) % 26);
        const wid = 9 + ((i * 13) % 6);
        return `<i class="spine" style="--c:${c};height:${hgt}%;width:${wid}%;--lean:${i === 4 ? '-7deg' : '0deg'}"></i>`;
      }).join('');
      return `<div class="books" data-part="shelfrow">${spines}<i class="plank"></i></div>`;
    }
    default:
      return `<span class="hotspot-icon">${icon}</span>`;
  }
}

/** Where the light is, in scene percent. Used for cast shadows and the lit light pool. */
export const LIGHT = { x: 50, y: 8 };

/** Shadow offset (px) for an object centred at (cx, cy) percent, cast away from the light. */
export function shadowFor(cx: number, cy: number): { dx: number; dy: number } {
  const dx = ((cx - LIGHT.x) / 50) * 9;
  const dy = 4 + ((cy - LIGHT.y) / 92) * 12;
  return { dx, dy };
}

// ---------------------------------------------------------------------------
// Scenery. Nothing here is clickable; it sits on its own layer behind the objects.

import type { Decor } from '../rules';

export function renderDecor(d: Decor, pal: Palette): string {
  switch (d.kind) {
    case 'window':
      return `<div class="decor window">
  <div class="pane"><div class="sky"><i class="moon"></i><i class="cloud c1"></i><i class="cloud c2"></i></div><div class="rain"></div><div class="rain r2"></div><div class="mullion v"></div><div class="mullion h"></div><div class="glass"></div></div>
  <div class="curtain left"></div><div class="curtain right"></div><div class="rod"></div><div class="sill"></div>
</div>`;
    case 'candelabra':
      return `<div class="decor candelabra">
  ${[0, 1, 2].map((i) => `<div class="candle c${i}"><i class="flame"></i><i class="wax"></i></div>`).join('')}
  <div class="arm"></div><div class="stem"></div><div class="foot"></div><div class="glow"></div>
</div>`;
    case 'fireplace':
      return `<div class="decor fireplace">
  <div class="mantel"></div><div class="surround"></div>
  <div class="hearth"><div class="embers"></div><i class="log l1"></i><i class="log l2"></i><i class="fl f1"></i><i class="fl f2"></i><i class="fl f3"></i><div class="sparks"></div></div>
  <div class="guard"></div><div class="fireglow"></div>
</div>`;
    case 'cobweb':
      return `<svg class="decor cobweb" viewBox="0 0 100 100" preserveAspectRatio="none">
  ${[12, 26, 42, 60, 80].map((r) => `<path d="M0 ${r} Q ${r * 0.55} ${r * 0.55} ${r} 0" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="0.8"/>`).join('')}
  ${[0, 18, 36, 54, 72, 90].map((a) => { const t = (a * Math.PI) / 180; return `<line x1="0" y1="0" x2="${Math.cos(t) * 100}" y2="${Math.sin(t) * 100}" stroke="rgba(255,255,255,0.3)" stroke-width="0.7"/>`; }).join('')}
</svg>`;
    case 'portrait':
      return `<div class="decor portrait"><div class="oval"><i class="head"></i><i class="shoulders"></i></div></div>`;
    case 'bulb':
      return `<div class="decor bulb-rig"><div class="bulb-swing" data-part="bulb"><i class="cord"></i><i class="socket"></i><i class="bulb"></i><i class="bulb-glow"></i></div></div>`;
    case 'pipes':
      return `<div class="decor pipes"><i class="pipe p1"></i><i class="pipe p2"></i><i class="joint j1"></i><i class="joint j2"></i><i class="joint j3"></i><i class="valve"></i><div class="steam"><b></b><b></b><b></b></div></div>`;
    case 'fan':
      return `<div class="decor fan"><div class="cage"></div><div class="blades"><i></i><i></i><i></i></div><div class="hub"></div></div>`;
    case 'crates':
      return `<div class="decor crates"><div class="crate a"></div><div class="crate b"></div><div class="crate c"></div></div>`;
    case 'stain':
      return `<div class="decor stain"></div>`;
    case 'shelf-clutter':
      return `<div class="decor clutter"><i class="jar"></i><i class="tin"></i><i class="jar small"></i><i class="bottle"></i><i class="plank"></i></div>`;
  }
  return '';
}

export function wallpaperFor(kind: string | undefined, pal: Palette): string {
  const w = encodeURIComponent(pal.wall);
  switch (kind) {
    case 'damask':
      // A repeating fleur motif, drawn once, tiled by CSS.
      return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='80' height='96' viewBox='0 0 80 96'><rect width='80' height='96' fill='${w}'/><g fill='none' stroke='rgba(255,230,180,0.16)' stroke-width='1.4'><path d='M40 8c-10 14-10 26 0 40c10-14 10-26 0-40z'/><path d='M40 48c-14 0-22 8-22 20c12 0 20-6 22-20c2 14 10 20 22 20c0-12-8-20-22-20z'/><circle cx='40' cy='78' r='4'/><path d='M0 0c6 4 10 10 10 16M80 0c-6 4-10 10-10 16M0 96c6-4 10-10 10-16M80 96c-6-4-10-10-10-16'/></g></svg>")`;
    case 'concrete':
      return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><rect width='120' height='120' fill='${w}'/><g fill='rgba(0,0,0,0.12)'><circle cx='14' cy='22' r='1.6'/><circle cx='70' cy='9' r='1.1'/><circle cx='98' cy='48' r='2'/><circle cx='40' cy='80' r='1.3'/><circle cx='86' cy='104' r='1.7'/><circle cx='20' cy='106' r='1'/></g><g stroke='rgba(255,255,255,0.05)' stroke-width='1'><path d='M0 60h120M60 0v120'/></g><path d='M30 30l12 26M78 70l-8 18' stroke='rgba(0,0,0,0.18)' stroke-width='0.8' fill='none'/></svg>")`;
    case 'brick':
      return `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='96' height='48'><rect width='96' height='48' fill='%235a3a2e'/><g fill='${w}'><rect x='1' y='1' width='46' height='22' rx='1'/><rect x='49' y='1' width='46' height='22' rx='1'/><rect x='-23' y='25' width='46' height='22' rx='1'/><rect x='25' y='25' width='46' height='22' rx='1'/><rect x='73' y='25' width='46' height='22' rx='1'/></g></svg>")`;
    default:
      return '';
  }
}
