// Ordre d'initiative partagé : le MJ ajoute des monstres, les place où il veut
// dans l'ordre, fait avancer les tours. Les joueurs voient l'ordre en direct
// (sans les PV des monstres, ni les monstres que le MJ a cachés).

const Initiative = {
  root: null,
  code: null,
  data: null,
  unsub: null,
  isDM: false,
  charList: [],

  blank() {
    return { order: [], entries: {}, current: 0, round: 1 };
  },

  mount(root, code, isDM) {
    this.root = root;
    this.code = code;
    this.isDM = isDM;
    if (this.unsub) this.unsub();
    this.unsub = Backend.subscribeInitiative(code, d => {
      this.data = d || this.blank();
      this.syncPcs();
      this.render();
    });
  },

  destroy() {
    if (this.unsub) this.unsub();
    this.unsub = null;
    this.root = null;
    this.data = null;
  },

  setCharacters(list) {
    this.charList = list || [];
    if (this.syncPcs() === false) this.render();
  },

  // Ajoute automatiquement dans l'ordre les personnages des joueurs (MJ seulement)
  syncPcs() {
    if (!this.isDM || !this.data) return false;
    const d = this.data;
    const known = new Set(Object.values(d.entries).filter(e => e.kind === 'pc').map(e => e.characterId));
    const missing = this.charList.filter(c => !known.has(c.id));
    if (!missing.length) return false;
    for (const c of missing) {
      const id = 'pc_' + c.id;
      d.entries[id] = { kind: 'pc', characterId: c.id, name: c.name, init: null };
      d.order.push(id);
    }
    this.save();
    return true;
  },

  async save() {
    const d = this.data;
    d.order = d.order.filter(id => d.entries[id]);
    if (d.current >= d.order.length) d.current = 0;
    await Backend.saveInitiative(this.code, d);
    if (Backend.mode === 'local') this.render();
  },

  // ---------- Actions du MJ ----------
  move(id, delta) {
    const order = this.data.order;
    const i = order.indexOf(id), j = i + delta;
    if (i < 0 || j < 0 || j >= order.length) return;
    const currentId = order[this.data.current];
    [order[i], order[j]] = [order[j], order[i]];
    this.data.current = Math.max(0, order.indexOf(currentId));
    this.save();
  },

  sortByInit() {
    const d = this.data;
    const currentId = d.order[d.current];
    d.order.sort((a, b) => {
      const ia = d.entries[a].init, ib = d.entries[b].init;
      return (ib === null || ib === undefined ? -999 : ib) - (ia === null || ia === undefined ? -999 : ia);
    });
    d.current = Math.max(0, d.order.indexOf(currentId));
    this.save();
  },

  next(step) {
    const d = this.data;
    if (!d.order.length) return;
    let cur = d.current;
    for (let tries = 0; tries < d.order.length; tries++) {
      cur += step;
      if (cur >= d.order.length) { cur = 0; d.round += 1; }
      if (cur < 0) { cur = d.order.length - 1; d.round = Math.max(1, d.round - 1); }
      if (!this.isDown(d.entries[d.order[cur]])) break;
    }
    d.current = cur;
    this.save();
  },

  isDown(e) {
    return !!e && e.kind === 'monster' && e.maxHp !== null && e.maxHp !== undefined && e.hp <= 0;
  },

  // PV d'un monstre (MJ seulement) : barre, dégâts/soins rapides, max modifiable
  hpControl(e) {
    const box = el('div', { class: 'init-hp' });
    if (e.maxHp === null || e.maxHp === undefined) {
      box.appendChild(el('button', { class: 'btn small', onclick: () => {
        const ov = Sheet.modal(`PV de ${e.name}`, b => {
          const inp = el('input', { type: 'number', min: '1', placeholder: 'ex : 15' });
          b.appendChild(el('label', {}, ['Points de vie maximum', inp]));
          b.appendChild(el('button', { class: 'btn btn-primary', onclick: () => { const v = parseInt(inp.value); if (!v) return; e.maxHp = v; e.hp = v; ov.remove(); this.save(); } }, 'Valider'));
          setTimeout(() => inp.focus(), 50);
        });
      } }, '+ PV'));
      return box;
    }
    const pct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
    const bar = el('div', { class: 'init-hp-bar', title: `${e.hp} / ${e.maxHp} PV` }, el('div', { class: 'init-hp-fill' + (pct <= 25 ? ' low' : pct <= 50 ? ' mid' : ''), style: `width:${pct}%` }));
    const amount = el('input', { type: 'number', min: '0', class: 'init-num', placeholder: '±', title: 'Nombre de PV à retirer ou rendre' });
    const apply = sign => {
      const v = parseInt(amount.value);
      if (!v) { amount.focus(); return; }
      e.hp = Math.max(0, Math.min(e.maxHp, e.hp + sign * v));
      if (e.hp === 0) toast(`${e.name} est vaincu ! 💀`, 'crit');
      this.save();
    };
    amount.addEventListener('keydown', ev => { if (ev.key === 'Enter') apply(-1); });
    box.appendChild(el('div', { class: 'init-hp-top' }, [
      el('span', { class: 'init-hp-text' }, [el('b', {}, String(e.hp)), ` / ${e.maxHp} PV`]),
      bar
    ]));
    box.appendChild(el('div', { class: 'init-hp-actions' }, [
      el('button', { class: 'icon-btn dmg', title: 'Retirer des PV (dégâts)', onclick: () => apply(-1) }, '−'),
      amount,
      el('button', { class: 'icon-btn heal', title: 'Rendre des PV (soin)', onclick: () => apply(1) }, '+'),
      el('button', { class: 'icon-btn', title: 'Modifier les PV max', onclick: () => {
        const ov = Sheet.modal(`PV de ${e.name}`, b => {
          const cur = el('input', { type: 'number', min: '0', value: String(e.hp) });
          const max = el('input', { type: 'number', min: '1', value: String(e.maxHp) });
          b.appendChild(el('label', {}, ['PV actuels', cur]));
          b.appendChild(el('label', {}, ['PV maximum', max]));
          b.appendChild(el('button', { class: 'btn btn-primary', onclick: () => { e.maxHp = Math.max(1, parseInt(max.value) || e.maxHp); e.hp = Math.max(0, Math.min(e.maxHp, parseInt(cur.value) || 0)); ov.remove(); this.save(); } }, 'Valider'));
        });
      } }, '✎')
    ]));
    return box;
  },

  remove(id) {
    delete this.data.entries[id];
    this.save();
  },

  newFight() {
    const d = this.data;
    for (const id of Object.keys(d.entries)) {
      if (d.entries[id].kind === 'monster') delete d.entries[id];
      else d.entries[id].init = null;
    }
    d.current = 0;
    d.round = 1;
    this.save();
  },

  // Remplit l'initiative des joueurs avec leur dernier jet « Initiative »
  pullPlayerRolls() {
    let n = 0;
    for (const e of Object.values(this.data.entries)) {
      if (e.kind !== 'pc') continue;
      const roll = (DiceTray.feed || []).find(r => r.label === 'Initiative' && r.characterName === e.name);
      if (roll) { e.init = roll.total; n++; }
    }
    if (!n) { toast("Aucun jet d'initiative trouvé : demande aux joueurs de cliquer sur « Initiative » dans leur fiche.", 'warn'); return; }
    toast(`${n} initiative(s) récupérée(s).`, 'success');
    this.sortByInit();
  },

  addMonsterDialog() {
    const d = this.data;
    const overlay = Sheet.modal('Ajouter un monstre', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Gobelin, Loup, Bandit…' });
      const qty = el('input', { type: 'number', min: '1', max: '20', value: '1' });
      const init = el('input', { type: 'number', placeholder: 'vide = lancer 1d20' });
      const bonus = el('input', { type: 'number', value: '0' });
      const hp = el('input', { type: 'number', min: '0', placeholder: 'ex : 7' });
      const ac = el('input', { type: 'number', min: '0', placeholder: 'ex : 15' });
      const pos = el('select', {});
      pos.appendChild(el('option', { value: 'auto' }, 'Selon son score d\'initiative'));
      pos.appendChild(el('option', { value: 'top' }, 'Tout en haut'));
      d.order.forEach((id, i) => pos.appendChild(el('option', { value: 'after:' + i }, `Juste après ${d.entries[id].name}`)));
      pos.appendChild(el('option', { value: 'bottom' }, 'Tout en bas'));
      const hidden = el('input', { type: 'checkbox' });
      const onMap = el('input', { type: 'checkbox' });
      onMap.checked = true;

      body.appendChild(el('div', { class: 'init-form' }, [
        el('label', { class: 'wide' }, ['Nom', name]),
        el('label', {}, ['Combien ?', qty]),
        el('label', {}, ['Bonus d\'initiative', bonus]),
        el('label', {}, ['Initiative', init]),
        el('label', {}, ['Points de vie', hp]),
        el('label', {}, ['Classe d\'armure', ac]),
        el('label', { class: 'wide' }, ['Où le placer dans l\'ordre ?', pos]),
        el('label', { class: 'check wide' }, [hidden, ' Caché aux joueurs (embuscade) — tu pourras le révéler ensuite']),
        el('label', { class: 'check wide' }, [onMap, ' Ajouter aussi un jeton sur la carte de combat'])
      ]));
      body.appendChild(el('button', {
        class: 'btn btn-primary', onclick: async () => {
          const base = name.value.trim();
          if (!base) { toast('Donne un nom au monstre.', 'warn'); return; }
          const n = Math.max(1, Math.min(20, parseInt(qty.value) || 1));
          const b = parseInt(bonus.value) || 0;
          const fixed = init.value === '' ? null : parseInt(init.value);
          const maxHp = hp.value === '' ? null : parseInt(hp.value);
          const newIds = [];
          for (let k = 1; k <= n; k++) {
            const id = 'm_' + uid();
            d.entries[id] = {
              kind: 'monster', name: n > 1 ? `${base} ${k}` : base,
              init: fixed !== null ? fixed : rollDie(20) + b,
              hp: maxHp, maxHp, ac: ac.value === '' ? null : parseInt(ac.value),
              hidden: hidden.checked
            };
            newIds.push(id);
          }
          const currentId = d.order[d.current];
          const where = pos.value;
          if (where === 'top') d.order.unshift(...newIds);
          else if (where === 'bottom') d.order.push(...newIds);
          else if (where.startsWith('after:')) d.order.splice(parseInt(where.slice(6)) + 1, 0, ...newIds);
          else {
            // Selon l'initiative : chaque monstre est inséré avant le premier plus lent
            for (const id of newIds) {
              const v = d.entries[id].init;
              const idx = d.order.findIndex(o => { const x = d.entries[o].init; return x === null || x === undefined || x < v; });
              if (idx < 0) d.order.push(id); else d.order.splice(idx, 0, id);
            }
          }
          if (currentId) d.current = Math.max(0, d.order.indexOf(currentId));
          overlay.remove();
          await this.save();
          if (onMap.checked) await this.addMapTokens(newIds);
          toast(n > 1 ? `${n} ${base} ajoutés à l'initiative.` : `${base} ajouté à l'initiative.`, 'success');
        }
      }, 'Ajouter au combat'));
      setTimeout(() => name.focus(), 50);
    });
  },

  async addMapTokens(ids) {
    const map = await Backend.ensureMap(this.code);
    const tokens = {};
    ids.forEach((id, i) => {
      const e = this.data.entries[id];
      tokens[id] = {
        kind: 'npc', name: e.name, label: e.name.replace(/\s+\d+$/, '').slice(0, 2).toUpperCase() + (/\d+$/.exec(e.name) || [''])[0],
        color: '#a8302f', x: Math.min(map.cols - 1, Math.floor(map.cols / 2) + i - Math.floor(ids.length / 2)), y: Math.floor(map.rows / 2)
      };
    });
    await Backend.patchMap(this.code, { tokens });
    if (typeof BattleMap !== 'undefined' && BattleMap.code === this.code) BattleMap.refreshIfLocal();
  },

  // ---------- Affichage ----------
  render() {
    if (!this.root || !this.data) return;
    const d = this.data;
    this.root.innerHTML = '';
    const visible = d.order.filter(id => d.entries[id] && (this.isDM || !d.entries[id].hidden));
    if (!this.isDM && !visible.length) { this.root.classList.add('hidden'); return; }
    this.root.classList.remove('hidden');

    const head = el('div', { class: 'init-head' }, [
      el('h2', {}, ['⚔️ Ordre d\'initiative', el('span', { class: 'init-round' }, `Round ${d.round}`)])
    ]);
    if (this.isDM) {
      head.appendChild(el('div', { class: 'char-list-actions' }, [
        el('button', { class: 'btn btn-primary small', onclick: () => this.addMonsterDialog() }, '+ Monstre'),
        el('button', { class: 'btn small', onclick: () => this.pullPlayerRolls() }, '🎲 Jets des joueurs'),
        el('button', { class: 'btn small', onclick: () => this.sortByInit() }, '↕ Trier'),
        el('button', { class: 'btn small btn-danger', onclick: () => this.newFight() }, 'Nouveau combat')
      ]));
    }
    this.root.appendChild(head);

    const list = el('div', { class: 'init-list' });
    if (!visible.length) list.appendChild(el('p', { class: 'muted' }, 'Personne dans l\'ordre pour l\'instant. Ajoute des monstres avec « + Monstre ».'));
    const currentId = d.order[d.current];
    visible.forEach((id, i) => {
      const e = d.entries[id];
      const isCurrent = id === currentId;
      const ko = this.isDown(e);
      const row = el('div', { class: 'init-row' + (isCurrent ? ' current' : '') + (e.kind === 'monster' ? ' monster' : ' pc') + (e.hidden ? ' is-hidden' : '') + (ko ? ' is-ko' : '') });
      row.appendChild(el('span', { class: 'init-pos' }, isCurrent ? '▶' : String(i + 1)));

      const nameBox = el('div', { class: 'init-name' }, [
        el('b', {}, (e.kind === 'monster' ? '👹 ' : '🛡 ') + e.name),
        e.hidden ? el('span', { class: 'init-tag' }, 'caché') : null,
        ko ? el('span', { class: 'init-tag ko' }, '💀 vaincu') : null
      ]);
      if (this.isDM && e.kind === 'monster' && (e.ac !== null && e.ac !== undefined)) nameBox.appendChild(el('span', { class: 'init-sub' }, `CA ${e.ac}`));
      row.appendChild(nameBox);

      if (this.isDM) {
        if (e.kind === 'monster') row.appendChild(this.hpControl(e));
        const initIn = el('input', { type: 'number', class: 'init-num', value: e.init === null || e.init === undefined ? '' : e.init, placeholder: '?', title: 'Score d\'initiative' });
        initIn.addEventListener('change', () => { e.init = initIn.value === '' ? null : parseInt(initIn.value); this.save(); });
        row.appendChild(el('label', { class: 'init-field' }, ['Init', initIn]));

        const tools = el('div', { class: 'init-tools' });
        tools.appendChild(el('button', { class: 'icon-btn', title: 'Monter', onclick: () => this.move(id, -1) }, '▲'));
        tools.appendChild(el('button', { class: 'icon-btn', title: 'Descendre', onclick: () => this.move(id, 1) }, '▼'));
        tools.appendChild(el('button', { class: 'icon-btn', title: 'C\'est son tour', onclick: () => { d.current = d.order.indexOf(id); this.save(); } }, '▶'));
        if (e.kind === 'monster') {
          tools.appendChild(el('button', { class: 'icon-btn', title: e.hidden ? 'Révéler aux joueurs' : 'Cacher aux joueurs', onclick: () => { e.hidden = !e.hidden; this.save(); } }, e.hidden ? '🙈' : '👁'));
        }
        tools.appendChild(el('button', { class: 'icon-btn', title: 'Retirer du combat', onclick: () => this.remove(id) }, '✕'));
        row.appendChild(tools);
      } else {
        row.appendChild(el('span', { class: 'init-score' }, e.init === null || e.init === undefined ? '–' : String(e.init)));
      }
      list.appendChild(row);
    });
    this.root.appendChild(list);

    if (this.isDM && d.order.length) {
      this.root.appendChild(el('div', { class: 'init-turns' }, [
        el('button', { class: 'btn small', onclick: () => this.next(-1) }, '◀ Tour précédent'),
        el('button', { class: 'btn btn-primary', onclick: () => this.next(1) }, 'Tour suivant ▶')
      ]));
    }
    // La carte suit (monstres cachés/révélés)
    if (BattleMap.root && BattleMap.map && BattleMap.code === this.code) BattleMap.render();
  }
};
