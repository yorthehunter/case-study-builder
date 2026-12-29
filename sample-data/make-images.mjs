// Generates the synthetic sample images (phone-screen illustrations).
// Run: node sample-data/make-images.mjs
// Everything here is invented; no real product or employer content.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), 'images');
mkdirSync(out, { recursive: true });

const FONT = "system-ui, -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const C = {
  bg: '#e4e4d8',
  phone: '#ffffff',
  edge: '#d3d2d3',
  ink: '#2e2724',
  mute: '#6f6560',
  line: '#ebeced',
  accent: '#0f766e',
  accentSoft: '#d6e8e2',
  warn: '#8a4b12',
  warnSoft: '#f1e2cc',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const text = (x, y, s, { size = 22, weight = 400, fill = C.ink, anchor = 'start' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(s)}</text>`;
const rect = (x, y, w, h, fill, r = 12, stroke) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="2"` : ''}/>`;

function phone(x, y, w, h, body) {
  return `
  <g>
    ${rect(x, y, w, h, C.phone, 44, C.edge)}
    ${rect(x + w / 2 - 50, y + 16, 100, 8, C.line, 4)}
    <g transform="translate(${x},${y})">${body}</g>
  </g>`;
}

function svg(w, h, inner, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(label)}">
  <rect width="${w}" height="${h}" fill="${C.bg}"/>
  ${inner}
</svg>
`;
}

// A reusable screen body: header, title, rows, and a button.
function screen(w, { heading, sub, rows, cta, ctaFill = C.accent, selected = -1, note }) {
  let s = text(32, 84, heading, { size: 28, weight: 700 });
  if (sub) s += text(32, 116, sub, { size: 18, fill: C.mute });
  let y = 150;
  rows.forEach((r, i) => {
    const on = i === selected;
    s += rect(24, y, w - 48, 72, on ? C.accentSoft : '#f6f6f2', 16, on ? C.accent : C.line);
    s += text(48, y + 32, r[0], { size: 20, weight: 600 });
    if (r[1]) s += text(48, y + 56, r[1], { size: 16, fill: C.mute });
    if (on) s += `<circle cx="${w - 56}" cy="${y + 36}" r="11" fill="${C.accent}"/>`;
    y += 88;
  });
  if (note) {
    s += rect(24, y + 4, w - 48, 64, C.warnSoft, 14);
    s += text(44, y + 42, note, { size: 17, fill: C.warn, weight: 600 });
  }
  return { body: s, bottom: y };
}

function singlePhone(file, label, spec, W = 1200, H = 900) {
  const pw = 380;
  const ph = 760;
  const px = (W - pw) / 2;
  const py = (H - ph) / 2;
  const { body } = screen(pw, spec);
  const cta = `${rect(24, ph - 96, pw - 48, 60, spec.ctaFill ?? C.accent, 30)}${text(pw / 2, ph - 58, spec.cta, { size: 20, weight: 700, fill: '#fff', anchor: 'middle' })}`;
  writeFileSync(join(out, file), svg(W, H, phone(px, py, pw, ph, body + cta), label));
}

// ---- Before / after confirmation screens
singlePhone('before.svg', 'Original confirmation screen: appointment details and a single Done button', {
  heading: 'Booked',
  sub: 'Dr. Okafor · Tue 14 Oct · 9:40',
  rows: [
    ['Dr. Okafor', 'Family medicine · Riverside clinic'],
    ['Tue 14 Oct, 9:40', 'Check in 10 minutes early'],
  ],
  cta: 'Done',
  ctaFill: '#5b4e49',
});

singlePhone('after.svg', 'New confirmation screen: appointment details, a reminder choice, and a reschedule note', {
  heading: 'You’re booked',
  sub: 'Tue 14 Oct · 9:40 · Dr. Okafor',
  rows: [
    ['Text me the day before', 'Most popular'],
    ['Text me 2 hours before', ''],
    ['Both', ''],
  ],
  selected: 0,
  note: 'Reply 1 to reschedule',
  cta: 'Confirm reminders',
});

// ---- Gallery: four flow screens
const flow = [
  ['flow-1.svg', 'Pick a time screen showing available slots', { heading: 'Pick a time', sub: 'Dr. Okafor · Riverside', rows: [['Tue 14 Oct', '9:40 · 10:20 · 11:00'], ['Wed 15 Oct', '8:20 · 13:40'], ['Thu 16 Oct', '9:00 · 15:20']], selected: 0, cta: 'Continue' }],
  ['flow-2.svg', 'Choose reminders screen with three presets', { heading: 'Remind me', sub: 'How should we nudge you?', rows: [['Text the day before', ''], ['Text 2 hours before', ''], ['Both', '']], selected: 0, cta: 'Continue' }],
  ['flow-3.svg', 'Confirmation screen listing the appointment and chosen reminder', { heading: 'You’re booked', sub: 'Tue 14 Oct · 9:40', rows: [['Dr. Okafor', 'Riverside clinic'], ['Reminder', 'Text the day before']], cta: 'Add to calendar' }],
  ['flow-4.svg', 'Reminder message with a one-tap reschedule option', { heading: 'Tomorrow, 9:40', sub: 'Marlow Health reminder', rows: [['Reply 1 to confirm', ''], ['Reply 2 to reschedule', 'See new times in one tap']], selected: 1, cta: 'Reschedule' }],
];
for (const [f, l, spec] of flow) singlePhone(f, l, spec, 1200, 900);

