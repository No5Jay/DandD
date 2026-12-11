// Équipement du personnage : un objet = une ligne avec quantité, description
// et image, comme les armes (avant : un grand texte libre).

// « Torche (10) », « 20 flèches », « Potion x2 » → { name, qty }
function parseGearLine(line) {
  let name = line.trim().replace(/^[-•*]\s*/, ''), qty = 1, desc = '', m;
  if ((m = /^(.+?)\s*\((\d{1,4})\)$/.exec(name))) { name = m[1]; qty = +m[2]; }
  else if ((m = /^(.+?)\s*[x×]\s?(\d{1,4})$/i.exec(name))) { name = m[1]; qty = +m[2]; }
  else if ((m = /^(\d{1,4})\s*[x×]?\s+(.+)$/i.exec(name))) { qty = +m[1]; name = m[2]; }
  if (name.length > 70) { desc = name; name = name.slice(0, 60).replace(/\s+\S*$/, '') + '…'; }
  name = name.charAt(0).toUpperCase() + name.slice(1);
  return { name, qty: Math.max(1, qty), desc };
}

// Transforme l'ancien texte libre en lignes d'équipement. Les objets déjà
// présents dans les armes ou les objets spéciaux ne sont pas répétés.
function gearFromNotes(char) {
  const known = new Set([...(char.items || []), ...(char.weapons || [])].map(x => String(x.name || '').trim().toLowerCase()));
  const out = [];
  String(char.inventoryNotes || '').split('\n').forEach((line, i) => {
    if (!line.trim() || /:\s*$/.test(line)) return; // ligne vide ou titre (« Trésor : »)
    const g = parseGearLine(line);
    if (g.qty === 1 && known.has(g.name.toLowerCase())) return;
    out.push({ id: 'g' + i, ...g });
  });
  return out;
}

