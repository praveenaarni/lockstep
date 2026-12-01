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
  <div class="cab-leaf" data-part="leaf"><span class="cab-handle"></span><span class="cab-label">${esc(h.name.replace(/cabinet/i, '').trim().slice(0, 1).toUpperCase())}</span></div>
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
