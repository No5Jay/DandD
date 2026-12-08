// Bestiaire du MJ : il prépare ses monstres à l'avance (nom, PV, CA, bonus
// d'initiative, notes) et les ajoute au combat en un clic.
// Sauvegardé dans la base, lié au pseudo du MJ : il le retrouve sur tous ses appareils.

const Bestiary = {
  list: [],
  loadedFor: null,
  views: new Set(), // zones à rafraîchir quand la liste change

  async load(force) {
    const who = AppState.pseudo;
    if (!force && this.loadedFor === who) return this.list;
    try {
      this.list = await Backend.loadBestiary(who);
    } catch (err) {
      console.error(err);
      this.list = [];
    }
    this.loadedFor = who;
    this.refresh();
    return this.list;
  },

  async persist() {
    this.list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    this.refresh();
    try {
      await Backend.saveBestiary(AppState.pseudo, this.list);
    } catch (err) {
      console.error(err);
      toast('Le bestiaire n\'a pas pu être enregistré.', 'warn');
    }
  },

  async upsert(m) {
    const i = m.id ? this.list.findIndex(x => x.id === m.id) : this.list.findIndex(x => x.name.toLowerCase() === m.name.toLowerCase());
    const next = { id: (i >= 0 ? this.list[i].id : null) || m.id || uid(), name: m.name, hp: m.hp || '', ac: m.ac === '' || m.ac === undefined ? null : m.ac, initBonus: m.initBonus || 0, notes: m.notes || '' };
    if (i >= 0) this.list[i] = next; else this.list.push(next);
    await this.persist();
    return next;
  },

  async remove(id) {
    this.list = this.list.filter(x => x.id !== id);
    await this.persist();
  },

  refresh() {
    for (const v of [...this.views]) {
      if (!v.host.isConnected) { this.views.delete(v); continue; }
      this.draw(v);
    }
  },

  statLine(m) {
    const parts = [];
    if (m.hp) parts.push(`${m.hp} PV`);
    if (m.ac !== null && m.ac !== undefined) parts.push(`CA ${m.ac}`);
    parts.push(`Init ${fmtMod(m.initBonus || 0)}`);
    return parts.join(' · ');
  },

  // Liste des monstres. inFight = true : boutons pour les ajouter au combat.
  renderManager(host, inFight) {
    const view = { host, inFight, hidden: false };
    this.views.add(view);
    this.draw(view);
    if (this.loadedFor !== AppState.pseudo) this.load();
  },

  draw(view) {
    const { host, inFight } = view;
    host.innerHTML = '';
    const top = el('div', { class: 'bestiary-top' }, [
      el('button', { class: 'btn btn-primary small', onclick: () => this.editDialog(null) }, '+ Préparer un monstre')
    ]);
    if (inFight) {
      const hid = el('input', { type: 'checkbox' });
      hid.checked = view.hidden;
      hid.addEventListener('change', () => view.hidden = hid.checked);
      top.appendChild(el('label', { class: 'check-line bestiary-hidden' }, [hid, ' Ajouter caché aux joueurs (embuscade)']));
    }
    host.appendChild(top);

    if (this.loadedFor !== AppState.pseudo) { host.appendChild(el('p', { class: 'muted' }, 'Chargement du bestiaire…')); return; }
    if (!this.list.length) {
      host.appendChild(el('p', { class: 'muted' }, 'Ton bestiaire est vide. Prépare tes monstres ici avant la partie (Gobelin, Loup, Chef bandit…) : pendant le combat, tu les ajoutes en un clic.'));
      return;
    }
    const list = el('div', { class: 'bestiary-list' });
    for (const m of this.list) {
      const row = el('div', { class: 'bestiary-row' });
      row.appendChild(el('div', { class: 'bestiary-info' }, [
        el('b', {}, '👹 ' + m.name),
        el('span', { class: 'bestiary-stats' }, this.statLine(m)),
        m.notes ? el('span', { class: 'bestiary-notes' }, m.notes) : null
      ]));
      const actions = el('div', { class: 'bestiary-actions' });
      if (inFight) {
        const qty = el('input', { type: 'number', min: '1', max: '20', value: '1', class: 'init-num', title: 'Combien ?' });
        actions.appendChild(qty);
        actions.appendChild(el('button', { class: 'btn small btn-primary', onclick: async () => {
          const n = Math.max(1, Math.min(20, parseInt(qty.value) || 1));
          await Initiative.insertMonsters({ base: m.name, n, bonus: m.initBonus || 0, hp: m.hp, ac: m.ac, hidden: view.hidden, notes: m.notes, onMap: true });
          toast(n > 1 ? `${n} ${m.name} ajoutés au combat.` : `${m.name} ajouté au combat.`, 'success');
          qty.value = '1';
        } }, '+ Au combat'));
      }
      actions.appendChild(el('button', { class: 'icon-btn', title: 'Modifier', onclick: () => this.editDialog(m) }, '✎'));
      actions.appendChild(el('button', { class: 'icon-btn', title: 'Supprimer du bestiaire', onclick: () => {
        const ov = Sheet.modal('Supprimer du bestiaire ?', b => {
          b.appendChild(el('p', {}, `« ${m.name} » sera retiré de ton bestiaire. Les monstres déjà en combat ne bougent pas.`));
          b.appendChild(el('button', { class: 'btn btn-danger', onclick: () => { ov.remove(); this.remove(m.id); } }, 'Supprimer'));
        });
      } }, '✕'));
      row.appendChild(actions);
      list.appendChild(row);
    }
    host.appendChild(list);
  },

  editDialog(existing) {
    const m = existing || { name: '', hp: '', ac: null, initBonus: 0, notes: '' };
    const overlay = Sheet.modal(existing ? `Modifier : ${existing.name}` : 'Préparer un monstre', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Gobelin', value: m.name });
      const hp = el('input', { type: 'text', placeholder: 'ex : 7 ou 2d6', value: m.hp || '' });
      const ac = el('input', { type: 'number', min: '0', placeholder: 'ex : 15', value: m.ac === null || m.ac === undefined ? '' : String(m.ac) });
      const bonus = el('input', { type: 'number', value: String(m.initBonus || 0) });
      const notes = el('textarea', { class: 'text-input', rows: '3', placeholder: 'Attaques, sorts, rappels… (ex : Cimeterre +4, 1d6+2 tranchant)' });
      notes.value = m.notes || '';
      body.appendChild(el('div', { class: 'init-form' }, [
        el('label', { class: 'wide' }, ['Nom', name]),
        el('label', {}, ['Points de vie', hp]),
        el('label', {}, ['Classe d\'armure', ac]),
        el('label', {}, ['Bonus d\'initiative', bonus]),
        el('label', { class: 'wide' }, ['Notes pour toi (seul le MJ les voit)', notes])
      ]));
      body.appendChild(el('p', { class: 'muted' }, 'PV avec des dés (2d6+2) : chaque monstre ajouté aura des PV différents.'));
      body.appendChild(el('button', { class: 'btn btn-primary', onclick: async () => {
        const n = name.value.trim();
        if (!n) { toast('Donne un nom au monstre.', 'warn'); return; }
        if (hp.value.trim() && Initiative.rollHp(hp.value) === null) { toast('PV : écris un nombre (7) ou des dés (2d6+2).', 'warn'); return; }
        overlay.remove();
        await this.upsert({ id: existing ? existing.id : null, name: n, hp: hp.value.trim(), ac: ac.value === '' ? null : parseInt(ac.value), initBonus: parseInt(bonus.value) || 0, notes: notes.value.trim() });
        toast(`${n} est dans ton bestiaire.`, 'success');
      } }, existing ? 'Enregistrer' : 'Ajouter au bestiaire'));
      setTimeout(() => name.focus(), 50);
    });
  },

  // Pendant une partie : fenêtre pour ajouter vite des monstres préparés
  openPanel() {
    Sheet.modal('📖 Mon bestiaire', body => {
      body.appendChild(el('p', { class: 'muted' }, 'Choisis combien en ajouter puis clique sur « + Au combat » : l\'initiative est lancée et un jeton est posé sur la carte.'));
      const host = el('div', { class: 'bestiary-box' });
      body.appendChild(host);
      this.renderManager(host, true);
    });
  }
};
