// Montée de niveau guidée, étape par étape, et choix de la spécialisation.
// Remplace les anciennes fenêtres de sheet.js (chargé après lui).

Object.assign(Sheet, {

  openLevelUp() {
    const c = this.char;
    const cls = getClass(c.classIndex);
    const L = c.level + 1;
    if (L > 20) { toast('Niveau maximum atteint.', 'info'); return; }

    const lv = classLevelData(c.classIndex, L) || { features: [], ability_score_bonuses: 0 };
    const prevLv = classLevelData(c.classIndex, c.level);
    const conMod = abilityMod(c.abilities.con);
    const avg = avgHitDie(cls.hit_die);
    const choiceLevel = subclassChoiceLevel(c.classIndex);
    const subLevels = subclassFeatureLevels(c.classIndex);

    // Sorts
    const sc = lv.spellcasting || null;
    const scPrev = prevLv && prevLv.spellcasting;
    const cantripGain = sc && sc.cantrips_known ? sc.cantrips_known - ((scPrev && scPrev.cantrips_known) || 0) : 0;
    let spellGain = 0;
    if (SPELLS_KNOWN[c.classIndex]) spellGain = SPELLS_KNOWN[c.classIndex][L - 1] - SPELLS_KNOWN[c.classIndex][L - 2];
    if (c.classIndex === 'wizard') spellGain = 2;
    const maxSpellLevel = sc ? sc.slots.reduce((m, v, i) => (v > 0 ? i + 1 : m), 0) : 0;
    const slotsChanged = sc && JSON.stringify(sc.slots) !== JSON.stringify(scPrev ? scPrev.slots : []);

    const st = {
      step: 0,
      hp: Math.max(1, avg + conMod), hpRoll: null,
      needSub: !c.subclassIndex && choiceLevel !== null && L >= choiceLevel,
      subclassIndex: c.subclassIndex,
      subFeatures: [{ name: '', desc: '' }],
      asi: lv.ability_score_bonuses > 0 && !c.asiLevelsApplied.includes(L),
      asiMode: 'stats', picks: { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 },
      feat: { name: '', desc: '' },
      newCantrips: [], newSpells: []
    };

    const chosenSub = () => st.subclassIndex ? getSubclass(c.classIndex, st.subclassIndex) : null;
    const steps = () => {
      const s = ['hp'];
      if (st.needSub) s.push('subclass');
      s.push('features');
      const sub = chosenSub();
      if (sub && !sub.srd && subLevels.includes(L)) s.push('subfeature');
      if (st.asi) s.push('asi');
      if (sc && (cantripGain > 0 || spellGain > 0 || slotsChanged)) s.push('spells');
      s.push('summary');
      return s;
    };
    const titles = {
      hp: '❤️ Points de vie', subclass: '⭐ Ta spécialisation', features: '✨ Nouvelles capacités',
      subfeature: '📖 Capacité de ta spé', asi: '💪 Caractéristiques ou don', spells: '🔮 Sorts', summary: '✅ Récapitulatif'
    };

    const overlay = this.modal(`${c.name} passe au niveau ${L} !`, () => { });
    overlay.querySelector('.modal-box').classList.add('wide');
    const body = overlay.querySelector('.modal-body');

    const render = () => {
      const list = steps();
      if (st.step >= list.length) st.step = list.length - 1;
      const key = list[st.step];
      body.innerHTML = '';

      const prog = el('div', { class: 'lu-progress' });
      list.forEach((k, i) => prog.appendChild(el('span', { class: 'lu-dot' + (i < st.step ? ' done' : i === st.step ? ' on' : ''), title: titles[k] })));
      body.appendChild(prog);
      body.appendChild(el('div', { class: 'lu-step-label' }, `Étape ${st.step + 1} sur ${list.length}`));
      body.appendChild(el('h3', { class: 'lu-title' }, titles[key]));

      const content = el('div', { class: 'lu-content' });
      body.appendChild(content);
      let canGoNext = true;

      if (key === 'hp') {
        content.appendChild(el('p', {}, `Ton dé de vie est un d${cls.hit_die}. Tu y ajoutes ton modificateur de Constitution (${fmtMod(conMod)}).`));
        const row = el('div', { class: 'adv-row' });
        row.appendChild(el('button', { class: 'adv-btn' + (st.hpRoll === null ? ' active' : ''), onclick: () => { st.hpRoll = null; st.hp = Math.max(1, avg + conMod); render(); } }, `Prendre la moyenne (${avg})`));
        row.appendChild(el('button', { class: 'adv-btn' + (st.hpRoll !== null ? ' active' : ''), onclick: () => { st.hpRoll = rollDie(cls.hit_die); st.hp = Math.max(1, st.hpRoll + conMod); render(); } }, `🎲 Lancer le d${cls.hit_die}`));
        content.appendChild(row);
        content.appendChild(el('div', { class: 'lu-big' }, [`+${st.hp} PV`, st.hpRoll !== null ? el('span', { class: 'muted' }, ` (dé : ${st.hpRoll})`) : null]));
        content.appendChild(el('p', { class: 'muted' }, `PV max : ${c.hp.max} → ${c.hp.max + st.hp}`));
      }

      if (key === 'subclass') {
        content.appendChild(el('p', {}, `Au niveau ${choiceLevel}, un ${cls.name.toLowerCase()} choisit sa spécialisation. Clique sur « Lire les règles » pour comparer, puis choisis.`));
        content.appendChild(this.subclassPicker(c.classIndex, st.subclassIndex, idx => { st.subclassIndex = idx; render(); }));
        canGoNext = !!st.subclassIndex;
      }

      if (key === 'features') {
        const feats = (lv.features || []).map(f => ({ ...f, source: cls.name }));
        const sub = chosenSub();
        if (sub && sub.srd) {
          const sl = sub.levels.find(x => x.level === L);
          if (sl) for (const f of sl.features) feats.push({ ...f, source: sub.name });
        }
        const pbOld = proficiencyBonus(c.level), pbNew = proficiencyBonus(L);
        if (pbNew !== pbOld) content.appendChild(el('div', { class: 'lu-note' }, `Ton bonus de maîtrise passe de ${fmtMod(pbOld)} à ${fmtMod(pbNew)} : toutes tes compétences maîtrisées, attaques et sorts s'améliorent.`));
        if (!feats.length) content.appendChild(el('p', { class: 'muted' }, 'Pas de nouvelle capacité de classe à ce niveau.'));
        for (const f of feats) {
          const block = el('details', { class: 'lu-feature' }, [
            el('summary', {}, [el('b', {}, f.name), el('span', { class: 'feature-source' }, f.source)]),
            el('div', { class: 'feature-desc' }, f.desc || '')
          ]);
          content.appendChild(block);
        }
        if (feats.length) content.appendChild(el('p', { class: 'muted' }, 'Clique sur une capacité pour lire son explication. Elles seront toutes dans ta fiche.'));
      }

      if (key === 'subfeature') {
        const sub = chosenSub();
        content.appendChild(el('p', {}, ['Ta spé ', el('b', {}, sub.name), ` (${sub.source}) te donne une nouvelle capacité au niveau ${L}.`]));
        content.appendChild(el('a', { class: 'btn lu-link', href: sub.link, target: '_blank', rel: 'noopener' }, '📖 Ouvrir les règles de ma spé'));
        content.appendChild(el('p', { class: 'muted' }, "5e-drs.fr suit les règles 2024 : si ta spé y est différente, fie-toi à ton livre. Recopie ici le nom et le texte de la capacité, elle s'affichera ensuite dans ta fiche. Tu peux aussi laisser vide et l'ajouter plus tard depuis ta fiche."));
        st.subFeatures.forEach((sf, i) => {
          const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom de la capacité', value: sf.name });
          name.addEventListener('input', () => sf.name = name.value);
          const desc = el('textarea', { class: 'text-input', rows: '4', placeholder: 'Ce que fait la capacité (copie-colle depuis tes règles)' });
          desc.value = sf.desc;
          desc.addEventListener('input', () => sf.desc = desc.value);
          content.appendChild(el('div', { class: 'lu-subfeat' }, [el('div', { class: 'muted' }, `Capacité ${i + 1}`), name, desc]));
        });
        content.appendChild(el('button', { class: 'btn small', onclick: () => { st.subFeatures.push({ name: '', desc: '' }); render(); } }, '+ Une autre capacité à ce niveau'));
      }

      if (key === 'asi') {
        content.appendChild(el('p', {}, 'À ce niveau, tu choisis : +2 points de caractéristiques (sur une ou deux caractéristiques), OU un don.'));
        const row = el('div', { class: 'adv-row' });
        row.appendChild(el('button', { class: 'adv-btn' + (st.asiMode === 'stats' ? ' active' : ''), onclick: () => { st.asiMode = 'stats'; render(); } }, '💪 +2 en caractéristiques'));
        row.appendChild(el('button', { class: 'adv-btn' + (st.asiMode === 'feat' ? ' active' : ''), onclick: () => { st.asiMode = 'feat'; render(); } }, '🎖 Prendre un don'));
        content.appendChild(row);
        if (st.asiMode === 'stats') {
          const used = Object.values(st.picks).reduce((a, b) => a + b, 0);
          content.appendChild(el('div', { class: 'points-remaining' }, `Points restants : ${2 - used}`));
          const grid = el('div', { class: 'ability-grid' });
          for (const a of ABILITY_ORDER) {
            const val = c.abilities[a] + st.picks[a];
            const dec = el('button', { class: 'icon-btn', onclick: () => { if (st.picks[a] > 0) { st.picks[a]--; render(); } } }, '−');
            const inc = el('button', { class: 'icon-btn', onclick: () => { if (used < 2 && val < 20) { st.picks[a]++; render(); } } }, '+');
            grid.appendChild(el('div', { class: 'ability-box' + (st.picks[a] ? ' picked' : '') }, [
              el('div', { class: 'ability-name' }, ABILITY_NAMES[a]),
              el('div', { class: 'ability-row' }, [dec, el('span', { class: 'ability-val' }, String(val)), inc]),
              el('div', { class: 'muted' }, `mod ${fmtMod(abilityMod(val))}`)
            ]));
          }
          content.appendChild(grid);
          canGoNext = used === 2;
          if (!canGoNext) content.appendChild(el('p', { class: 'muted' }, 'Répartis tes 2 points pour continuer (maximum 20 par caractéristique).'));
        } else {
          content.appendChild(el('a', { class: 'btn lu-link', href: 'https://5e-drs.fr/regles/dons/', target: '_blank', rel: 'noopener' }, '📖 Voir la liste des dons'));
          const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom du don (ex : Robuste, Mage de guerre…)', value: st.feat.name });
          name.addEventListener('input', () => { st.feat.name = name.value; nextBtn.disabled = !name.value.trim(); });
          const desc = el('textarea', { class: 'text-input', rows: '4', placeholder: 'Ce que fait le don (copie-colle depuis tes règles)' });
          desc.value = st.feat.desc;
          desc.addEventListener('input', () => st.feat.desc = desc.value);
          content.appendChild(name);
          content.appendChild(desc);
          content.appendChild(el('p', { class: 'muted' }, "Si ton don augmente une caractéristique, modifie-la ensuite dans ta fiche (bouton ✏ Modifier)."));
          canGoNext = !!st.feat.name.trim();
        }
      }

      if (key === 'spells') {
        if (sc) {
          const slotRow = el('div', { class: 'lu-slots' });
          sc.slots.forEach((n, i) => {
            if (!n) return;
            const before = scPrev && scPrev.slots ? (scPrev.slots[i] || 0) : 0;
            slotRow.appendChild(el('div', { class: 'lu-slot' + (n > before ? ' up' : '') }, [el('div', { class: 'muted' }, `Niv ${i + 1}`), el('b', {}, String(n)), n > before ? el('span', { class: 'lu-plus' }, `+${n - before}`) : null]));
          });
          content.appendChild(el('div', { class: 'muted' }, 'Tes emplacements de sorts :'));
          content.appendChild(slotRow);
        }
        if (cantripGain > 0) content.appendChild(this.spellPicker(`Choisis ${cantripGain} nouveau(x) sort(s) mineur(s)`, c, 0, 0, cantripGain, st.newCantrips, st.newSpells, render));
        if (spellGain > 0) content.appendChild(this.spellPicker(c.classIndex === 'wizard' ? `Ajoute ${spellGain} sorts à ton grimoire` : `Choisis ${spellGain} nouveau(x) sort(s)`, c, 1, maxSpellLevel, spellGain, st.newSpells, st.newCantrips, render));
        if (PREPARED_CASTERS[c.classIndex]) {
          const mod = abilityMod(c.abilities[cls.spellcasting_ability] || 10);
          const n = Math.max(1, Math.floor(L * (PREPARED_CASTERS[c.classIndex] || 1)) + mod);
          content.appendChild(el('div', { class: 'lu-note' }, `Chaque jour, tu peux préparer ${n} sorts (jusqu'au niveau ${maxSpellLevel}). Coche « Préparé » dans l'onglet sorts de ta fiche.`));
        }
        if (!cantripGain && !spellGain && !PREPARED_CASTERS[c.classIndex]) content.appendChild(el('p', { class: 'muted' }, 'Pas de nouveau sort à apprendre à ce niveau.'));
      }

      if (key === 'summary') {
        const ul = el('ul', { class: 'lu-summary' });
        ul.appendChild(el('li', {}, `Niveau ${c.level} → ${L}`));
        ul.appendChild(el('li', {}, `+${st.hp} PV (max ${c.hp.max + st.hp})`));
        const sub = chosenSub();
        if (st.needSub && sub) ul.appendChild(el('li', {}, `Spécialisation : ${sub.name}`));
        const feats = (lv.features || []).map(f => f.name);
        if (feats.length) ul.appendChild(el('li', {}, `Capacités : ${feats.join(', ')}`));
        const subF = st.subFeatures.filter(f => f.name.trim()).map(f => f.name.trim());
        if (subF.length) ul.appendChild(el('li', {}, `Capacités de spé : ${subF.join(', ')}`));
        if (st.asi && st.asiMode === 'stats') ul.appendChild(el('li', {}, 'Caractéristiques : ' + ABILITY_ORDER.filter(a => st.picks[a]).map(a => `${ABILITY_NAMES[a]} +${st.picks[a]}`).join(', ')));
        if (st.asi && st.asiMode === 'feat') ul.appendChild(el('li', {}, `Don : ${st.feat.name}`));
        const sp = st.newCantrips.concat(st.newSpells).map(i => (getSpell(i) || {}).name).filter(Boolean);
        if (sp.length) ul.appendChild(el('li', {}, `Nouveaux sorts : ${sp.join(', ')}`));
        content.appendChild(ul);
      }

      const nav = el('div', { class: 'lu-nav' });
      nav.appendChild(st.step > 0 ? el('button', { class: 'btn', onclick: () => { st.step--; render(); } }, '◀ Retour') : el('span', {}));
      let nextBtn;
      if (key === 'summary') {
        nextBtn = el('button', { class: 'btn btn-primary btn-glow', onclick: () => this.applyLevelUp(st, L, chosenSub(), overlay) }, `✅ Valider le niveau ${L}`);
      } else {
        nextBtn = el('button', { class: 'btn btn-primary', onclick: () => { st.step++; render(); } }, 'Suivant ▶');
        nextBtn.disabled = !canGoNext;
      }
      nav.appendChild(nextBtn);
      body.appendChild(nav);
    };
    render();
  },

  applyLevelUp(st, L, sub, overlay) {
    this.save(d => {
      levelUp(d, st.hp);
      if (st.needSub && st.subclassIndex) d.subclassIndex = st.subclassIndex;
      d.customFeatures = d.customFeatures || [];
      for (const f of st.subFeatures) {
        if (f.name.trim()) d.customFeatures.push({ id: uid(), kind: 'subclass', level: L, name: f.name.trim(), desc: f.desc.trim(), source: sub ? sub.name : 'Spécialisation' });
      }
      if (st.asi) {
        if (st.asiMode === 'stats') applyASI(d, st.picks);
        else {
          d.customFeatures.push({ id: uid(), kind: 'feat', level: L, name: st.feat.name.trim(), desc: st.feat.desc.trim(), source: 'Don' });
          d.asiLevelsApplied.push(L);
        }
      }
      for (const i of st.newCantrips.concat(st.newSpells)) if (!d.spellsKnown.includes(i)) d.spellsKnown.push(i);
    }).then(() => {
      overlay.remove();
      toast(`${this.char.name} est maintenant niveau ${L} ! 🎉`, 'success');
    });
  },

  // Cartes de choix de spé, avec lien vers les règles
  subclassPicker(classIndex, selected, onPick) {
    const grid = el('div', { class: 'sub-grid' });
    for (const sub of allSubclasses(classIndex)) {
      const card = el('div', { class: 'sub-card' + (selected === sub.index ? ' selected' : '') });
      card.appendChild(el('div', { class: 'pick-title' }, sub.name));
      card.appendChild(el('div', { class: 'sub-source' + (sub.srd ? ' srd' : '') }, sub.srd ? '✔ Texte complet inclus' : sub.source));
      card.appendChild(el('a', { class: 'sub-link', href: sub.link, target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, '📖 Lire les règles'));
      card.addEventListener('click', () => onPick(sub.index));
      grid.appendChild(card);
    }
    return grid;
  },

  // Liste de sorts à cocher, avec recherche
  spellPicker(title, c, minLvl, maxLvl, max, picked, otherPicked, rerender) {
    const box = el('div', { class: 'lu-spells' });
    box.appendChild(el('div', { class: 'lu-spells-head' }, [el('b', {}, title), el('span', { class: 'muted' }, ` — ${picked.length}/${max} choisi(s)`)]));
    const search = el('input', { type: 'text', class: 'text-input', placeholder: '🔍 Chercher un sort…' });
    box.appendChild(search);
    const list = el('div', { class: 'lu-spell-list' });
    box.appendChild(list);
    const all = DATA.spells.filter(s => s.classes.includes(c.classIndex) && s.level >= minLvl && s.level <= maxLvl && !c.spellsKnown.includes(s.index) && !otherPicked.includes(s.index))
      .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
    const draw = () => {
      list.innerHTML = '';
      const q = search.value.trim().toLowerCase();
      for (const s of all.filter(s => !q || s.name.toLowerCase().includes(q))) {
        const on = picked.includes(s.index);
        const cb = el('input', { type: 'checkbox' });
        cb.checked = on;
        cb.disabled = !on && picked.length >= max;
        cb.addEventListener('change', () => {
          if (cb.checked && picked.length < max) picked.push(s.index);
          else if (!cb.checked) picked.splice(picked.indexOf(s.index), 1);
          rerender();
        });
        list.appendChild(el('label', { class: 'lu-spell' + (on ? ' on' : '') }, [cb, el('span', { class: 'spell-level-badge' }, s.level === 0 ? 'Mineur' : `Niv ${s.level}`), s.name]));
      }
      if (!list.children.length) list.appendChild(el('p', { class: 'muted' }, 'Aucun sort trouvé.'));
    };
    search.addEventListener('input', draw);
    draw();
    box.appendChild(el('p', { class: 'muted' }, 'Tu peux en choisir moins et en ajouter plus tard dans ta fiche.'));
    return box;
  },

  // Choisir sa spé hors montée de niveau (perso déjà au bon niveau)
  openSubclassChoice() {
    const c = this.char;
    let selected = null;
    const overlay = this.modal('⭐ Choisis ta spécialisation', () => { });
    overlay.querySelector('.modal-box').classList.add('wide');
    const body = overlay.querySelector('.modal-body');
    const draw = () => {
      body.innerHTML = '';
      body.appendChild(el('p', {}, 'Clique sur « Lire les règles » pour comparer, puis choisis.'));
      body.appendChild(this.subclassPicker(c.classIndex, selected, idx => { selected = idx; draw(); }));
      const btn = el('button', {
        class: 'btn btn-primary', onclick: () => {
          const sub = getSubclass(c.classIndex, selected);
          this.save(d => d.subclassIndex = selected).then(() => {
            overlay.remove();
            const past = subclassFeatureLevels(c.classIndex).filter(l => l <= c.level);
            if (sub && !sub.srd && past.length) toast(`Pense à ajouter les capacités de ta spé (niveaux ${past.join(', ')}) avec « + Ajouter une capacité / un don » dans ta fiche.`, 'info');
          });
        }
      }, 'Choisir cette spé');
      btn.disabled = !selected;
      body.appendChild(el('div', { class: 'lu-nav' }, [el('span', {}), btn]));
    };
    draw();
  },

  // Ajouter à la main une capacité de spé, un don ou autre
  openAddFeature() {
    const c = this.char;
    const sub = c.subclassIndex ? getSubclass(c.classIndex, c.subclassIndex) : null;
    const overlay = this.modal('Ajouter une capacité ou un don', body => {
      const kind = el('select', {});
      if (sub) kind.appendChild(el('option', { value: 'subclass' }, `Capacité de ma spé (${sub.name})`));
      kind.appendChild(el('option', { value: 'feat' }, 'Don'));
      kind.appendChild(el('option', { value: 'other' }, 'Autre (objet, bénédiction, origine…)'));
      const level = el('input', { type: 'number', min: '1', max: '20', value: String(c.level) });
      const name = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom' });
      const desc = el('textarea', { class: 'text-input', rows: '5', placeholder: 'Ce que ça fait (copie-colle depuis tes règles)' });
      if (sub) body.appendChild(el('a', { class: 'btn small lu-link', href: sub.link, target: '_blank', rel: 'noopener' }, '📖 Règles de ma spé'));
      body.appendChild(el('label', {}, ['Type', kind]));
      body.appendChild(el('label', {}, ['Obtenu au niveau', level]));
      body.appendChild(el('label', {}, ['Nom', name]));
      body.appendChild(el('label', {}, ['Description', desc]));
      body.appendChild(el('button', {
        class: 'btn btn-primary', onclick: () => {
          if (!name.value.trim()) { toast('Donne un nom.', 'warn'); return; }
          const k = kind.value;
          this.save(d => {
            d.customFeatures = d.customFeatures || [];
            d.customFeatures.push({
              id: uid(), kind: k, level: Math.max(1, Math.min(20, parseInt(level.value) || d.level)),
              name: name.value.trim(), desc: desc.value.trim(),
              source: k === 'subclass' && sub ? sub.name : k === 'feat' ? 'Don' : 'Autre'
            });
          });
          overlay.remove();
        }
      }, 'Ajouter à ma fiche'));
    });
  }
});
