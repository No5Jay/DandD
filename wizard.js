// Assistant de création de personnage
const Wizard = {
  step: 0,
  draft: null,
  rolledPool: null,
  assignments: {},

  steps: ['Race', 'Classe', 'Historique', 'Caractéristiques', 'Compétences', 'Équipement', 'Détails', 'Résumé'],

  start(root, codes, pseudo, onDone) {
    this.root = root;
    this.onDone = onDone;
    this.step = 0;
    this.draft = newCharacterDraft(codes, pseudo);
    this.assignments = {};
    this.rolledPool = null;
    this.render();
  },

  next() { if (this.step < this.steps.length - 1) { this.step++; this.render(); } },
  prev() { if (this.step > 0) { this.step--; this.render(); } },

  render() {
    this.root.innerHTML = '';
    const wrap = el('div', { class: 'wizard fade-in' });
    const stepper = el('div', { class: 'wizard-stepper' });
    this.steps.forEach((s, i) => {
      stepper.appendChild(el('div', { class: 'wizard-step' + (i === this.step ? ' active' : i < this.step ? ' done' : '') }, s));
    });
    wrap.appendChild(stepper);

    const body = el('div', { class: 'wizard-body' });
    const renderers = [
      () => this.renderRace(body),
      () => this.renderClass(body),
      () => this.renderBackground(body),
      () => this.renderAbilities(body),
      () => this.renderSkills(body),
      () => this.renderEquipment(body),
      () => this.renderDetails(body),
      () => this.renderSummary(body),
    ];
    renderers[this.step]();
    wrap.appendChild(body);

    const nav = el('div', { class: 'wizard-nav' });
    if (this.step > 0) nav.appendChild(el('button', { class: 'btn', onclick: () => this.prev() }, '← Précédent'));
    nav.appendChild(el('div', { class: 'spacer' }));
    if (this.step < this.steps.length - 1) {
      nav.appendChild(el('button', { class: 'btn btn-primary', onclick: () => this.tryNext() }, 'Suivant →'));
    } else {
      nav.appendChild(el('button', { class: 'btn btn-primary btn-glow', onclick: () => this.finish() }, '⚔ Créer le personnage'));
    }
    wrap.appendChild(nav);
    this.root.appendChild(wrap);
  },

  tryNext() {
    if (this.step === 0 && !this.draft.raceIndex) { toast('Choisis une race.', 'warn'); return; }
    if (this.step === 1 && !this.draft.classIndex) { toast('Choisis une classe.', 'warn'); return; }
    if (this.step === 3) {
      const vals = ABILITY_ORDER.map(a => this.assignments[a]);
      if (this.draft.abilityMethod !== 'pointbuy' && vals.some(v => !v)) { toast('Assigne une valeur à chaque caractéristique.', 'warn'); return; }
      this.draft.baseAbilities = { ...this.assignments };
    }
    this.next();
  },

  renderRace(body) {
    body.appendChild(el('h2', {}, 'Choisis ta race'));
    const grid = el('div', { class: 'card-grid' });
    for (const r of DATA.races) {
      const card = el('div', { class: 'pick-card' + (this.draft.raceIndex === r.index ? ' selected' : '') }, [
        el('div', { class: 'pick-title' }, r.name),
        el('div', { class: 'pick-sub' }, `Vitesse ${fmtMeters(r.speed)} · ${r.size}`)
      ]);
      card.addEventListener('click', () => { this.draft.raceIndex = r.index; this.draft.subraceIndex = null; this.render(); });
      grid.appendChild(card);
    }
    body.appendChild(grid);

    if (this.draft.raceIndex) {
      const race = getRace(this.draft.raceIndex);
      body.appendChild(el('div', { class: 'info-panel' }, [
        el('p', {}, race.alignment),
        el('div', { class: 'trait-list' }, race.traits.map(t => el('div', { class: 'trait' }, [el('b', {}, t.name + ' — '), t.desc])))
      ]));
      if (race.subraces.length) {
        body.appendChild(el('h3', {}, 'Sous-race'));
        const subGrid = el('div', { class: 'card-grid' });
        for (const sr of race.subraces) {
          const card = el('div', { class: 'pick-card' + (this.draft.subraceIndex === sr.index ? ' selected' : '') }, sr.name);
          card.addEventListener('click', () => { this.draft.subraceIndex = sr.index; this.render(); });
          subGrid.appendChild(card);
        }
        body.appendChild(subGrid);
      }
    }
  },

  renderClass(body) {
    body.appendChild(el('h2', {}, 'Choisis ta classe'));
    const grid = el('div', { class: 'card-grid' });
    for (const c of DATA.classes) {
      const card = el('div', { class: 'pick-card' + (this.draft.classIndex === c.index ? ' selected' : '') }, [
        el('div', { class: 'pick-title' }, c.name),
        el('div', { class: 'pick-sub' }, `Dé de vie d${c.hit_die}${c.spellcasting_ability ? ' · lanceur de sorts' : ''}`)
      ]);
      card.addEventListener('click', () => { this.draft.classIndex = c.index; this.draft.skillProficiencies = []; this.render(); });
      grid.appendChild(card);
    }
    body.appendChild(grid);
    if (this.draft.classIndex) {
      const cls = getClass(this.draft.classIndex);
      body.appendChild(el('div', { class: 'info-panel' }, [
        el('p', {}, `Jets de sauvegarde : ${cls.saving_throws.map(s => ABILITY_ABBR[s] || s.toUpperCase()).join(', ')}`),
        el('p', {}, `Maîtrises : ${cls.armor_weapon_tool_proficiencies.join(', ') || 'aucune'}`)
      ]));
    }
  },

  renderBackground(body) {
    body.appendChild(el('h2', {}, 'Choisis ton historique'));
    const grid = el('div', { class: 'card-grid' });
    for (const b of DATA.backgrounds) {
      const card = el('div', { class: 'pick-card' + (this.draft.backgroundIndex === b.index ? ' selected' : '') }, b.name);
      card.addEventListener('click', () => { this.draft.backgroundIndex = b.index; this.draft.backgroundCustom = null; this.render(); });
      grid.appendChild(card);
    }
    const customCard = el('div', { class: 'pick-card' + (this.draft.backgroundCustom !== null ? ' selected' : '') }, 'Autre / personnalisé');
    customCard.addEventListener('click', () => { this.draft.backgroundIndex = null; this.draft.backgroundCustom = ''; this.render(); });
    grid.appendChild(customCard);
    body.appendChild(grid);

    if (this.draft.backgroundIndex) {
      const bg = getBackground(this.draft.backgroundIndex);
      body.appendChild(el('div', { class: 'info-panel' }, [
        el('p', {}, `Maîtrises : ${bg.proficiencies.map(p => p.replace(/^Compétence\s*:\s*/i, '')).join(', ')}`),
        el('p', {}, [el('b', {}, bg.feature.name + ' — '), bg.feature.desc])
      ]));
    } else if (this.draft.backgroundCustom !== null) {
      const input = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom de ton historique (ex : Marchand, Espion...)', value: this.draft.backgroundCustom });
      input.addEventListener('input', e => this.draft.backgroundCustom = e.target.value);
      body.appendChild(input);
      body.appendChild(el('p', { class: 'muted' }, "Note tes maîtrises et particularité d'historique dans les notes de ta fiche une fois créée."));
    }
  },

  renderAbilities(body) {
    body.appendChild(el('h2', {}, 'Détermine tes caractéristiques'));
    const methodRow = el('div', { class: 'adv-row' });
    for (const [m, label] of [['standard', 'Tableau standard'], ['pointbuy', 'Achat de points'], ['random', 'Lancer les dés']]) {
      methodRow.appendChild(el('button', {
        class: 'adv-btn' + (this.draft.abilityMethod === m ? ' active' : ''),
        onclick: () => { this.draft.abilityMethod = m; this.assignments = {}; this.rolledPool = null; this.render(); }
      }, label));
    }
    body.appendChild(methodRow);

    const raceBonus = raceAbilityBonuses(this.draft.raceIndex, this.draft.subraceIndex);

    if (this.draft.abilityMethod === 'pointbuy') {
      if (!this.assignments.str) ABILITY_ORDER.forEach(a => this.assignments[a] = 8);
      const spent = ABILITY_ORDER.reduce((s, a) => s + (POINT_BUY_COST[this.assignments[a]] || 0), 0);
      body.appendChild(el('div', { class: 'points-remaining' }, `Points utilisés : ${spent} / 27`));
      const grid = el('div', { class: 'ability-grid' });
      for (const a of ABILITY_ORDER) {
        const dec = el('button', { class: 'icon-btn', onclick: () => { if (this.assignments[a] > 8) { this.assignments[a]--; this.render(); } } }, '−');
        const inc = el('button', {
          class: 'icon-btn', onclick: () => {
            const cur = this.assignments[a];
            if (cur < 15) {
              const cost = POINT_BUY_COST[cur + 1] - POINT_BUY_COST[cur];
              if (spent + cost <= 27) { this.assignments[a]++; this.render(); }
            }
          }
        }, '+');
        grid.appendChild(el('div', { class: 'ability-box' }, [
          el('div', { class: 'ability-name' }, ABILITY_NAMES[a]),
          el('div', { class: 'ability-row' }, [dec, el('span', { class: 'ability-val' }, String(this.assignments[a])), inc]),
          el('div', { class: 'ability-bonus' }, raceBonus[a] ? `+${raceBonus[a]} racial → ${this.assignments[a] + raceBonus[a]}` : '')
        ]));
      }
      body.appendChild(grid);
      return;
    }

    let pool = STANDARD_ARRAY;
    if (this.draft.abilityMethod === 'random') {
      if (!this.rolledPool) {
        body.appendChild(el('button', {
          class: 'btn btn-primary', onclick: () => {
            this.rolledPool = Array.from({ length: 6 }, () => {
              const rolls = rollNdX(4, 6).sort((a, b) => b - a).slice(0, 3);
              return rolls.reduce((a, b) => a + b, 0);
            }).sort((a, b) => b - a);
            this.assignments = {};
            this.render();
          }
        }, '🎲 Lancer 4d6 (garder les 3 meilleurs) ×6'));
        return;
      }
      pool = this.rolledPool;
    }

    body.appendChild(el('p', { class: 'muted' }, `Valeurs disponibles : ${pool.join(', ')}. Assigne chaque valeur à une caractéristique.`));
    const poolCounts = {};
    pool.forEach(v => poolCounts[v] = (poolCounts[v] || 0) + 1);
    const grid = el('div', { class: 'ability-grid' });
    for (const a of ABILITY_ORDER) {
      const select = el('select', { class: 'ability-select' });
      select.appendChild(el('option', { value: '' }, '—'));
      const seen = new Set();
      for (const v of pool) {
        if (seen.has(v)) continue;
        seen.add(v);
        const usedElsewhere = ABILITY_ORDER.filter(ab => ab !== a && this.assignments[ab] === v).length;
        if (usedElsewhere >= poolCounts[v] && this.assignments[a] !== v) continue;
        select.appendChild(el('option', { value: v }, String(v)));
      }
      select.value = this.assignments[a] || '';
      select.addEventListener('change', e => { this.assignments[a] = e.target.value ? parseInt(e.target.value) : null; this.render(); });
      grid.appendChild(el('div', { class: 'ability-box' }, [
        el('div', { class: 'ability-name' }, ABILITY_NAMES[a]),
        select,
        el('div', { class: 'ability-bonus' }, raceBonus[a] ? `+${raceBonus[a]} racial` : '')
      ]));
    }
    body.appendChild(grid);
  },

  renderSkills(body) {
    body.appendChild(el('h2', {}, 'Compétences'));
    const cls = getClass(this.draft.classIndex);
    const bg = this.draft.backgroundIndex ? getBackground(this.draft.backgroundIndex) : null;
    const bgSkills = [];
    if (bg) {
      for (const p of bg.proficiencies) {
        const skill = DATA.skills.find(s => p.toLowerCase().includes(s.name.toLowerCase()));
        if (skill) bgSkills.push(skill.index);
      }
    }
    body.appendChild(el('p', { class: 'muted' }, bgSkills.length ? `Maîtrises accordées par ton historique : ${bgSkills.map(i => getSkill(i).name).join(', ')}` : ''));

    if (!cls.skill_choice) { body.appendChild(el('p', {}, 'Cette classe ne propose pas de choix de compétence.')); return; }
    body.appendChild(el('p', {}, `Choisis ${cls.skill_choice.choose} compétence(s) parmi :`));
    const grid = el('div', { class: 'skill-check-grid' });
    for (const optName of cls.skill_choice.options) {
      const skill = DATA.skills.find(s => s.name === optName);
      if (!skill) continue;
      const checked = this.draft.skillProficiencies.includes(skill.index);
      const box = el('label', { class: 'skill-check' + (checked ? ' checked' : '') });
      const cb = el('input', { type: 'checkbox' });
      cb.checked = checked;
      cb.addEventListener('change', () => {
        if (cb.checked) {
          if (this.draft.skillProficiencies.length >= cls.skill_choice.choose) { cb.checked = false; toast(`Tu ne peux choisir que ${cls.skill_choice.choose} compétence(s).`, 'warn'); return; }
          this.draft.skillProficiencies.push(skill.index);
        } else {
          this.draft.skillProficiencies = this.draft.skillProficiencies.filter(i => i !== skill.index);
        }
        this.render();
      });
      box.appendChild(cb);
      box.appendChild(document.createTextNode(' ' + skill.name));
      grid.appendChild(box);
    }
    body.appendChild(grid);
    this._bgSkillsCache = bgSkills;
  },

  renderEquipment(body) {
    body.appendChild(el('h2', {}, 'Équipement de départ'));
    const cls = getClass(this.draft.classIndex);
    const bg = this.draft.backgroundIndex ? getBackground(this.draft.backgroundIndex) : null;
    const fixed = [...cls.starting_equipment, ...(bg ? bg.equipment : [])];
    body.appendChild(el('div', { class: 'info-panel' }, [
      el('p', {}, [el('b', {}, 'Équipement automatique : '), fixed.join(', ') || 'aucun']),
      ...(cls.starting_equipment_options.map(o => el('p', {}, `Choix de classe : ${o}`))),
      ...(bg ? bg.equipment_choices.map(o => el('p', {}, `Choix d'historique : ${o}`)) : [])
    ]));
    body.appendChild(el('p', { class: 'muted' }, "Note ci-dessous les objets que tu choisis parmi les options ci-dessus (un par ligne). Tu pourras gérer ton inventaire complet plus tard sur ta fiche."));
    const textarea = el('textarea', { class: 'text-input', rows: '4', placeholder: 'Ex: Épée longue\nBouclier\nArmure de cuir clouté' });
    textarea.value = (this.draft.equipmentChoices || []).join('\n');
    textarea.addEventListener('input', e => this.draft.equipmentChoices = e.target.value.split('\n').map(s => s.trim()).filter(Boolean));
    body.appendChild(textarea);
    this.draft.equipmentChoices = [...fixed, ...(this.draft.equipmentChoices || []).filter(x => !fixed.includes(x))];
  },

  renderDetails(body) {
    body.appendChild(el('h2', {}, 'Détails du personnage'));
    const bg = this.draft.backgroundIndex ? getBackground(this.draft.backgroundIndex) : null;

    const nameInput = el('input', { type: 'text', class: 'text-input', placeholder: 'Nom du personnage', value: this.draft.name });
    nameInput.addEventListener('input', e => this.draft.name = e.target.value);
    body.appendChild(el('label', {}, ['Nom', nameInput]));

    const alignInput = el('input', { type: 'text', class: 'text-input', placeholder: 'Ex : Loyal Bon', value: this.draft.alignment });
    alignInput.addEventListener('input', e => this.draft.alignment = e.target.value);
    body.appendChild(el('label', {}, ['Alignement', alignInput]));

    if (bg) {
      body.appendChild(el('h3', {}, "Trait de personnalité, idéal, lien, défaut"));
      body.appendChild(this.pickOneOf('Trait de personnalité', bg.personality_traits.options, 'personality'));
      body.appendChild(this.pickOneOf('Idéal', bg.ideals, 'ideal'));
      body.appendChild(this.pickOneOf('Lien', bg.bonds, 'bond'));
      body.appendChild(this.pickOneOf('Défaut', bg.flaws, 'flaw'));
    }

    const backstory = el('textarea', { class: 'text-input', rows: '4', placeholder: 'Histoire de ton personnage (optionnel)' });
    backstory.value = this.draft.backstory;
    backstory.addEventListener('input', e => this.draft.backstory = e.target.value);
    body.appendChild(el('label', {}, ['Histoire', backstory]));
  },

  pickOneOf(label, options, field) {
    const wrap = el('div', { class: 'field-block' });
    wrap.appendChild(el('div', { class: 'field-label' }, label));
    const select = el('select', { class: 'text-input' });
    select.appendChild(el('option', { value: '' }, '— choisir —'));
    options.forEach(o => select.appendChild(el('option', { value: o }, o.length > 90 ? o.slice(0, 90) + '…' : o)));
    select.value = this.draft[field] || '';
    select.addEventListener('change', e => this.draft[field] = e.target.value);
    wrap.appendChild(select);
    return wrap;
  },

  renderSummary(body) {
    body.appendChild(el('h2', {}, 'Résumé'));
    const race = getRace(this.draft.raceIndex);
    const sub = this.draft.subraceIndex ? getSubrace(this.draft.raceIndex, this.draft.subraceIndex) : null;
    const cls = getClass(this.draft.classIndex);
    const abilities = finalAbilityScores(this.draft);
    body.appendChild(el('div', { class: 'summary-card' }, [
      el('h3', {}, this.draft.name || 'Aventurier sans nom'),
      el('p', {}, `${sub ? sub.name : race.name} · ${cls.name} · Niveau 1`),
      el('div', { class: 'ability-grid' }, ABILITY_ORDER.map(a => el('div', { class: 'ability-box small' }, [
        el('div', { class: 'ability-name' }, a.toUpperCase()),
        el('div', { class: 'ability-val' }, String(abilities[a])),
        el('div', { class: 'ability-bonus' }, fmtMod(abilityMod(abilities[a])))
      ])))
    ]));
  },

  finish() {
    if (!this.draft.name) this.draft.name = 'Aventurier sans nom';
    const char = buildCharacterFromDraft(this.draft);
    this.onDone(char);
  }
};
