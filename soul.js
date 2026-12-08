// Spécialisation d'âme (règle maison du MJ) et buffs donnés entre personnages.
// Le joueur et le MJ peuvent modifier la spé d'âme ; un perso peut donner un
// buff (ex : 5 PV) à un autre, qui le fait descendre avec ▲▼ quand il encaisse.

Object.assign(Sheet, {

  renderSoul(c, canManage) {
    const wrap = el('div', { class: 'soul-row' });

    // --- Spécialisation d'âme ---
    const soul = c.soul || { name: '', desc: '' };
    const soulBox = el('div', { class: 'soul-box' });
    soulBox.appendChild(el('div', { class: 'soul-head' }, [
      el('h3', {}, '✨ Spécialisation d\'âme'),
      canManage ? el('button', { class: 'btn small', onclick: () => this.editSoul() }, soul.name ? '✏ Modifier' : '+ Définir') : null
    ]));
    if (soul.name) {
      soulBox.appendChild(el('div', { class: 'soul-name' }, soul.name));
      if (soul.desc) soulBox.appendChild(el('div', { class: 'soul-desc' }, soul.desc));
    } else {
      soulBox.appendChild(el('p', { class: 'muted' }, canManage ? 'Pas encore de spécialisation d\'âme. Clique sur « + Définir ».' : 'Pas encore de spécialisation d\'âme.'));
    }
    if (canManage && AppState.campaign) {
      soulBox.appendChild(el('button', { class: 'btn btn-primary small soul-give', onclick: () => this.giveBuff() }, '🎁 Donner un buff à un perso'));
    }
    wrap.appendChild(soulBox);

    // --- Buffs reçus ---
    const buffBox = el('div', { class: 'soul-box' });
    buffBox.appendChild(el('h3', {}, '🛡 Buffs actifs'));
    const buffs = c.buffs || [];
    if (!buffs.length) buffBox.appendChild(el('p', { class: 'muted' }, 'Aucun buff pour l\'instant. Un allié peut t\'en donner un avec sa spécialisation d\'âme.'));
    for (const b of buffs) {
      const row = el('div', { class: 'buff-row' + (b.value <= 0 ? ' empty' : '') });
      row.appendChild(el('div', { class: 'buff-info' }, [
        el('b', {}, b.name),
        el('span', { class: 'muted' }, b.from ? ` — de ${b.from}` : ''),
        b.desc ? el('div', { class: 'muted buff-desc' }, b.desc) : null
      ]));
      if (canManage) {
        row.appendChild(el('div', { class: 'buff-ctrl' }, [
          el('button', { class: 'icon-btn', title: 'Baisser de 1 (ex : tu encaisses un coup)', onclick: () => this.changeBuff(b.id, -1) }, '▼'),
          el('span', { class: 'buff-val' }, String(b.value)),
          el('button', { class: 'icon-btn', title: 'Monter de 1', onclick: () => this.changeBuff(b.id, 1) }, '▲'),
          el('button', { class: 'icon-btn', title: 'Retirer ce buff', onclick: () => this.save(d => d.buffs = (d.buffs || []).filter(x => x.id !== b.id)) }, '✕')
        ]));
      } else {
        row.appendChild(el('span', { class: 'buff-val' }, String(b.value)));
      }
      buffBox.appendChild(row);
    }
    wrap.appendChild(buffBox);
    return wrap;
  },

  changeBuff(id, delta) {
    this.save(d => {
      const b = (d.buffs || []).find(x => x.id === id);
      if (b) b.value = Math.max(0, (b.value || 0) + delta);
    });
  },

  editSoul() {
    const soul = this.char.soul || { name: '', desc: '' };
    const overlay = this.modal('✨ Spécialisation d\'âme', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom (ex : Âme protectrice)', value: soul.name || '' });
      const desc = el('textarea', { class: 'text-input', rows: '5', placeholder: 'Ce qu\'elle permet (ex : une fois par combat, donne 5 PV de protection à un allié)' });
      desc.value = soul.desc || '';
      body.appendChild(el('label', {}, ['Nom', name]));
      body.appendChild(el('label', {}, ['Description', desc]));
      body.appendChild(el('button', { class: 'btn btn-primary', onclick: () => {
        this.save(d => d.soul = { name: name.value.trim(), desc: desc.value.trim() });
        overlay.remove();
      } }, 'Enregistrer'));
      setTimeout(() => name.focus(), 50);
    });
  },

  giveBuff() {
    const c = this.char;
    const targets = (AppState.charList || []).filter(x => x.id);
    if (!targets.length) { toast('Aucun personnage sur cette table.', 'warn'); return; }
    const overlay = this.modal('🎁 Donner un buff', body => {
      const target = el('select', {});
      for (const t of targets) target.appendChild(el('option', { value: t.id }, t.id === c.id ? `${t.name} (moi)` : t.name));
      const other = targets.find(t => t.id !== c.id);
      if (other) target.value = other.id;
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom du buff (ex : Bouclier d\'âme)', value: (c.soul && c.soul.name) || '' });
      const value = el('input', { type: 'number', min: '0', value: '5' });
      const desc = el('input', { type: 'text', class: 'text-input', placeholder: 'Effet (optionnel, ex : PV de protection)' });
      body.appendChild(el('label', {}, ['À qui ?', target]));
      body.appendChild(el('label', {}, ['Nom du buff', name]));
      body.appendChild(el('label', {}, ['Valeur (ex : 5 points de vie)', value]));
      body.appendChild(el('label', {}, ['Effet', desc]));
      body.appendChild(el('button', { class: 'btn btn-primary', onclick: async () => {
        if (!name.value.trim()) { toast('Donne un nom au buff.', 'warn'); return; }
        const t = targets.find(x => x.id === target.value);
        const buff = { id: uid(), name: name.value.trim(), value: Math.max(0, parseInt(value.value) || 0), desc: desc.value.trim(), from: c.name, ts: Date.now() };
        overlay.remove();
        await Backend.addBuff(t.id, buff);
        toast(`${buff.name} (${buff.value}) donné à ${t.name} !`, 'success');
        if (t.id === c.id && Backend.mode === 'local') { this.char.buffs = (this.char.buffs || []).concat([buff]); this.render(); }
      } }, 'Donner le buff'));
    });
  }
});
