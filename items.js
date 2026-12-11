// Objets spéciaux de l'inventaire : un objet peut devenir une arme
// (ex : bague créée par le MJ qui lance un sort, 1 charge = 1d6 dégâts).

Object.assign(Sheet, {

  renderItems(c, owner) {
    const wrap = el('div', { class: 'items-list' });
    const items = c.items || [];
    if (!items.length) wrap.appendChild(el('p', { class: 'muted' }, 'Aucun objet spécial. Ajoute ici un objet magique ou unique (bague, amulette, baguette…) : il peut même servir d\'arme.'));
    for (const it of items) wrap.appendChild(this.itemCard(it, owner));
    if (owner) wrap.appendChild(el('button', { class: 'btn small', onclick: () => this.editItem(null) }, '+ Ajouter un objet spécial'));
    return wrap;
  },

  itemCard(it, owner) {
    const card = el('div', { class: 'item-card' + (it.isWeapon ? ' weapon' : '') });
    const head = el('div', { class: 'item-head' }, [
      el('span', { class: 'item-icon' }, it.isWeapon ? '⚔' : '💎'),
      el('b', { class: 'item-name' }, it.name),
      it.isWeapon ? el('span', { class: 'item-dmg' }, this.itemDamageText(it)) : null
    ]);
    card.appendChild(head);
    if (it.desc) card.appendChild(el('div', { class: 'item-desc' }, it.desc));
    if (it.file) card.appendChild(el('div', { class: 'item-file' }, Files.thumb(it.file)));

    const actions = el('div', { class: 'item-actions' });
    if (it.chargesMax) {
      const pips = el('div', { class: 'item-charges', title: 'Charges' });
      for (let i = 0; i < it.chargesMax; i++) pips.appendChild(el('span', { class: 'charge' + (i < it.charges ? ' on' : '') }));
      actions.appendChild(el('span', { class: 'muted' }, 'Charges'));
      actions.appendChild(pips);
      actions.appendChild(el('span', { class: 'item-charge-txt' }, `${it.charges}/${it.chargesMax}`));
      if (owner) {
        actions.appendChild(el('button', { class: 'icon-btn', title: 'Retirer une charge', onclick: () => this.setCharges(it.id, it.charges - 1) }, '▼'));
        actions.appendChild(el('button', { class: 'icon-btn', title: 'Ajouter une charge', onclick: () => this.setCharges(it.id, it.charges + 1) }, '▲'));
        actions.appendChild(el('button', { class: 'btn small', onclick: () => this.setCharges(it.id, it.chargesMax) }, 'Recharger'));
      }
    }
    if (owner) {
      const spacer = el('span', { class: 'spacer' });
      actions.appendChild(spacer);
      if (it.isWeapon) actions.appendChild(el('button', { class: 'btn small btn-primary', onclick: () => this.useItem(it) }, it.chargesMax ? '⚡ Utiliser' : '⚔ Attaquer'));
      actions.appendChild(el('button', { class: 'icon-btn', title: 'Modifier', onclick: () => this.editItem(it) }, '✎'));
      actions.appendChild(el('button', { class: 'icon-btn', title: 'Supprimer', onclick: () => this.confirmRemove(it.name, d => d.items = d.items.filter(x => x.id !== it.id), it.file) }, '✕'));
    }
    if (actions.children.length) card.appendChild(actions);
    return card;
  },

  itemDamageText(it) {
    const per = it.chargesMax && it.perCharge ? ' par charge' : '';
    const bonus = it.damageBonus ? ` ${fmtMod(it.damageBonus)}` : '';
    return `${it.damageDice}${bonus} ${damagePhrase(it.damageType)}${per}`;
  },

  setCharges(id, n) {
    this.save(d => {
      const it = (d.items || []).find(x => x.id === id);
      if (it) it.charges = Math.max(0, Math.min(it.chargesMax || 0, n));
    });
  },

  // Utiliser l'objet : choix du nombre de charges, puis jet (attaque éventuelle + dégâts)
  useItem(it) {
    const m = /^(\d+)d(\d+)$/i.exec(it.damageDice || '');
    if (!m) { toast('Formule de dégâts invalide : modifie l\'objet (ex : 1d6).', 'warn'); return; }
    const baseCount = parseInt(m[1]), sides = parseInt(m[2]);
    const fire = (charges) => {
      const count = it.perCharge && it.chargesMax ? baseCount * charges : baseCount;
      const weapon = {
        name: it.name, damageDice: `${count}d${sides}`, damageType: it.damageType,
        damageBonus: it.damageBonus || 0, attackBonus: it.attackBonus || 0, range: it.range || 'ranged'
      };
      if (it.chargesMax) this.setCharges(it.id, it.charges - charges);
      DiceTray.open = true; DiceTray.render();
      if (it.attackRoll) {
        DiceTray.performWeaponAttack(weapon, this.char.name);
      } else {
        DiceTray.count = count; DiceTray.sides = sides; DiceTray.modifier = it.damageBonus || 0; DiceTray.mode = 'normal';
        DiceTray.label = `${it.name}${charges > 1 ? ` (${charges} charges)` : ''} : ${count}d${sides} ${damagePhrase(it.damageType)}`;
        DiceTray.performRoll();
      }
    };
    if (!it.chargesMax) { fire(0); return; }
    if (it.charges <= 0) { toast(`${it.name} n'a plus de charge. Clique sur « Recharger » quand le MJ le dit.`, 'warn'); return; }
    if (!it.perCharge || it.charges === 1) { fire(1); return; }
    const overlay = this.modal(`⚡ ${it.name}`, body => {
      body.appendChild(el('p', {}, `Combien de charges veux-tu mettre ? Chaque charge = ${it.damageDice} ${damagePhrase(it.damageType)}.`));
      const row = el('div', { class: 'adv-row' });
      for (let n = 1; n <= it.charges; n++) {
        row.appendChild(el('button', { class: 'adv-btn', onclick: () => { overlay.remove(); fire(n); } }, `${n} charge${n > 1 ? 's' : ''} → ${baseCount * n}d${sides}`));
      }
      body.appendChild(row);
    });
  },

  editItem(existing) {
    const it = existing ? { ...existing } : { name: '', desc: '', isWeapon: false, damageDice: '1d6', damageType: 'force', range: 'ranged', attackRoll: false, attackBonus: 0, damageBonus: 0, chargesMax: null, charges: 0, perCharge: true };
    const overlay = this.modal(existing ? `Modifier : ${existing.name}` : 'Nouvel objet spécial', body => {
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom (ex : Bague de foudre)', value: it.name });
      const desc = el('textarea', { class: 'text-input', rows: '3', placeholder: 'Description (ex : créée par le MJ, lance un éclair)' });
      desc.value = it.desc || '';
      body.appendChild(el('label', {}, ['Nom', name]));
      body.appendChild(el('label', {}, ['Description', desc]));
      const pick = Files.picker(it.file);
      body.appendChild(pick.root);

      const isWeapon = el('input', { type: 'checkbox' });
      isWeapon.checked = !!it.isWeapon;
      body.appendChild(el('label', { class: 'check-line' }, [isWeapon, ' ⚔ Cet objet peut attaquer / faire des dégâts']));

      const wzone = el('div', { class: 'item-weapon-zone' + (it.isWeapon ? '' : ' hidden') });
      isWeapon.addEventListener('change', () => wzone.classList.toggle('hidden', !isWeapon.checked));
      const dice = el('input', { type: 'text', class: 'text-input', placeholder: 'ex : 1d6', value: it.damageDice || '1d6' });
      const type = this.selectFrom(DATA.damageTypes.map(t => ({ v: t.index, l: t.name })), it.damageType || 'force', () => { });
      const range = el('select', { class: 'text-input' }, [el('option', { value: 'ranged' }, 'À distance'), el('option', { value: 'melee' }, 'Corps à corps')]);
      range.value = it.range || 'ranged';
      const dmgBonus = el('input', { type: 'number', value: String(it.damageBonus || 0) });
      const atkRoll = el('input', { type: 'checkbox' });
      atkRoll.checked = !!it.attackRoll;
      const atkBonus = el('input', { type: 'number', value: String(it.attackBonus || 0) });
      const hasCharges = el('input', { type: 'checkbox' });
      hasCharges.checked = !!it.chargesMax;
      const chargesMax = el('input', { type: 'number', min: '1', max: '20', value: String(it.chargesMax || 3) });
      const perCharge = el('input', { type: 'checkbox' });
      perCharge.checked = it.perCharge !== false;
      const czone = el('div', { class: 'item-sub' + (it.chargesMax ? '' : ' hidden') }, [
        el('label', {}, ['Nombre de charges maximum', chargesMax]),
        el('label', { class: 'check-line' }, [perCharge, ' Chaque charge ajoute un dé (2 charges = 2 fois les dés)'])
      ]);
      hasCharges.addEventListener('change', () => czone.classList.toggle('hidden', !hasCharges.checked));
      const azone = el('div', { class: 'item-sub' + (it.attackRoll ? '' : ' hidden') }, [el('label', {}, ['Bonus d\'attaque', atkBonus])]);
      atkRoll.addEventListener('change', () => azone.classList.toggle('hidden', !atkRoll.checked));

      wzone.appendChild(el('div', { class: 'item-grid' }, [
        el('label', {}, ['Dés de dégâts', dice]),
        el('label', {}, ['Type de dégâts', type]),
        el('label', {}, ['Portée', range]),
        el('label', {}, ['Bonus de dégâts', dmgBonus])
      ]));
      wzone.appendChild(el('label', { class: 'check-line' }, [hasCharges, ' ⚡ Fonctionne avec des charges']));
      wzone.appendChild(czone);
      wzone.appendChild(el('label', { class: 'check-line' }, [atkRoll, ' 🎯 Faire d\'abord un jet d\'attaque (d20)']));
      wzone.appendChild(azone);
      body.appendChild(wzone);

      const saveBtn = el('button', { class: 'btn btn-primary', onclick: () => Files.busy(saveBtn, async () => {
        if (!name.value.trim()) { toast('Donne un nom à l\'objet.', 'warn'); return; }
        if (isWeapon.checked && !/^\d+d\d+$/i.test(dice.value.trim())) { toast('Les dés doivent être au format « 1d6 ».', 'warn'); return; }
        const max = isWeapon.checked && hasCharges.checked ? Math.max(1, Math.min(20, parseInt(chargesMax.value) || 1)) : null;
        const file = await pick.commit();
        const next = {
          ...it, file, id: it.id || uid(), name: name.value.trim(), desc: desc.value.trim(),
          isWeapon: isWeapon.checked, damageDice: dice.value.trim().toLowerCase(), damageType: type.value, range: range.value,
          damageBonus: parseInt(dmgBonus.value) || 0, attackRoll: atkRoll.checked, attackBonus: parseInt(atkBonus.value) || 0,
          chargesMax: max, perCharge: perCharge.checked,
          charges: max ? (existing && existing.chargesMax ? Math.min(existing.charges, max) : max) : 0
        };
        await this.save(d => {
          d.items = d.items || [];
          const i = d.items.findIndex(x => x.id === next.id);
          if (i >= 0) d.items[i] = next; else d.items.push(next);
        });
        pick.cleanup(file);
        overlay.remove();
      }) }, existing ? 'Enregistrer' : 'Ajouter à mon inventaire');
      body.appendChild(saveBtn);
      setTimeout(() => name.focus(), 50);
    });
  }
});
