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
    if (isDM) Bestiary.load();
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
      amount.value = '';
      // Écriture « en direct » : seuls les PV de ce monstre changent, donc pas
      // de conflit si un joueur frappe au même moment.
      const id = Object.keys(this.data.entries).find(k => this.data.entries[k] === e);
      Backend.damageInitiativeEntry(this.code, id, -sign * v).then(r => {
        if (!r || r.hp === null) return;
        if (Backend.mode === 'local') { e.hp = r.hp; this.render(); }
        if (r.hp === 0) toast(`${e.name} est vaincu ! 💀`, 'crit');
      });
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

  // ---------- Attaque d'un joueur sur un monstre ----------
  myChars() {
    return (this.charList || []).filter(c => c.owner === AppState.pseudo);
  },

  // Personnage du joueur dont c'est le tour (ou null)
  myTurnChar() {
    const d = this.data;
    if (!d || !d.order.length) return null;
    const e = d.entries[d.order[d.current]];
    if (!e || e.kind !== 'pc') return null;
    return this.myChars().find(c => c.id === e.characterId) || null;
  },

  // Armes de la fiche + objets spéciaux qui peuvent attaquer
  attackOptions(char) {
    const out = [];
    (char.weapons || []).forEach((w, i) => {
      if (!/^\d+d\d+/i.test(w.damageDice || '')) return;
      out.push({ key: 'w' + i, name: w.name, weapon: w, text: `${w.name} — ${fmtMod(w.attackBonus || 0)} · ${formatWeaponDamage(w)}${w.damageBonus ? ' ' + fmtMod(w.damageBonus) : ''}` });
    });
    (char.items || []).filter(it => it.isWeapon && /^\d+d\d+$/i.test(it.damageDice || '')).forEach(it => {
      const charges = it.chargesMax ? ` · ${it.charges}/${it.chargesMax} charges` : '';
      out.push({ key: 'i' + it.id, name: it.name, item: it, text: `💎 ${it.name} — ${Sheet.itemDamageText(it)}${charges}` });
    });
    return out;
  },

  attackDialog(id) {
    const e = this.data && this.data.entries[id];
    if (!e || e.kind !== 'monster') return;
    if (this.isDown(e)) { toast(`${e.name} est déjà vaincu.`, 'info'); return; }
    const mine = this.myChars();
    if (!mine.length) { toast('Amène d\'abord ton personnage sur cette table pour pouvoir attaquer.', 'warn'); return; }
    let char = this.myTurnChar() || mine[0];
    let mode = 'normal';
    let pick = null;
    let charges = 1;
    const overlay = Sheet.modal(`🎯 Attaquer : ${e.name}`, body => {
      const draw = () => {
        body.innerHTML = '';
        if (mine.length > 1) {
          const sel = el('select', { class: 'text-input' }, mine.map(c => el('option', { value: c.id }, c.name)));
          sel.value = char.id;
          sel.addEventListener('change', () => { char = mine.find(c => c.id === sel.value); pick = null; draw(); });
          body.appendChild(el('label', {}, ['Qui attaque ?', sel]));
        } else {
          body.appendChild(el('p', { class: 'muted' }, `${char.name} attaque ${e.name}.`));
        }
        const opts = this.attackOptions(char);
        if (!opts.length) {
          body.appendChild(el('p', {}, `${char.name} n'a pas d'arme sur sa fiche. Ajoute-en une dans l'onglet « Inventaire » de ta fiche.`));
          return;
        }
        if (!pick || !opts.find(o => o.key === pick.key)) pick = opts[0];
        const wsel = el('select', { class: 'text-input attack-weapon' }, opts.map(o => el('option', { value: o.key }, o.text)));
        wsel.value = pick.key;
        wsel.addEventListener('change', () => { pick = opts.find(o => o.key === wsel.value); charges = 1; draw(); });
        body.appendChild(el('label', {}, ['Avec quelle arme ?', wsel]));

        const it = pick.item;
        if (it && it.chargesMax) {
          if (it.charges <= 0) {
            body.appendChild(el('p', { class: 'muted' }, `${it.name} n'a plus de charge.`));
          } else if (it.perCharge && it.charges > 1) {
            const m = /^(\d+)d(\d+)$/i.exec(it.damageDice);
            const csel = el('select', { class: 'text-input' });
            for (let n = 1; n <= it.charges; n++) csel.appendChild(el('option', { value: String(n) }, `${n} charge${n > 1 ? 's' : ''} → ${parseInt(m[1]) * n}d${m[2]}`));
            csel.value = String(Math.min(charges, it.charges));
            csel.addEventListener('change', () => charges = parseInt(csel.value));
            body.appendChild(el('label', {}, ['Combien de charges ?', csel]));
          }
        }

        if (!it || it.attackRoll) {
          const row = el('div', { class: 'adv-row' });
          [['normal', 'Normal'], ['advantage', 'Avantage'], ['disadvantage', 'Désavantage']].forEach(([v, l]) => {
            row.appendChild(el('button', { class: 'adv-btn' + (mode === v ? ' active' : ''), onclick: () => { mode = v; draw(); } }, l));
          });
          body.appendChild(row);
        } else {
          body.appendChild(el('p', { class: 'muted' }, 'Cet objet touche automatiquement : on lance directement les dégâts.'));
        }
        const noCharge = it && it.chargesMax && it.charges <= 0;
        const go = el('button', {
          class: 'btn btn-primary attack-go',
          onclick: () => { overlay.remove(); this.doAttack(id, char, pick, mode, charges); }
        }, `⚔ Attaquer ${e.name}`);
        if (noCharge) go.disabled = true;
        body.appendChild(go);
      };
      draw();
    });
  },

  async doAttack(entryId, char, opt, mode, charges) {
    const e = this.data.entries[entryId];
    if (!e) return;
    const target = { name: e.name, ac: e.ac === undefined ? null : e.ac };
    let weapon = opt.weapon;
    let autoHit = false;
    if (opt.item) {
      const it = opt.item;
      const m = /^(\d+)d(\d+)$/i.exec(it.damageDice);
      const n = it.chargesMax ? Math.max(1, Math.min(charges || 1, it.charges)) : 0;
      if (it.chargesMax && it.charges <= 0) { toast(`${it.name} n'a plus de charge.`, 'warn'); return; }
      const count = it.chargesMax && it.perCharge ? parseInt(m[1]) * n : parseInt(m[1]);
      weapon = {
        name: it.name, damageDice: `${count}d${m[2]}`, damageType: it.damageType,
        damageBonus: it.damageBonus || 0, attackBonus: it.attackBonus || 0, range: it.range || 'ranged'
      };
      autoHit = !it.attackRoll;
      if (it.chargesMax) {
        const items = (char.items || []).map(x => x.id === it.id ? { ...x, charges: Math.max(0, x.charges - n) } : x);
        await Backend.saveCharacter({ ...char, items, updatedAt: Date.now() });
      }
    }
    DiceTray.open = true; DiceTray.render();
    let res;
    if (autoHit) {
      const damage = await DiceTray.performDamageRoll(weapon, char.name, { target });
      res = { hit: true, damage };
    } else {
      res = await DiceTray.performWeaponAttack(weapon, char.name, { mode, target, askHit: total => this.askHit(e, total) });
    }
    if (res && res.hit) await this.applyDamage(entryId, res.damage);
  },

  // CA du monstre inconnue : on demande au joueur ce que dit le MJ
  askHit(e, total) {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (done) return; done = true; ov.remove(); resolve(v); };
      const ov = Sheet.modal('Ça touche ?', b => {
        b.appendChild(el('p', {}, [`Ton jet d'attaque fait `, el('b', {}, String(total)), `. Le MJ n'a pas noté la CA de ${e.name} : demande-lui si ça touche.`]));
        b.appendChild(el('div', { class: 'adv-row' }, [
          el('button', { class: 'btn btn-primary', onclick: () => finish(true) }, '✔ Touché'),
          el('button', { class: 'btn', onclick: () => finish(false) }, '✖ Raté')
        ]));
      });
      const obs = new MutationObserver(() => { if (!ov.isConnected) { obs.disconnect(); if (!done) { done = true; resolve(false); } } });
      obs.observe(document.body, { childList: true });
    });
  },

  async applyDamage(entryId, dmg) {
    const e = this.data && this.data.entries[entryId];
    const name = e ? e.name : 'Le monstre';
    let r = null;
    try { r = await Backend.damageInitiativeEntry(this.code, entryId, dmg); }
    catch (err) { console.error(err); toast('Les dégâts n\'ont pas pu être retirés : le MJ peut le faire à la main.', 'warn'); return; }
    if (!r) return;
    if (r.hp === null) { toast(`${dmg} dégâts sur ${name}. Le MJ n'a pas encore mis ses PV : il les retire lui-même.`, 'info'); return; }
    if (Backend.mode === 'local' && e) { e.hp = r.hp; this.render(); }
    if (r.hp === 0) toast(`${name} est vaincu ! 💀`, 'crit');
    else toast(`${name} prend ${dmg} dégâts !`, 'success');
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

  // PV : un nombre (7) ou une formule de dés (2d6+2), lancée pour chaque monstre
  rollHp(spec) {
    if (spec === null || spec === undefined || spec === '') return null;
    const t = String(spec).replace(/\s+/g, '').toLowerCase();
    const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(t);
    if (m) return Math.max(1, rollNdX(parseInt(m[1]), parseInt(m[2])).reduce((a, b) => a + b, 0) + (parseInt(m[3]) || 0));
    const n = parseInt(t);
    return isNaN(n) ? null : Math.max(0, n);
  },

  // Ajoute n exemplaires d'un monstre dans l'ordre (utilisé par le formulaire et le bestiaire)
  async insertMonsters({ base, n = 1, bonus = 0, fixedInit = null, hp = null, ac = null, hidden = false, pos = 'auto', onMap = true, notes = '' }) {
    const d = this.data;
    n = Math.max(1, Math.min(20, parseInt(n) || 1));
    // Numérote à la suite si des monstres du même nom sont déjà là (Gobelin 3, 4…)
    const taken = Object.values(d.entries).filter(e => e.kind === 'monster' && (e.name === base || e.name.startsWith(base + ' '))).length;
    const numbered = n > 1 || taken > 0;
    const newIds = [];
    for (let k = 1; k <= n; k++) {
      const id = 'm_' + uid();
      const maxHp = this.rollHp(hp);
      d.entries[id] = {
        kind: 'monster', name: numbered ? `${base} ${taken + k}` : base,
        init: fixedInit !== null && fixedInit !== undefined ? fixedInit : rollDie(20) + (parseInt(bonus) || 0),
        hp: maxHp, maxHp, ac: ac === '' || ac === null || ac === undefined ? null : parseInt(ac),
        hidden: !!hidden, notes: notes || ''
      };
      newIds.push(id);
    }
    const currentId = d.order[d.current];
    if (pos === 'top') d.order.unshift(...newIds);
    else if (pos === 'bottom') d.order.push(...newIds);
    else if (pos.startsWith('after:')) d.order.splice(parseInt(pos.slice(6)) + 1, 0, ...newIds);
    else {
      // Selon l'initiative : chaque monstre est inséré avant le premier plus lent
      for (const id of newIds) {
        const v = d.entries[id].init;
        const idx = d.order.findIndex(o => { const x = d.entries[o].init; return x === null || x === undefined || x < v; });
        if (idx < 0) d.order.push(id); else d.order.splice(idx, 0, id);
      }
    }
    if (currentId) d.current = Math.max(0, d.order.indexOf(currentId));
    await this.save();
    if (onMap) await this.addMapTokens(newIds);
    return newIds;
  },

  addMonsterDialog() {
    const d = this.data;
    const overlay = Sheet.modal('Ajouter un monstre', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Gobelin, Loup, Bandit…' });
      const qty = el('input', { type: 'number', min: '1', max: '20', value: '1' });
      const init = el('input', { type: 'number', placeholder: 'vide = lancer 1d20' });
      const bonus = el('input', { type: 'number', value: '0' });
      const hp = el('input', { type: 'text', placeholder: 'ex : 7 ou 2d6+2' });
      const ac = el('input', { type: 'number', min: '0', placeholder: 'ex : 15' });
      const pos = el('select', {});
      pos.appendChild(el('option', { value: 'auto' }, 'Selon son score d\'initiative'));
      pos.appendChild(el('option', { value: 'top' }, 'Tout en haut'));
      d.order.forEach((id, i) => pos.appendChild(el('option', { value: 'after:' + i }, `Juste après ${d.entries[id].name}`)));
      pos.appendChild(el('option', { value: 'bottom' }, 'Tout en bas'));
      const hidden = el('input', { type: 'checkbox' });
      const onMap = el('input', { type: 'checkbox' });
      onMap.checked = true;
      const keep = el('input', { type: 'checkbox' });
      let notes = '', notesFor = null;

      // Raccourci : un clic sur un monstre du bestiaire remplit le formulaire
      if (Bestiary.list.length) {
        const chips = el('div', { class: 'bestiary-chips' });
        for (const m of Bestiary.list) {
          const chip = el('button', { class: 'bestiary-chip', onclick: () => {
            name.value = m.name; hp.value = m.hp || ''; ac.value = m.ac === null || m.ac === undefined ? '' : m.ac;
            bonus.value = m.initBonus || 0; notes = m.notes || ''; notesFor = m.name; keep.checked = false;
            chips.querySelectorAll('.bestiary-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            qty.focus();
          } }, `📖 ${m.name}`);
          chips.appendChild(chip);
        }
        body.appendChild(el('div', { class: 'bestiary-pick' }, [el('span', { class: 'muted' }, 'Depuis ton bestiaire :'), chips]));
      }

      body.appendChild(el('div', { class: 'init-form' }, [
        el('label', { class: 'wide' }, ['Nom', name]),
        el('label', {}, ['Combien ?', qty]),
        el('label', {}, ['Bonus d\'initiative', bonus]),
        el('label', {}, ['Initiative', init]),
        el('label', {}, ['Points de vie', hp]),
        el('label', {}, ['Classe d\'armure', ac]),
        el('label', { class: 'wide' }, ['Où le placer dans l\'ordre ?', pos]),
        el('label', { class: 'check wide' }, [hidden, ' Caché aux joueurs (embuscade) — tu pourras le révéler ensuite']),
        el('label', { class: 'check wide' }, [onMap, ' Ajouter aussi un jeton sur la carte de combat']),
        el('label', { class: 'check wide' }, [keep, ' 💾 Garder ce monstre dans mon bestiaire pour la prochaine fois'])
      ]));
      body.appendChild(el('button', {
        class: 'btn btn-primary', onclick: async () => {
          const base = name.value.trim();
          if (!base) { toast('Donne un nom au monstre.', 'warn'); return; }
          if (base !== notesFor) notes = ''; // nom changé : ce n'est plus le monstre du bestiaire
          if (hp.value.trim() && this.rollHp(hp.value) === null) { toast('PV : écris un nombre (7) ou des dés (2d6+2).', 'warn'); return; }
          const n = Math.max(1, Math.min(20, parseInt(qty.value) || 1));
          overlay.remove();
          if (keep.checked) await Bestiary.upsert({ name: base, hp: hp.value.trim(), ac: ac.value === '' ? null : parseInt(ac.value), initBonus: parseInt(bonus.value) || 0, notes });
          await this.insertMonsters({
            base, n, bonus: parseInt(bonus.value) || 0, fixedInit: init.value === '' ? null : parseInt(init.value),
            hp: hp.value.trim(), ac: ac.value, hidden: hidden.checked, pos: pos.value, onMap: onMap.checked, notes
          });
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
        el('button', { class: 'btn small', onclick: () => Bestiary.openPanel() }, '📖 Bestiaire'),
        el('button', { class: 'btn small', onclick: () => this.pullPlayerRolls() }, '🎲 Jets des joueurs'),
        el('button', { class: 'btn small', onclick: () => this.sortByInit() }, '↕ Trier'),
        el('button', { class: 'btn small btn-danger', onclick: () => this.newFight() }, 'Nouveau combat')
      ]));
    }
    this.root.appendChild(head);

    const turnChar = !this.isDM ? this.myTurnChar() : null;
    if (turnChar) {
      this.root.appendChild(el('div', { class: 'init-your-turn' }, `🗡 C'est ton tour, ${turnChar.name} ! Clique sur un monstre pour l'attaquer.`));
    }
    const canAttack = !this.isDM && this.myChars().length > 0;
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
      if (this.isDM && e.kind === 'monster' && e.notes) nameBox.appendChild(el('span', { class: 'init-notes', title: e.notes }, '📜 ' + e.notes));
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
        if (canAttack && e.kind === 'monster' && !ko) {
          row.classList.add('attackable');
          row.addEventListener('click', () => this.attackDialog(id));
          row.appendChild(el('button', { class: 'btn small btn-primary init-attack' + (turnChar ? '' : ' soft'), title: `Attaquer ${e.name}` }, '🎯 Attaquer'));
        }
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
