// Fiche de personnage : affichage, édition, montée de niveau
const Sheet = {
  char: null,
  unsub: null,
  activeTab: 'main',
  editing: false,

  mount(root, charId, onBack) {
    this.root = root;
    this.onBack = onBack;
    this.activeTab = 'main';
    this.editing = false;
    if (this.unsub) this.unsub();
    this.unsub = Backend.subscribeCharacter(charId, c => { this.char = c; AppState.currentCharacter = c; this.render(); });
  },
  destroy() { if (this.unsub) this.unsub(); this.unsub = null; AppState.currentCharacter = null; },

  isOwner() { return this.char && this.char.owner === AppState.pseudo; },

  async save(mutator) {
    // this.char peut provenir d'un instantané figé (db) : on clone en
    // profondeur avant de le modifier, jamais l'objet reçu directement.
    const draft = JSON.parse(JSON.stringify(this.char));
    mutator(draft);
    this.char = draft;
    await Backend.saveCharacter(draft);
    this.render();
  },

  // Sauvegarde sans re-rendu : pour l'auto-sauvegarde pendant la frappe
  // dans un champ texte, pour ne jamais couper le focus de l'utilisateur.
  async saveQuiet(mutator) {
    const draft = JSON.parse(JSON.stringify(this.char));
    mutator(draft);
    this.char = draft;
    await Backend.saveCharacter(draft);
  },

  autosaveField(el, setter) {
    const debounced = debounce(() => this.saveQuiet(c => setter(c, el.value)), 600);
    el.addEventListener('input', debounced);
    el.addEventListener('change', () => this.save(c => setter(c, el.value)));
  },

  quickRoll(label, modifier, sides = 20) {
    DiceTray.count = 1; DiceTray.sides = sides; DiceTray.modifier = modifier; DiceTray.mode = 'normal'; DiceTray.label = label;
    DiceTray.open = true; DiceTray.render();
    DiceTray.performRoll();
  },

  render() {
    if (!this.root) return;
    this.root.innerHTML = '';
    if (!this.char) { this.root.appendChild(el('p', {}, 'Chargement…')); return; }
    const c = this.char;
    const owner = this.isOwner();

    if (this.editing) {
      if (!this._editorRoot) this._editorRoot = el('div', {});
      this.root.appendChild(this._editorRoot);
      Editor.open(this._editorRoot, c, async (updated) => {
        await Backend.saveCharacter(updated);
        this.char = updated;
        this.editing = false;
        toast('Fiche mise à jour.', 'success');
        this.render();
      }, () => { this.editing = false; this.render(); });
      return;
    }

    const d = derivedStats(c);
    const race = getRace(c.raceIndex);
    const sub = c.subraceIndex ? getSubrace(c.raceIndex, c.subraceIndex) : null;
    const cls = getClass(c.classIndex);
    const subcls = c.subclassIndex ? getSubclass(c.classIndex, c.subclassIndex) : null;

    const head = el('div', { class: 'sheet-head' });
    head.appendChild(el('button', { class: 'btn', onclick: () => this.onBack() }, '← Table'));
    const titleBlock = el('div', { class: 'sheet-title-block' });
    titleBlock.appendChild(el('h1', { class: 'sheet-name' }, c.name));
    titleBlock.appendChild(el('div', { class: 'sheet-sub' }, `${sub ? sub.name : race.name} · ${subcls ? subcls.name : cls.name} · Niveau ${c.level} · ${c.owner}`));
    head.appendChild(titleBlock);
    if (owner) {
      head.appendChild(el('button', { class: 'btn', onclick: () => { this.editing = true; this.render(); } }, '✏ Modifier'));
      head.appendChild(el('button', { class: 'btn btn-primary', onclick: () => this.openLevelUp() }, '⬆ Niveau supérieur'));
      const chooseAt = subclassChoiceLevel(c.classIndex);
      if (!c.subclassIndex && chooseAt !== null && c.level >= chooseAt) head.appendChild(el('button', { class: 'btn btn-glow', onclick: () => this.openSubclassChoice() }, '⭐ Choisir ma spé'));
      head.appendChild(el('button', { class: 'btn btn-danger', onclick: () => this.confirmDelete() }, '🗑'));
    }
    this.root.appendChild(head);

    const tabs = el('div', { class: 'sheet-tabs' });
    for (const [key, label] of [['main', 'Fiche'], ['spells', 'Sorts'], ['inventory', 'Inventaire'], ['background', 'Historique'], ['notes', 'Notes']]) {
      if (key === 'spells' && !d.spellcasting) continue;
      tabs.appendChild(el('button', { class: 'tab-btn' + (this.activeTab === key ? ' active' : ''), onclick: () => { this.activeTab = key; this.render(); } }, label));
    }
    this.root.appendChild(tabs);

    const body = el('div', { class: 'sheet-body fade-in' });
    if (this.activeTab === 'main') this.renderMain(body, c, d, owner);
    else if (this.activeTab === 'spells') this.renderSpells(body, c, d, owner);
    else if (this.activeTab === 'inventory') this.renderInventory(body, c, owner);
    else if (this.activeTab === 'background') this.renderBackground(body, c, owner);
    else if (this.activeTab === 'notes') this.renderNotes(body, c, owner);
    this.root.appendChild(body);
  },

  renderMain(body, c, d, owner) {
    const top = el('div', { class: 'stat-row' });
    top.appendChild(this.statBox('CA', d.ac, owner ? () => this.editAC() : null));
    top.appendChild(this.statBox('Initiative', fmtMod(d.initiative), owner ? () => this.quickRoll('Initiative', d.initiative) : null));
    top.appendChild(this.statBox('Vitesse', fmtMeters(c.speed)));
    top.appendChild(this.statBox('Bonus maîtrise', fmtMod(d.profBonus)));
    top.appendChild(this.statBox('Perception passive', d.passivePerception));
    top.appendChild(this.hpBox(c, owner));
    body.appendChild(top);
    body.appendChild(this.renderSoul(c, owner || isGameMaster(AppState.pseudo)));

    const cols = el('div', { class: 'sheet-columns' });

    const abilCol = el('div', { class: 'sheet-col' });
    abilCol.appendChild(el('h3', {}, 'Caractéristiques'));
    const abilGrid = el('div', { class: 'ability-grid' });
    for (const a of ABILITY_ORDER) {
      const mod = abilityMod(c.abilities[a]);
      const box = el('div', { class: 'ability-box clickable' });
      box.appendChild(el('div', { class: 'ability-name' }, ABILITY_NAMES[a]));
      box.appendChild(el('div', { class: 'ability-val' }, String(c.abilities[a])));
      box.appendChild(el('div', { class: 'ability-bonus' }, fmtMod(mod)));
      if (owner) box.addEventListener('click', () => this.quickRoll(`Test de ${ABILITY_NAMES[a]}`, mod));
      abilGrid.appendChild(box);
    }
    abilCol.appendChild(abilGrid);

    abilCol.appendChild(el('h3', {}, 'Jets de sauvegarde'));
    const savesList = el('div', { class: 'stat-list' });
    for (const s of d.saves) {
      const row = el('div', { class: 'stat-list-row' + (s.proficient ? ' proficient' : '') });
      row.appendChild(el('span', { class: 'prof-dot' + (s.proficient ? ' on' : '') }));
      row.appendChild(el('span', { class: 'stat-list-name' }, ABILITY_NAMES[s.ability]));
      row.appendChild(el('span', { class: 'stat-list-mod' }, fmtMod(s.mod)));
      if (owner) row.addEventListener('click', () => this.quickRoll(`Sauvegarde de ${ABILITY_NAMES[s.ability]}`, s.mod));
      savesList.appendChild(row);
    }
    abilCol.appendChild(savesList);
    cols.appendChild(abilCol);

    const skillCol = el('div', { class: 'sheet-col' });
    skillCol.appendChild(el('h3', {}, 'Compétences'));
    const skillList = el('div', { class: 'stat-list' });
    for (const s of d.skills) {
      const row = el('div', { class: 'stat-list-row' + (s.proficient ? ' proficient' : '') });
      row.appendChild(el('span', { class: 'prof-dot' + (s.proficient ? ' on' : '') + (s.expertise ? ' expert' : '') }));
      row.appendChild(el('span', { class: 'stat-list-name' }, `${s.name} (${s.ability.toUpperCase()})`));
      row.appendChild(el('span', { class: 'stat-list-mod' }, fmtMod(s.mod)));
      row.addEventListener('click', () => owner && this.quickRoll(s.name, s.mod));
      skillList.appendChild(row);
    }
    skillCol.appendChild(skillList);
    cols.appendChild(skillCol);

    const featCol = el('div', { class: 'sheet-col' });
    featCol.appendChild(el('h3', {}, 'Aptitudes & Dons'));
    const raceCombo = raceTraitsCombined(c.raceIndex, c.subraceIndex);
    for (const t of raceCombo.traits) featCol.appendChild(this.featureBlock(t.name, t.desc, 'Race'));
    for (const f of d.features) {
      const onDelete = f.customId && owner ? () => this.save(x => x.customFeatures = x.customFeatures.filter(cf => cf.id !== f.customId)) : null;
      featCol.appendChild(this.featureBlock(f.name, f.desc, f.source + (f.customId ? ` · niv ${f.level}` : ''), onDelete));
    }
    if (owner) {
      const mySub = c.subclassIndex ? getSubclass(c.classIndex, c.subclassIndex) : null;
      featCol.appendChild(el('div', { class: 'feat-actions' }, [
        el('button', { class: 'btn small', onclick: () => this.openAddFeature() }, '+ Ajouter une capacité / un don'),
        mySub ? el('a', { class: 'btn small', href: mySub.link, target: '_blank', rel: 'noopener' }, '📖 Règles de ma spé') : null
      ]));
    }
    cols.appendChild(featCol);

    body.appendChild(cols);
  },

  statBox(label, value, onClick) {
    const box = el('div', { class: 'mini-stat' + (onClick ? ' clickable' : '') }, [
      el('div', { class: 'mini-stat-val' }, String(value)),
      el('div', { class: 'mini-stat-label' }, label)
    ]);
    if (onClick) box.addEventListener('click', onClick);
    return box;
  },

  hpBox(c, owner) {
    const box = el('div', { class: 'mini-stat hp-box' });
    box.appendChild(el('div', { class: 'mini-stat-label' }, 'Points de vie'));
    const bar = el('div', { class: 'hp-bar' });
    const pct = Math.max(0, Math.min(100, (c.hp.current / c.hp.max) * 100));
    bar.appendChild(el('div', { class: 'hp-bar-fill', style: `width:${pct}%` }));
    box.appendChild(bar);
    const row = el('div', { class: 'hp-row' });
    if (owner) {
      row.appendChild(el('button', { class: 'icon-btn', onclick: () => this.save(c => c.hp.current = Math.max(0, c.hp.current - 1)) }, '−'));
      row.appendChild(el('span', {}, `${c.hp.current} / ${c.hp.max}${c.hp.temp ? ` (+${c.hp.temp})` : ''}`));
      row.appendChild(el('button', { class: 'icon-btn', onclick: () => this.save(c => c.hp.current = Math.min(c.hp.max, c.hp.current + 1)) }, '+'));
    } else {
      row.appendChild(el('span', {}, `${c.hp.current} / ${c.hp.max}`));
    }
    box.appendChild(row);
    if (owner) {
      const dmgInput = el('input', { type: 'number', class: 'dice-num', placeholder: 'dégâts/soin' });
      const applyBtn = el('button', { class: 'btn small', onclick: () => { const v = parseInt(dmgInput.value) || 0; this.save(c => { c.hp.current = Math.max(0, Math.min(c.hp.max, c.hp.current + v)); }); dmgInput.value = ''; } }, 'Appliquer');
      box.appendChild(el('div', { class: 'hp-apply' }, [dmgInput, applyBtn]));
      box.appendChild(el('button', { class: 'btn small', onclick: () => this.rollHitDie() }, `Dé de vie (d${getClass(c.classIndex).hit_die}, ${c.hitDiceTotal - c.hitDiceUsed}/${c.hitDiceTotal})`));
      box.appendChild(el('button', { class: 'btn small', onclick: () => this.longRest() }, 'Repos long'));
    }
    return box;
  },

  rollHitDie() {
    const c = this.char;
    if (c.hitDiceUsed >= c.hitDiceTotal) { toast('Plus de dé de vie disponible.', 'warn'); return; }
    const cls = getClass(c.classIndex);
    const conMod = abilityMod(c.abilities.con);
    const roll = rollDie(cls.hit_die);
    const heal = Math.max(1, roll + conMod);
    this.save(c => { c.hitDiceUsed++; c.hp.current = Math.min(c.hp.max, c.hp.current + heal); });
    toast(`Dé de vie : ${roll} + ${conMod} = ${heal} PV récupérés.`);
  },

  longRest() {
    this.save(c => {
      c.hp.current = c.hp.max;
      c.hitDiceUsed = Math.max(0, c.hitDiceUsed - Math.max(1, Math.floor(c.hitDiceTotal / 2)));
      c.spellSlotsUsed = {};
      c.deathSaves = { success: 0, fail: 0 };
    });
    toast('Repos long terminé : PV et emplacements de sort restaurés.');
  },

  editAC() {
    const c = this.char;
    const armors = DATA.equipment.filter(e => e.category === 'Armure');
    const overlay = this.modal('Classe d\'armure', body => {
      body.appendChild(el('label', {}, ['Armure équipée', this.selectFrom(armors.map(a => ({ v: a.index, l: a.name })), c.equippedArmorIndex, v => this.save(c => c.equippedArmorIndex = v || null))]));
      const shieldCb = el('input', { type: 'checkbox' }); shieldCb.checked = !!c.equippedShieldEquipped;
      shieldCb.addEventListener('change', () => this.save(c => c.equippedShieldEquipped = shieldCb.checked));
      body.appendChild(el('label', {}, [shieldCb, ' Bouclier équipé (+2)']));
      const manual = el('input', { type: 'number', class: 'dice-num', placeholder: 'Forcer une valeur (optionnel)' });
      if (c.manualAC !== null && c.manualAC !== undefined) manual.value = c.manualAC;
      manual.addEventListener('change', () => this.save(c => c.manualAC = manual.value ? parseInt(manual.value) : null));
      body.appendChild(el('label', {}, ['CA manuelle (remplace le calcul)', manual]));
    });
  },

  renderWeapons(c, owner) {
    const wrap = el('div', { class: 'weapons-list' });
    for (let i = 0; i < c.weapons.length; i++) {
      const w = c.weapons[i];
      const row = el('div', { class: 'weapon-row' });
      row.appendChild(el('span', { class: 'weapon-range-icon' }, w.range === 'ranged' ? '🏹' : '🗡'));
      row.appendChild(el('span', { class: 'weapon-name' }, w.name));
      row.appendChild(el('span', { class: 'weapon-damage' }, formatWeaponDamage(w)));
      if (owner) {
        row.appendChild(el('button', { class: 'btn small btn-primary', onclick: () => this.attackWithWeapon(w) }, '⚔ Attaquer'));
        row.appendChild(el('button', { class: 'btn small', onclick: () => this.rollDamage(w) }, 'Dégâts seuls'));
        row.appendChild(el('button', { class: 'icon-btn', onclick: () => this.save(c => c.weapons.splice(i, 1)) }, '✕'));
      }
      wrap.appendChild(row);
    }
    for (const it of (c.items || []).filter(x => x.isWeapon)) {
      const row = el('div', { class: 'weapon-row item-weapon' });
      row.appendChild(el('span', { class: 'weapon-range-icon' }, '💎'));
      row.appendChild(el('span', { class: 'weapon-name' }, it.name));
      row.appendChild(el('span', { class: 'weapon-damage' }, this.itemDamageText(it) + (it.chargesMax ? ` · ${it.charges}/${it.chargesMax} charges` : '')));
      if (owner) row.appendChild(el('button', { class: 'btn small btn-primary', onclick: () => this.useItem(it) }, it.chargesMax ? '⚡ Utiliser' : '⚔ Attaquer'));
      wrap.appendChild(row);
    }
    if (owner) {
      wrap.appendChild(el('button', { class: 'btn small', onclick: () => this.addWeapon() }, '+ Ajouter une arme'));
    }
    return wrap;
  },

  attackWithWeapon(w) {
    if (!w.damageDice) { toast("Cette arme n'a pas de formule de dégâts valide (édite-la pour l'ajouter).", 'warn'); return; }
    DiceTray.open = true; DiceTray.render();
    DiceTray.performWeaponAttack(w, this.char.name);
  },

  rollDamage(w) {
    if (!w.damageDice) { toast('Formule de dégâts invalide.', 'warn'); return; }
    const m = /^(\d+)d(\d+)/.exec(w.damageDice);
    if (!m) { toast('Formule de dégâts invalide.', 'warn'); return; }
    DiceTray.count = parseInt(m[1]); DiceTray.sides = parseInt(m[2]); DiceTray.modifier = w.damageBonus || 0; DiceTray.mode = 'normal'; DiceTray.label = `Dégâts : ${w.name} (${formatWeaponDamage(w)})`;
    DiceTray.open = true; DiceTray.render();
    DiceTray.performRoll();
  },

  addWeapon() {
    const weapons = DATA.equipment.filter(e => e.category === 'Arme');
    let mode = 'list';
    const overlay = this.modal('Ajouter une arme', body => {
      const tabs = el('div', { class: 'adv-row' });
      const listBtn = el('button', { class: 'adv-btn' + (mode === 'list' ? ' active' : ''), onclick: () => { mode = 'list'; rerender(); } }, 'Depuis la liste');
      const customBtn = el('button', { class: 'adv-btn' + (mode === 'custom' ? ' active' : ''), onclick: () => { mode = 'custom'; rerender(); } }, 'Personnalisée (MJ)');
      tabs.appendChild(listBtn); tabs.appendChild(customBtn);
      body.appendChild(tabs);
      const zone = el('div', {});
      body.appendChild(zone);

      const rerender = () => {
        zone.innerHTML = '';
        listBtn.classList.toggle('active', mode === 'list');
        customBtn.classList.toggle('active', mode === 'custom');
        if (mode === 'list') {
          const select = this.selectFrom(weapons.map(w => ({ v: w.index, l: w.name })), null, () => { });
          zone.appendChild(select);
          zone.appendChild(el('button', {
            class: 'btn btn-primary', onclick: () => {
              if (!select.value) { toast('Choisis une arme dans la liste.', 'warn'); return; }
              const eq = getEquipment(select.value);
              const abilMod = eq.properties.includes('Finesse') ? Math.max(abilityMod(this.char.abilities.str), abilityMod(this.char.abilities.dex)) : (eq.weapon_range === 'À distance' ? abilityMod(this.char.abilities.dex) : abilityMod(this.char.abilities.str));
              const profBonus = proficiencyBonus(this.char.level);
              this.save(c => c.weapons.push({
                name: eq.name, damageDice: eq.damage_dice, damageType: eq.damage_type,
                bonusDice: null, bonusType: null,
                range: eq.weapon_range === 'À distance' ? 'ranged' : 'melee',
                attackBonus: abilMod + profBonus, damageBonus: abilMod
              }));
              overlay.remove();
            }
          }, 'Ajouter'));
        } else {
          const nameInput = el('input', { type: 'text', class: 'text-input', placeholder: "Nom de l'arme (ex : Lame du Crépuscule)" });
          const diceInput = el('input', { type: 'text', class: 'text-input', placeholder: 'Dé de dégâts (ex : 1d8)' });
          const typeSelect = this.selectFrom(DATA.damageTypes.map(t => ({ v: t.index, l: t.name })), 'slashing', () => { });
          const bonusDiceInput = el('input', { type: 'text', class: 'text-input', placeholder: 'Dégâts bonus (ex : 1d6, optionnel)' });
          const bonusTypeSelect = this.selectFrom(DATA.damageTypes.map(t => ({ v: t.index, l: t.name })), 'fire', () => { });
          const rangeSelect = el('select', { class: 'text-input' }, [el('option', { value: 'melee' }, 'Corps à corps'), el('option', { value: 'ranged' }, 'À distance')]);
          const atkInput = el('input', { type: 'number', class: 'text-input', placeholder: "Bonus d'attaque (ex : 5)", value: '0' });
          const dmgBonusInput = el('input', { type: 'number', class: 'text-input', placeholder: 'Bonus de dégâts (ex : 3)', value: '0' });
          zone.appendChild(el('label', {}, ['Nom', nameInput]));
          zone.appendChild(el('label', {}, ['Portée', rangeSelect]));
          zone.appendChild(el('label', {}, ['Dé de dégâts', diceInput]));
          zone.appendChild(el('label', {}, ['Type de dégâts', typeSelect]));
          zone.appendChild(el('label', {}, ['Dégâts bonus (arme magique, sort...)', bonusDiceInput]));
          zone.appendChild(el('label', {}, ['Type du dégât bonus', bonusTypeSelect]));
          zone.appendChild(el('label', {}, ["Bonus d'attaque", atkInput]));
          zone.appendChild(el('label', {}, ['Bonus de dégâts', dmgBonusInput]));
          zone.appendChild(el('button', {
            class: 'btn btn-primary', onclick: () => {
              if (!nameInput.value.trim()) { toast('Donne un nom à cette arme.', 'warn'); return; }
              if (!/^\d+d\d+$/i.test(diceInput.value.trim())) { toast('Le dé de dégâts doit être au format "1d8".', 'warn'); return; }
              this.save(c => c.weapons.push({
                name: nameInput.value.trim(),
                damageDice: diceInput.value.trim(),
                damageType: typeSelect.value,
                bonusDice: bonusDiceInput.value.trim() || null,
                bonusType: bonusDiceInput.value.trim() ? bonusTypeSelect.value : null,
                range: rangeSelect.value,
                attackBonus: parseInt(atkInput.value) || 0,
                damageBonus: parseInt(dmgBonusInput.value) || 0,
                custom: true
              }));
              overlay.remove();
            }
          }, 'Ajouter'));
        }
      };
      rerender();
    });
  },

  renderSpells(body, c, d, owner) {
    const sc = d.spellcasting;
    const cls = getClass(c.classIndex);
    body.appendChild(el('div', { class: 'stat-row' }, [
      this.statBox('Caractéristique', sc.abilityName),
      this.statBox('DD de sauvegarde', sc.saveDC),
      this.statBox('Bonus d\'attaque', fmtMod(sc.attackBonus), owner ? () => this.quickRoll('Attaque de sort', sc.attackBonus) : null),
      this.statBox('Sorts mineurs connus', sc.cantripsKnown)
    ]));

    body.appendChild(el('h3', {}, 'Emplacements de sort'));
    const slotsRow = el('div', { class: 'slots-row' });
    sc.slots.forEach((total, idx) => {
      if (!total) return;
      const lvl = idx + 1;
      const used = c.spellSlotsUsed[lvl] || 0;
      const box = el('div', { class: 'slot-box' });
      box.appendChild(el('div', { class: 'slot-level' }, `Niv. ${lvl}`));
      const pips = el('div', { class: 'slot-pips' });
      for (let i = 0; i < total; i++) {
        const pip = el('span', { class: 'pip' + (i < used ? ' used' : '') });
        if (owner) pip.addEventListener('click', () => this.save(c => {
          const cur = c.spellSlotsUsed[lvl] || 0;
          c.spellSlotsUsed[lvl] = (i < cur) ? i : Math.min(total, cur + 1);
        }));
        pips.appendChild(pip);
      }
      box.appendChild(pips);
      slotsRow.appendChild(box);
    });
    body.appendChild(slotsRow);

    body.appendChild(el('h3', {}, 'Grimoire / sorts connus'));
    const known = c.spellsKnown.map(getSpell).filter(Boolean).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    const list = el('div', { class: 'spell-list' });
    for (const sp of known) {
      list.appendChild(this.spellRow(sp, c, owner));
    }
    body.appendChild(list);

    if (owner) {
      body.appendChild(el('h3', {}, 'Ajouter un sort'));
      const classSpells = DATA.spells.filter(s => s.classes.includes(c.classIndex) && !c.spellsKnown.includes(s.index)).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
      const select = this.selectFrom(classSpells.map(s => ({ v: s.index, l: `[Niv ${s.level}] ${s.name}` })), null, () => { });
      const addBtn = el('button', { class: 'btn btn-primary small', onclick: () => { if (select.value) { this.save(c => c.spellsKnown.push(select.value)); } } }, '+ Ajouter');
      body.appendChild(el('div', { class: 'add-row' }, [select, addBtn]));
    }
  },

  spellRow(sp, c, owner) {
    const row = el('div', { class: 'spell-row' });
    const prepared = c.spellsPrepared.includes(sp.index);
    const head = el('div', { class: 'spell-head clickable' }, [
      el('span', { class: 'spell-level-badge' }, sp.level === 0 ? 'Mineur' : `Niv ${sp.level}`),
      el('span', { class: 'spell-name' }, sp.name),
      el('span', { class: 'spell-school' }, sp.school)
    ]);
    const details = el('div', { class: 'spell-details hidden' }, [
      el('p', { class: 'muted' }, `${sp.casting_time} · ${sp.range} · ${sp.duration}${sp.concentration ? ' (Concentration)' : ''}${sp.ritual ? ' (Rituel)' : ''}`),
      el('p', {}, sp.desc),
      sp.higher_level ? el('p', { class: 'muted' }, sp.higher_level) : null
    ]);
    head.addEventListener('click', () => details.classList.toggle('hidden'));
    row.appendChild(head);
    row.appendChild(details);
    if (owner) {
      const actions = el('div', { class: 'spell-actions' });
      if (sp.level > 0) {
        const prepCb = el('label', {}, [(() => { const cb = el('input', { type: 'checkbox' }); cb.checked = prepared; cb.addEventListener('change', () => this.save(c => { if (cb.checked) c.spellsPrepared.push(sp.index); else c.spellsPrepared = c.spellsPrepared.filter(i => i !== sp.index); })); return cb; })(), ' Préparé']);
        actions.appendChild(prepCb);
        actions.appendChild(el('button', { class: 'btn small', onclick: () => this.castSpell(sp) }, 'Lancer'));
      }
      actions.appendChild(el('button', { class: 'icon-btn', onclick: () => this.save(c => { c.spellsKnown = c.spellsKnown.filter(i => i !== sp.index); c.spellsPrepared = c.spellsPrepared.filter(i => i !== sp.index); }) }, '✕'));
      row.appendChild(actions);
    }
    return row;
  },

  castSpell(sp) {
    const c = this.char;
    const sc = computeSpellcasting(c);
    const availableLevel = sc.slots.findIndex((total, idx) => total > 0 && (c.spellSlotsUsed[idx + 1] || 0) < total && idx + 1 >= sp.level);
    if (availableLevel === -1) { toast('Aucun emplacement de sort disponible.', 'warn'); return; }
    const lvl = availableLevel + 1;
    this.save(c => { c.spellSlotsUsed[lvl] = (c.spellSlotsUsed[lvl] || 0) + 1; });
    toast(`${sp.name} lancé (emplacement niv. ${lvl}).`);
    if (sp.damage_at_slot_level) {
      const formula = sp.damage_at_slot_level[String(lvl)] || sp.damage_at_slot_level[String(sp.level)];
      if (formula) {
        const m = /^(\d+)d(\d+)/.exec(formula);
        if (m) {
          DiceTray.count = parseInt(m[1]); DiceTray.sides = parseInt(m[2]); DiceTray.modifier = 0; DiceTray.label = `${sp.name} (dégâts)`;
          DiceTray.open = true; DiceTray.render(); DiceTray.performRoll();
        }
      }
    }
  },

  renderInventory(body, c, owner) {
    body.appendChild(el('h3', {}, 'Bourse'));
    const currencyRow = el('div', { class: 'currency-row' });
    const currencies = [['gold', 'PO', '#d3a94e'], ['silver', 'PA', '#c7c7c7'], ['copper', 'PC', '#b0704a']];
    for (const [key, label, color] of currencies) {
      const box = el('div', { class: 'currency-box' });
      box.appendChild(el('div', { class: 'currency-label', style: `color:${color}` }, label));
      if (owner) {
        const input = el('input', { type: 'number', class: 'text-input currency-input', value: c.currency[key] });
        input.addEventListener('change', () => this.save(c => c.currency[key] = parseInt(input.value) || 0));
        box.appendChild(input);
      } else {
        box.appendChild(el('div', { class: 'currency-val' }, String(c.currency[key])));
      }
      currencyRow.appendChild(box);
    }
    body.appendChild(currencyRow);

    body.appendChild(el('h3', {}, '💎 Objets spéciaux'));
    body.appendChild(this.renderItems(c, owner));

    body.appendChild(el('h3', {}, 'Armes'));
    body.appendChild(this.renderWeapons(c, owner));

    body.appendChild(el('h3', {}, 'Objets & équipement'));
    body.appendChild(el('p', { class: 'muted' }, "Note libre : écris tout ce que ton personnage transporte, un objet par ligne."));
    if (owner) {
      const ta = el('textarea', { class: 'text-input inventory-textarea', rows: '12', placeholder: 'Ex:\nCorde de 15m\nRations (5 jours)\nPotion de soins x2\nGrimoire du sorcier fou (objet de quête)' });
      ta.value = c.inventoryNotes || '';
      this.autosaveField(ta, (c, v) => c.inventoryNotes = v);
      body.appendChild(ta);
    } else {
      body.appendChild(el('div', { class: 'inventory-readonly' }, nl2br(c.inventoryNotes || '—')));
    }
  },

  renderBackground(body, c, owner) {
    const bg = c.backgroundIndex ? getBackground(c.backgroundIndex) : null;
    body.appendChild(el('div', { class: 'stat-row' }, [this.statBox('Historique', bg ? bg.name : (c.backgroundCustom || '—')), this.statBox('Alignement', c.alignment || '—')]));
    const fields = [['Trait de personnalité', 'personality'], ['Idéal', 'ideal'], ['Lien', 'bond'], ['Défaut', 'flaw']];
    for (const [label, key] of fields) {
      const wrap = el('div', { class: 'field-block' });
      wrap.appendChild(el('div', { class: 'field-label' }, label));
      if (owner) {
        const ta = el('textarea', { class: 'text-input', rows: '2' });
        ta.value = c[key] || '';
        this.autosaveField(ta, (c, v) => c[key] = v);
        wrap.appendChild(ta);
      } else {
        wrap.appendChild(el('p', {}, c[key] || '—'));
      }
      body.appendChild(wrap);
    }
    body.appendChild(el('div', { class: 'field-label' }, 'Histoire'));
    if (owner) {
      const ta = el('textarea', { class: 'text-input', rows: '6' });
      ta.value = c.backstory || '';
      this.autosaveField(ta, (c, v) => c.backstory = v);
      body.appendChild(ta);
    } else {
      body.appendChild(el('p', {}, nl2br(c.backstory || '—')));
    }
    if (bg) body.appendChild(this.featureBlock(bg.feature.name, bg.feature.desc, 'Historique'));
  },

  renderNotes(body, c, owner) {
    body.appendChild(el('h3', {}, 'Notes de jeu'));
    if (owner) {
      const ta = el('textarea', { class: 'text-input', rows: '10' });
      ta.value = c.notes || '';
      this.autosaveField(ta, (c, v) => c.notes = v);
      body.appendChild(ta);
    } else {
      body.appendChild(el('p', {}, nl2br(c.notes || '—')));
    }
    body.appendChild(el('h3', {}, 'États'));
    const tags = el('div', { class: 'condition-tags' });
    for (const cond of DATA.conditions) {
      const active = c.conditions.includes(cond.index);
      const tag = el('span', { class: 'condition-tag' + (active ? ' active' : '') }, cond.name);
      if (owner) tag.addEventListener('click', () => this.save(c => {
        c.conditions = active ? c.conditions.filter(i => i !== cond.index) : [...c.conditions, cond.index];
      }));
      tags.appendChild(tag);
    }
    body.appendChild(tags);
  },

  featureBlock(name, desc, source, onDelete) {
    const block = el('div', { class: 'feature-block' });
    const head = el('div', { class: 'feature-head clickable' }, [el('b', {}, name), el('span', { class: 'feature-source' }, source)]);
    if (onDelete) head.appendChild(el('button', { class: 'icon-btn feature-del', title: 'Retirer', onclick: e => {
      e.stopPropagation();
      const ov = this.modal('Retirer de ta fiche ?', b => {
        b.appendChild(el('p', {}, `« ${name} » sera retiré de ta fiche.`));
        b.appendChild(el('button', { class: 'btn btn-danger', onclick: () => { ov.remove(); onDelete(); } }, 'Retirer'));
      });
    } }, '✕'));
    const descEl = el('div', { class: 'feature-desc hidden' }, desc);
    head.addEventListener('click', () => descEl.classList.toggle('hidden'));
    block.appendChild(head);
    block.appendChild(descEl);
    return block;
  },

  selectFrom(options, value, onChange) {
    const select = el('select', { class: 'text-input' });
    select.appendChild(el('option', { value: '' }, '—'));
    for (const o of options) select.appendChild(el('option', { value: o.v }, o.l));
    if (value) select.value = value;
    select.addEventListener('change', () => onChange(select.value));
    return select;
  },

  modal(title, builder) {
    const overlay = el('div', { class: 'modal-overlay' });
    const box = el('div', { class: 'modal-box' });
    box.appendChild(el('div', { class: 'modal-head' }, [el('h3', {}, title), el('button', { class: 'icon-btn', onclick: () => overlay.remove() }, '✕')]));
    const body = el('div', { class: 'modal-body' });
    builder(body);
    box.appendChild(body);
    overlay.appendChild(box);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
    return overlay;
  },

  openLevelUp() {
    const c = this.char;
    const cls = getClass(c.classIndex);
    const nextLevel = c.level + 1;
    if (nextLevel > 20) { toast('Niveau maximum atteint.', 'info'); return; }
    const overlay = this.modal(`Passage au niveau ${nextLevel}`, body => {
      const avg = avgHitDie(cls.hit_die);
      const conMod = abilityMod(c.abilities.con);
      body.appendChild(el('p', {}, `Dé de vie : d${cls.hit_die} + ${conMod} (Constitution)`));
      let hpChoice = avg + conMod;
      const hpDisplay = el('div', { class: 'mini-stat-val' }, String(hpChoice));
      body.appendChild(el('div', { class: 'adv-row' }, [
        el('button', { class: 'adv-btn active', onclick: (e) => { hpChoice = avg + conMod; hpDisplay.textContent = hpChoice; setActive(e); } }, `Moyenne (${avg})`),
        el('button', {
          class: 'adv-btn', onclick: (e) => {
            const roll = rollDie(cls.hit_die);
            hpChoice = Math.max(1, roll + conMod);
            hpDisplay.textContent = `${hpChoice} (dé: ${roll})`;
            setActive(e);
          }
        }, `Lancer d${cls.hit_die}`)
      ]));
      body.appendChild(hpDisplay);
      function setActive(e) { e.target.parentElement.querySelectorAll('.adv-btn').forEach(b => b.classList.remove('active')); e.target.classList.add('active'); }

      body.appendChild(el('button', {
        class: 'btn btn-primary btn-glow', onclick: () => {
          let result;
          this.save(draft => { result = levelUp(draft, hpChoice); }).then(() => {
            overlay.remove();
            toast(`${this.char.name} passe au niveau ${this.char.level} !`, 'success');
            if (result.newFeatures.length) toast(`Nouvelles aptitudes : ${result.newFeatures.map(f => f.name).join(', ')}`);
            if (result.subclassChoiceAvailable) this.openSubclassChoice();
            else if (result.asiAvailable) this.openASI();
          });
        }
      }, 'Confirmer'));
    });
  },

  openSubclassChoice() {
    const c = this.char;
    const cls = getClass(c.classIndex);
    const overlay = this.modal('Choisis ta sous-classe / voie', body => {
      for (const sub of cls.subclasses) {
        const card = el('div', { class: 'pick-card' }, [el('div', { class: 'pick-title' }, sub.name), el('p', { class: 'muted' }, sub.desc.slice(0, 160) + '…')]);
        card.addEventListener('click', () => { this.save(c => c.subclassIndex = sub.index).then(() => this.maybeASIAfterSubclass()); overlay.remove(); });
        body.appendChild(card);
      }
    });
  },

  maybeASIAfterSubclass() {
    const lvData = classLevelData(this.char.classIndex, this.char.level);
    if (lvData && lvData.ability_score_bonuses > 0 && !this.char.asiLevelsApplied.includes(this.char.level)) this.openASI();
  },

  openASI() {
    const c = this.char;
    let picks = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
    let remaining = 2;
    const overlay = this.modal('Amélioration de caractéristique (+2 à répartir)', body => {
      const remainEl = el('div', { class: 'points-remaining' }, `Points restants : ${remaining}`);
      body.appendChild(remainEl);
      const grid = el('div', { class: 'ability-grid' });
      for (const a of ABILITY_ORDER) {
        const val = el('span', { class: 'ability-val' }, String(picks[a]));
        const dec = el('button', { class: 'icon-btn', onclick: () => { if (picks[a] > 0) { picks[a]--; remaining++; val.textContent = picks[a]; remainEl.textContent = `Points restants : ${remaining}`; } } }, '−');
        const inc = el('button', {
          class: 'icon-btn', onclick: () => {
            if (remaining > 0 && c.abilities[a] + picks[a] < 20 && picks[a] < 2) { picks[a]++; remaining--; val.textContent = picks[a]; remainEl.textContent = `Points restants : ${remaining}`; }
          }
        }, '+');
        grid.appendChild(el('div', { class: 'ability-box' }, [el('div', { class: 'ability-name' }, ABILITY_NAMES[a]), el('div', { class: 'ability-row' }, [dec, val, inc])]));
      }
      body.appendChild(grid);
      body.appendChild(el('button', {
        class: 'btn btn-primary', onclick: () => {
          if (remaining !== 0) { toast('Répartis les 2 points avant de confirmer.', 'warn'); return; }
          this.save(c => applyASI(c, picks));
          overlay.remove();
        }
      }, 'Confirmer'));
    });
  },

  confirmDelete() {
    const overlay = this.modal('Supprimer ce personnage ?', body => {
      body.appendChild(el('p', {}, `${this.char.name} sera supprimé définitivement, pour toi comme pour le reste de la table.`));
      body.appendChild(el('button', {
        class: 'btn btn-danger', onclick: () => {
          Backend.deleteCharacter(this.char.id).then(() => { overlay.remove(); this.onBack(); });
        }
      }, 'Supprimer définitivement'));
    });
  }
};
