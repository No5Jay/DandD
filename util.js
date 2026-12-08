// Pseudo du Maître du Jeu : en se connectant avec ce pseudo, on arrive sur
// l'Antre du MJ et on peut lancer des dés en secret.
const DM_PSEUDO = 'tontonmolex';
function isGameMaster(pseudo) { return String(pseudo || '').trim().toLowerCase() === DM_PSEUDO; }

function uid() { return Math.random().toString(36).slice(2, 10) + Date.now().toString(36); }

function randInt(max) { return 1 + Math.floor(Math.random() * max); }

function rollDie(sides) { return randInt(sides); }

function rollNdX(n, sides) {
  const results = [];
  for (let i = 0; i < n; i++) results.push(rollDie(sides));
  return results;
}

function genCampaignCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

const LS = {
  get(key, fallback) {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { }
  }
};

function escapeHtml(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function nl2br(s) { return escapeHtml(s).replace(/\n/g, '<br>'); }

function toast(msg, kind = 'info') {
  const host = document.getElementById('toast-host');
  if (!host) return;
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = msg;
  host.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 400);
  }, 3800);
}

function el(tag, attrs = {}, children = []) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c === null || c === undefined) continue;
    e.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return e;
}

function colorForPseudo(pseudo) {
  let hash = 0;
  for (let i = 0; i < pseudo.length; i++) hash = pseudo.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  return `hsl(${hue}, 65%, 55%)`;
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// Fusion récursive imitant le merge d'objets imbriqués du backend distant,
// pour que le repli local (hors-ligne) se comporte de la même façon.
function deepMerge(target, patch) {
  for (const k of Object.keys(patch)) {
    const v = patch[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) {
      deepMerge(target[k], v);
    } else {
      target[k] = v;
    }
  }
  return target;
}

// Les races du SRD donnent la vitesse en pieds (25, 30). Le site affiche des
// mètres : 5 pieds = 1,5 m. Une valeur ≥ 15 est forcément en pieds.
function speedInMeters(v) {
  const n = Number(v) || 0;
  return n >= 15 ? Math.round(n / 5 * 1.5 * 10) / 10 : n;
}
function fmtMeters(v) { return String(speedInMeters(v)).replace('.', ',') + ' m'; }
