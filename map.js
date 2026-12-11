// Carte de combat : grille partagée, décors posables par le MJ, jetons
// de personnages/monstres déplaçables par glisser — synchronisée en direct.

const PROP_TYPES = {
  tree: { label: 'Arbre', svg: '<svg viewBox="0 0 24 24"><rect x="10" y="13" width="4" height="9" fill="#7a5230"/><circle cx="12" cy="9" r="8" fill="#3f7d4a"/></svg>' },
  bush: { label: 'Buisson', svg: '<svg viewBox="0 0 24 24"><ellipse cx="8" cy="16" rx="6" ry="5" fill="#4a8a52"/><ellipse cx="16" cy="16" rx="6" ry="5" fill="#3f7d4a"/><ellipse cx="12" cy="12" rx="7" ry="6" fill="#549a5c"/></svg>' },
  house: { label: 'Maison', svg: '<svg viewBox="0 0 24 24"><rect x="4" y="12" width="16" height="10" fill="#8a6d47"/><polygon points="2,12 12,3 22,12" fill="#a8402f"/><rect x="10" y="16" width="4" height="6" fill="#4a3722"/></svg>' },
  rock: { label: 'Rocher', svg: '<svg viewBox="0 0 24 24"><polygon points="4,20 3,13 8,7 16,6 21,12 20,20" fill="#8a8578"/><polygon points="8,7 16,6 14,12 8,13" fill="#a5a094"/></svg>' },
  table: { label: 'Table', svg: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="4" fill="#8a6d47"/><rect x="5" y="12" width="2" height="8" fill="#6b5233"/><rect x="17" y="12" width="2" height="8" fill="#6b5233"/></svg>' },
  chair: { label: 'Chaise', svg: '<svg viewBox="0 0 24 24"><rect x="6" y="4" width="10" height="3" fill="#8a6d47"/><rect x="6" y="7" width="10" height="6" fill="#a5825a"/><rect x="6" y="13" width="2" height="7" fill="#6b5233"/><rect x="14" y="13" width="2" height="7" fill="#6b5233"/></svg>' },
  door: { label: 'Porte', svg: '<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="19" rx="1" fill="#6b4a2f"/><circle cx="15" cy="13" r="1.3" fill="#d3a94e"/></svg>' },
  wall: { label: 'Mur', svg: '<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="#6d6a63"/><g stroke="#4d4a44" stroke-width="1"><path d="M0 6H24M0 12H24M0 18H24"/><path d="M6 0V6M18 6V12M6 12V18M18 18V24"/></g></svg>' },
  water: { label: 'Eau', svg: '<svg viewBox="0 0 24 24"><rect width="24" height="24" fill="#2f6f8a"/><path d="M0 8 Q6 5 12 8 T24 8" stroke="#6fb3cf" fill="none" stroke-width="1.5"/><path d="M0 15 Q6 12 12 15 T24 15" stroke="#6fb3cf" fill="none" stroke-width="1.5"/></svg>' },
  campfire: { label: 'Feu de camp', svg: '<svg viewBox="0 0 24 24"><rect x="4" y="18" width="16" height="2" fill="#6b4a2f"/><path d="M8 18 L16 18 L12 12 Z" fill="#6b4a2f"/><path d="M12 16 C10 13 10 10 12 6 C14 10 15 13 12 16 Z" fill="#e0742f"/><path d="M12 15 C11 13 11 11 12 9 C13 11 13 13 12 15 Z" fill="#f2c14e"/></svg>' },
  chest: { label: 'Coffre', svg: '<svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="9" rx="1" fill="#7a5230"/><path d="M3 11 Q12 4 21 11" fill="#8a6238"/><rect x="10.5" y="10" width="3" height="4" fill="#d3a94e"/></svg>' }
};

const BattleMap = {
  code: null, map: null, unsub: null,
  armedProp: null, eraseMode: false,
  cellSize: LS.get('map_cell', 42),
  isDM: false,

  mount(root, code, isDM, charList) {
    this.root = root;
    this.code = code;
    this.isDM = isDM;
    this.armedProp = null;
    this.eraseMode = false;
    if (this.unsub) this.unsub();
    Backend.ensureMap(code).then(() => {
      this.unsub = Backend.subscribeMap(code, m => {
        this.map = m;
        this.ensurePcTokens(charList);
        this.render();
      });
    });
  },

  // Le mode hors-ligne (repli local) n'a pas de mise à jour en direct :
  // on rafraîchit nous-mêmes après chaque écriture dans ce mode.
  async refreshIfLocal() {
    if (Backend.mode !== 'local') return;
    this.map = await Backend.getMap(this.code);
    this.render();
  },

  destroy() {
    if (this.unsub) this.unsub();
    this.unsub = null;
    this.map = null;
  },

  async ensurePcTokens(charList) {
    if (!this.map) return;
    const patch = {};
    let i = 0;
    for (const c of (charList || [])) {
      if (!this.map.tokens || !this.map.tokens[c.id]) {
        patch[c.id] = {
          kind: 'pc', characterId: c.id, owner: c.owner,
          label: c.name.slice(0, 2).toUpperCase(), color: colorForPseudo(c.owner),
          x: i % this.map.cols, y: 0
        };
      }
      i++;
    }
    if (Object.keys(patch).length) {
      await Backend.patchMap(this.code, { tokens: patch });
      await this.refreshIfLocal();
    }
  },

  render() {
    if (!this.root || !this.map) return;
    const old = this.root.querySelector('.map-stage-wrap');
    const scroll = old ? [old.scrollLeft, old.scrollTop] : null;
    this.root.innerHTML = '';
    const wrap = el('div', { class: 'battlemap' });

    if (this.isDM) {
      const palette = el('div', { class: 'map-palette' });
      for (const [type, def] of Object.entries(PROP_TYPES)) {
        const btn = el('button', { class: 'map-prop-btn' + (this.armedProp === type ? ' active' : ''), title: def.label, html: def.svg });
        btn.addEventListener('click', () => { this.armedProp = this.armedProp === type ? null : type; this.eraseMode = false; this.render(); });
        palette.appendChild(btn);
      }
      const eraseBtn = el('button', { class: 'map-prop-btn erase' + (this.eraseMode ? ' active' : ''), title: 'Supprimer un décor' }, '✕');
      eraseBtn.addEventListener('click', () => { this.eraseMode = !this.eraseMode; this.armedProp = null; this.render(); });
      palette.appendChild(eraseBtn);
      wrap.appendChild(palette);
      wrap.appendChild(el('div', { class: 'map-toolbar-actions' }, [
        el('button', { class: 'btn small btn-primary', onclick: () => this.openSettings() }, '🖼 Image et grille'),
        el('button', { class: 'btn small', onclick: () => this.addMonster() }, '+ Monstre / PNJ'),
        el('button', { class: 'btn small btn-danger', onclick: () => this.confirmClear() }, 'Effacer la carte'),
        el('span', { class: 'muted map-hint' }, this.armedProp ? `Clique sur la carte pour poser : ${PROP_TYPES[this.armedProp].label}` : (this.eraseMode ? 'Clique sur un décor pour le retirer' : ''))
      ]));
    }

    wrap.appendChild(el('div', { class: 'map-zoom' }, [
      el('span', { class: 'muted' }, 'Zoom'),
      el('button', { class: 'icon-btn', title: 'Réduire', onclick: () => this.zoom(-8) }, '−'),
      el('button', { class: 'icon-btn', title: 'Agrandir', onclick: () => this.zoom(8) }, '+')
    ]));

    const stageWrap = el('div', { class: 'map-stage-wrap' });
    const stage = el('div', {
      class: 'map-stage' + (this.map.bg ? ' has-bg' : '') + (this.map.showGrid === false ? ' no-grid' : ''),
      style: `width:${this.map.cols * this.cellSize}px; height:${this.map.rows * this.cellSize}px; background-size:${this.cellSize}px ${this.cellSize}px;`
    });
    stage.addEventListener('click', (e) => this.onStageClick(e, stage));
    this.addBackground(stage);
    // Après un changement de grille, rien ne reste coincé hors de la carte
    const at = p => ({ x: Math.min(p.x, this.map.cols - 1) * this.cellSize, y: Math.min(p.y, this.map.rows - 1) * this.cellSize });

    for (const [id, p] of Object.entries(this.map.props || {})) {
      const propEl = el('div', {
        class: 'map-prop', title: PROP_TYPES[p.type] ? PROP_TYPES[p.type].label : p.type,
        style: `left:${at(p).x}px; top:${at(p).y}px; width:${this.cellSize}px; height:${this.cellSize}px;`,
        html: PROP_TYPES[p.type] ? PROP_TYPES[p.type].svg : ''
      });
      propEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.isDM && this.eraseMode) Backend.removeMapItem(this.code, 'props', id).then(() => this.refreshIfLocal());
      });
      stage.appendChild(propEl);
    }

    for (const [id, t] of Object.entries(this.map.tokens || {})) {
      // Monstre caché par le MJ dans l'ordre d'initiative : invisible pour les joueurs
      const initEntry = Initiative.data && Initiative.data.entries[id];
      if (!this.isDM && initEntry && initEntry.hidden) continue;
      const canMove = this.isDM || t.owner === AppState.pseudo;
      const char = t.kind === 'pc' ? (AppState.charList || []).find(c => c.id === t.characterId) : null;
      const tokenEl = el('div', {
        class: 'map-token' + (t.kind === 'pc' ? ' pc' : ' npc') + (canMove ? ' movable' : ''),
        style: `left:${at(t).x}px; top:${at(t).y}px; width:${this.cellSize - 6}px; height:${this.cellSize - 6}px; background:${t.color || '#888'};`,
        title: (char ? char.name : t.name) || ''
      });
      tokenEl.appendChild(el('span', {}, t.label || '?'));
      if (t.kind === 'pc') {
        if (char) {
          const pct = char.hp.max ? char.hp.current / char.hp.max : 1;
          const hpColor = pct > 0.5 ? 'var(--green)' : pct > 0.2 ? '#d9a441' : 'var(--red-bright)';
          tokenEl.style.boxShadow = `0 0 0 3px ${hpColor}`;
        }
      }
      tokenEl.addEventListener('click', e => {
        e.stopPropagation();
        // Un joueur clique sur un monstre de l'initiative : menu d'attaque
        if (!this.isDM && t.kind === 'npc' && initEntry) Initiative.attackDialog(id);
      });
      if (!this.isDM && t.kind === 'npc' && initEntry && !Initiative.isDown(initEntry)) tokenEl.classList.add('attackable');
      if (canMove) this.wireDrag(tokenEl, id);
      if (this.isDM && t.kind === 'npc') {
        tokenEl.appendChild(el('span', { class: 'token-del', onclick: (e) => { e.stopPropagation(); Backend.removeMapItem(this.code, 'tokens', id).then(() => this.refreshIfLocal()); } }, '✕'));
      }
      stage.appendChild(tokenEl);
    }

    stageWrap.appendChild(stage);
    wrap.appendChild(stageWrap);
    this.root.appendChild(wrap);
    if (scroll) { stageWrap.scrollLeft = scroll[0]; stageWrap.scrollTop = scroll[1]; }
  },

  zoom(delta) {
    this.cellSize = Math.max(18, Math.min(90, this.cellSize + delta));
    LS.set('map_cell', this.cellSize);
    this.render();
  },

  // L'image est gardée d'un affichage à l'autre : pas de clignotement quand un pion bouge
  addBackground(stage) {
    const bg = this.map.bg;
    if (!bg) { this.bgImg = null; return; }
    if (!this.bgImg || this.bgImg.dataset.fid !== bg.id) {
      const img = this.bgImg = el('img', { class: 'map-bg', alt: 'Carte', draggable: 'false' });
      img.dataset.fid = bg.id;
      Files.url(bg).then(src => { img.src = src; }).catch(e => { console.error(e); toast("L'image de la carte n'a pas pu être chargée.", 'warn'); });
    }
    stage.appendChild(this.bgImg);
    stage.appendChild(el('div', { class: 'map-grid', style: `background-size:${this.cellSize}px ${this.cellSize}px;` }));
  },

  // Fenêtre du MJ : image de fond, nombre de cases, quadrillage
  openSettings() {
    const m = this.map;
    const overlay = Sheet.modal('🖼 Image et grille de la carte', body => {
      body.appendChild(el('p', { class: 'muted' }, 'Choisis une image de carte (JPG ou PNG) : elle remplace le fond vert pour tous les joueurs. Les décors et les pions se posent par-dessus.'));
      let ratio = m.bg && m.bg.w ? m.bg.h / m.bg.w : null;
      const cols = el('input', { type: 'number', min: '4', max: '60', value: String(m.cols) });
      const rows = el('input', { type: 'number', min: '4', max: '60', value: String(m.rows) });
      const rowsLabel = el('label', {}, ['Nombre de cases en hauteur', rows]);
      const hint = el('p', { class: 'muted' }, "La hauteur est calculée toute seule pour ne pas déformer l'image. Si ta carte a déjà des cases dessinées, compte celles de la largeur et mets ce nombre.");
      const num = (i, d) => Math.max(4, Math.min(60, parseInt(i.value) || d));
      const refresh = () => { rowsLabel.classList.toggle('hidden', !!ratio); hint.classList.toggle('hidden', !ratio); };
      const pick = Files.picker(m.bg, { kind: 'map', imagesOnly: true, onPick: async f => {
        ratio = null;
        if (f) {
          const u = URL.createObjectURL(f);
          try { const img = await Files.loadImage(u); ratio = img.naturalHeight / img.naturalWidth; if (!m.bg) cols.value = '24'; }
          catch (e) { toast(e.message, 'warn'); }
          URL.revokeObjectURL(u);
        }
        refresh();
      } });
      const grid = el('input', { type: 'checkbox' });
      grid.checked = m.showGrid !== false;
      body.appendChild(pick.root);
      body.appendChild(el('label', {}, ['Nombre de cases en largeur', cols]));
      body.appendChild(rowsLabel);
      body.appendChild(hint);
      body.appendChild(el('label', { class: 'check-line' }, [grid, ' Afficher le quadrillage']));
      refresh();
      const btn = el('button', { class: 'btn btn-primary', onclick: () => Files.busy(btn, async () => {
        const bg = await pick.commit();
        const c = num(cols, m.cols);
        const r = bg && bg.w ? Math.max(1, Math.round(c * bg.h / bg.w)) : num(rows, m.rows);
        await Backend.updateMapSettings(this.code, { bg: bg || null, cols: c, rows: r, showGrid: grid.checked });
        pick.cleanup(bg);
        overlay.remove();
        this.refreshIfLocal();
      }) }, 'Enregistrer');
      body.appendChild(btn);
    });
  },

  onStageClick(e, stage) {
    if (!this.isDM || !this.armedProp) return;
    const rect = stage.getBoundingClientRect();
    const x = Math.max(0, Math.min(this.map.cols - 1, Math.floor((e.clientX - rect.left) / this.cellSize)));
    const y = Math.max(0, Math.min(this.map.rows - 1, Math.floor((e.clientY - rect.top) / this.cellSize)));
    Backend.patchMap(this.code, { props: { [uid()]: { type: this.armedProp, x, y } } }).then(() => this.refreshIfLocal());
  },

  wireDrag(tokenEl, id) {
    let dragging = false;
    let stageEl = null;

    const onMove = (clientX, clientY) => {
      if (!dragging) return;
      const rect = stageEl.getBoundingClientRect();
      tokenEl.style.left = (clientX - rect.left - (this.cellSize - 6) / 2) + 'px';
      tokenEl.style.top = (clientY - rect.top - (this.cellSize - 6) / 2) + 'px';
    };
    const end = (clientX, clientY) => {
      if (!dragging) return;
      dragging = false;
      tokenEl.classList.remove('dragging');
      const rect = stageEl.getBoundingClientRect();
      const x = Math.max(0, Math.min(this.map.cols - 1, Math.round((clientX - rect.left - this.cellSize / 2) / this.cellSize)));
      const y = Math.max(0, Math.min(this.map.rows - 1, Math.round((clientY - rect.top - this.cellSize / 2) / this.cellSize)));
      Backend.patchMap(this.code, { tokens: { [id]: { x, y } } }).then(() => this.refreshIfLocal());
    };

    tokenEl.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      dragging = true; stageEl = tokenEl.parentElement; tokenEl.classList.add('dragging');
      const mm = (ev) => onMove(ev.clientX, ev.clientY);
      const mu = (ev) => { end(ev.clientX, ev.clientY); document.removeEventListener('mousemove', mm); document.removeEventListener('mouseup', mu); };
      document.addEventListener('mousemove', mm);
      document.addEventListener('mouseup', mu);
    });
    tokenEl.addEventListener('touchstart', (e) => {
      e.stopPropagation();
      const t0 = e.touches[0];
      dragging = true; stageEl = tokenEl.parentElement; tokenEl.classList.add('dragging');
      onMove(t0.clientX, t0.clientY);
      const tm = (ev) => { onMove(ev.touches[0].clientX, ev.touches[0].clientY); ev.preventDefault(); };
      const tu = (ev) => { const ct = ev.changedTouches[0]; end(ct.clientX, ct.clientY); document.removeEventListener('touchmove', tm); document.removeEventListener('touchend', tu); };
      document.addEventListener('touchmove', tm, { passive: false });
      document.addEventListener('touchend', tu);
    }, { passive: true });
  },

  addMonster() {
    const overlay = Sheet.modal('Ajouter un monstre ou PNJ', body => {
      const nameInput = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Gobelin, Bandit, Loup...' });
      body.appendChild(el('label', {}, ['Nom', nameInput]));
      body.appendChild(el('button', {
        class: 'btn btn-primary', onclick: () => {
          const name = nameInput.value.trim();
          if (!name) { toast('Donne un nom à ce monstre/PNJ.', 'warn'); return; }
          const x = Math.floor(this.map.cols / 2) + Math.floor(Math.random() * 3) - 1;
          const y = Math.floor(this.map.rows / 2) + Math.floor(Math.random() * 3) - 1;
          Backend.patchMap(this.code, { tokens: { [uid()]: { kind: 'npc', name, label: name.slice(0, 2).toUpperCase(), color: '#a8302f', x, y } } }).then(() => this.refreshIfLocal());
          overlay.remove();
        }
      }, 'Ajouter'));
    });
  },

  confirmClear() {
    const overlay = Sheet.modal('Effacer la carte ?', body => {
      body.appendChild(el('p', {}, 'Tous les décors et jetons de cette carte seront retirés. L\'image de fond reste en place. Cette action est irréversible.'));
      body.appendChild(el('button', {
        class: 'btn btn-danger', onclick: () => {
          Backend.clearMap(this.code).then(() => this.refreshIfLocal());
          overlay.remove();
        }
      }, 'Effacer définitivement'));
    });
  }
};