// ---- Cover: an abstract band of hills and a calendar grid. Purely decorative,
// with nothing important near the edges, because the page crops them.
{
  const W = 1500;
  const H = 600;
  let s = '';
  // A calm sun behind the hills.
  s += `<circle cx="${W / 2 + 190}" cy="250" r="120" fill="${C.warnSoft}"/>`;
  // A faint month of appointment slots, a few of them filled.
  const filled = new Set([9, 17, 24]);
  for (let i = 0; i < 35; i++) {
    const x = 540 + (i % 7) * 46;
    const y = 150 + Math.floor(i / 7) * 46;
    s += rect(x, y, 34, 34, filled.has(i) ? C.accent : C.phone, 9);
  }
  // Three layers of hills, darker toward the front.
  s += `<path d="M0 400 C 260 320, 520 440, 800 385 S 1280 310, ${W} 370 V ${H} H 0 Z" fill="${C.accentSoft}"/>`;
  s += `<path d="M0 450 C 300 380, 600 500, 920 430 S 1340 390, ${W} 440 V ${H} H 0 Z" fill="#7fb3a8"/>`;
  s += `<path d="M0 500 C 340 440, 700 550, 1060 480 S 1400 480, ${W} 500 V ${H} H 0 Z" fill="${C.accent}"/>`;
  writeFileSync(join(out, 'cover.svg'), svg(W, H, s, 'Soft hills under a sun, with a small calendar grid'));
}

// ---- Hero: two phones
{
  const W = 1600;
  const H = 1000;
  const pw = 380;
  const ph = 800;
  const a = screen(pw, { heading: 'Remind me', sub: 'How should we nudge you?', rows: [['Text the day before', 'Most popular'], ['Text 2 hours before', ''], ['Both', '']], selected: 0 });
  const b = screen(pw, { heading: 'You’re booked', sub: 'Tue 14 Oct · 9:40', rows: [['Dr. Okafor', 'Riverside clinic'], ['Reminder', 'Text the day before']], note: 'Reply 1 to reschedule' });
  const btn = (label) => `${rect(24, ph - 96, pw - 48, 60, C.accent, 30)}${text(pw / 2, ph - 58, label, { size: 20, weight: 700, fill: '#fff', anchor: 'middle' })}`;
  const inner =
    phone(W / 2 - pw - 40, (H - ph) / 2, pw, ph, a.body + btn('Continue')) +
    phone(W / 2 + 40, (H - ph) / 2, pw, ph, b.body + btn('Add to calendar'));
  writeFileSync(join(out, 'hero.svg'), svg(W, H, inner, 'Two phone screens from the redesigned flow'));
}

// ---- Research: journey map with drop-off
{
  const W = 1600;
  const H = 900;
  const stages = [
    ['Books', 100],
    ['Gets reminder', 96],
    ['Can’t attend', 38],
    ['Tries to change', 21],
    ['Attends or no-show', 14],
  ];
  let s = text(80, 96, 'Where booked visits were lost', { size: 36, weight: 700 });
  s += text(80, 138, 'Share of patients still on track at each stage (synthetic data)', { size: 22, fill: C.mute });
  const base = 700;
  const maxH = 440;
  const gap = 56;
  const bw = (W - 160 - gap * (stages.length - 1)) / stages.length;
  stages.forEach(([label, v], i) => {
    const h = (maxH * v) / 100;
    const x = 80 + i * (bw + gap);
    const hot = i === 3;
    s += rect(x, base - h, bw, h, hot ? C.warn : C.accent, 14);
    s += text(x + bw / 2, base - h - 16, `${v}%`, { size: 30, weight: 700, anchor: 'middle', fill: hot ? C.warn : C.ink });
    s += text(x + bw / 2, base + 40, label, { size: 22, anchor: 'middle', fill: C.mute });
  });
  s += rect(1020, 180, 500, 96, C.warnSoft, 16);
  s += text(1046, 222, 'Most missed visits: patients who knew', { size: 21, weight: 600, fill: C.warn });
  s += text(1046, 252, 'they couldn’t come and had no easy way to change.', { size: 21, weight: 600, fill: C.warn });
  writeFileSync(join(out, 'research-journey.svg'), svg(W, H, s, 'Bar chart of patients still on track at each stage of the booking journey, dropping sharply at trying to change the booking'));
}

console.log('Wrote sample images to', out);