Object.assign(Sheet, {
  renderGear(c, owner) {
    const wrap = el('div', { class: 'weapons-list' });
    const gear = c.gear || [];
    if (!gear.length) wrap.appendChild(el('p', { class: 'muted' }, 'Aucun objet pour le moment.'));
    for (const g of gear) {
      const row = el('div', { class: 'weapon-row gear-row' });
      if (g.file && g.file.type === 'image') row.appendChild(Files.thumb(g.file, 'small'));
      else row.appendChild(el('span', { class: 'weapon-range-icon' }, '🎒'));
      const txt = el('div', { class: 'gear-text' }, [el('span', { class: 'weapon-name' }, g.name)]);
      if (!owner && g.qty !== 1) txt.appendChild(el('span', { class: 'weapon-damage' }, ` × ${g.qty}`));
      if (g.desc) txt.appendChild(el('div', { class: 'item-desc' }, g.desc));
      if (g.file && g.file.type !== 'image') txt.appendChild(el('div', {}, Files.thumb(g.file)));
      row.appendChild(txt);
      if (owner) {
        row.appendChild(el('div', { class: 'gear-qty' }, [
          el('button', { class: 'icon-btn', title: 'Un de moins', onclick: () => this.setGearQty(g.id, -1) }, '−'),
          el('b', {}, String(g.qty)),
          el('button', { class: 'icon-btn', title: 'Un de plus', onclick: () => this.setGearQty(g.id, 1) }, '+')
        ]));
        row.appendChild(el('button', { class: 'icon-btn', title: 'Modifier', onclick: () => this.editGear(g) }, '✎'));
        row.appendChild(el('button', { class: 'icon-btn', title: 'Supprimer', onclick: () => this.confirmRemove(g.name, d => d.gear = d.gear.filter(x => x.id !== g.id), g.file) }, '✕'));
      }
      wrap.appendChild(row);
    }
    if (owner) wrap.appendChild(el('button', { class: 'btn small', onclick: () => this.editGear(null) }, '+ Ajouter un objet'));
    return wrap;
  },

  setGearQty(id, delta) {
    const g = (this.char.gear || []).find(x => x.id === id);
    if (!g || g.qty + delta < 0) return;
    this.save(d => { const x = d.gear.find(y => y.id === id); x.qty += delta; });
  },

  confirmRemove(name, mutator, file) {
    const ov = this.modal('Supprimer cet objet ?', b => {
      b.appendChild(el('p', {}, `« ${name} » sera retiré de ton inventaire.`));
      b.appendChild(el('button', { class: 'btn btn-danger', onclick: async () => { ov.remove(); await this.save(mutator); Files.remove(file); } }, 'Supprimer'));
    });
  },

  gearInfo(eq) {
    const parts = [];
    if (eq.armor_class) {
      const a = eq.armor_class;
      parts.push(eq.armor_category === 'Bouclier' ? `CA +${a.base}` : `CA ${a.base}${a.dex_bonus ? ' + Dex' + (a.max_bonus ? ` (max ${a.max_bonus})` : '') : ''}`);
    }
    if (eq.desc) parts.push(Array.isArray(eq.desc) ? eq.desc.join('\n') : eq.desc);
    return parts.join('\n');
  },

  editGear(existing) {
    const g = existing || { name: '', qty: 1, desc: '' };
    const overlay = this.modal(existing ? `Modifier : ${existing.name}` : 'Ajouter un objet', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Potion de soins', value: g.name });
      const qty = el('input', { type: 'number', min: '0', max: '9999', value: String(g.qty) });
      const desc = el('textarea', { class: 'text-input', rows: '3', placeholder: "À quoi il sert, d'où il vient…" });
      desc.value = g.desc || '';
      if (!existing) {
        const select = el('select', { class: 'text-input' }, [el('option', { value: '' }, '— Écrire moi-même —')]);
        for (const cat of ["Équipement d'aventurier", 'Armure', 'Outils', 'Montures et véhicules']) {
          const list = DATA.equipment.filter(e => e.category === cat).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
          select.appendChild(el('optgroup', { label: cat }, list.map(e => el('option', { value: e.index }, e.name))));
        }
        select.addEventListener('change', () => {
          const eq = getEquipment(select.value);
          if (!eq) return;
          name.value = eq.name; desc.value = this.gearInfo(eq);
        });
        body.appendChild(el('label', {}, ['Depuis la liste D&D', select]));
      }
      body.appendChild(el('label', {}, ['Nom', name]));
      body.appendChild(el('label', {}, ['Quantité', qty]));
      body.appendChild(el('label', {}, ['Description', desc]));
      const pick = Files.picker(g.file);
      body.appendChild(pick.root);
      const btn = el('button', { class: 'btn btn-primary', onclick: () => Files.busy(btn, async () => {
        if (!name.value.trim()) { toast("Donne un nom à l'objet.", 'warn'); return; }
        const file = await pick.commit();
        const q = parseInt(qty.value);
        const next = { ...g, id: g.id || uid(), name: name.value.trim(), qty: isNaN(q) ? 1 : Math.max(0, Math.min(9999, q)), desc: desc.value.trim(), file };
        await this.save(d => {
          d.gear = d.gear || [];
          const i = d.gear.findIndex(x => x.id === next.id);
          if (i >= 0) d.gear[i] = next; else d.gear.push(next);
        });
        pick.cleanup(file);
        overlay.remove();
      }) }, existing ? 'Enregistrer' : 'Ajouter à mon équipement');
      body.appendChild(btn);
    });
  },

  // Image ou fichier d'une arme (sans toucher à ses dégâts)
  weaponFile(index) {
    const w = this.char.weapons[index];
    const overlay = this.modal(`Image : ${w.name}`, body => {
      const pick = Files.picker(w.file);
      body.appendChild(pick.root);
      const btn = el('button', { class: 'btn btn-primary', onclick: () => Files.busy(btn, async () => {
        const file = await pick.commit();
        await this.save(d => { if (d.weapons[index] && d.weapons[index].name === w.name) d.weapons[index].file = file; });
        pick.cleanup(file);
        overlay.remove();
      }) }, 'Enregistrer');
      body.appendChild(btn);
    });
  }
});
