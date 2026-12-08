// Éditeur complet de fiche : accès libre à absolument tout (import de
// personnage déjà créé ailleurs, correction, homebrew...).
const Editor = {
  data: null,
  onSave: null,
  onCancel: null,

  open(root, char, onSave, onCancel) {
    this.root = root;
    this.data = JSON.parse(JSON.stringify(char));
    this.onSave = onSave;
    this.onCancel = onCancel;
    this.render();
  },

  render() {
    const d = this.data;
    this.root.innerHTML = '';
    const wrap = el('div', { class: 'editor fade-in' });
    wrap.appendChild(el('h2', {}, `Édition libre — ${d.name || 'personnage'}`));
    wrap.appendChild(el('p', { class: 'muted' }, "Modifie absolument tout ce que tu veux : idéal pour importer un personnage déjà créé ou corriger une valeur."));

    wrap.appendChild(this.section('Identité', this.identityFields()));
    wrap.appendChild(this.section('Caractéristiques', this.abilityFields()));
    wrap.appendChild(this.section('Combat', this.combatFields()));
    wrap.appendChild(this.section('Jets de sauvegarde', this.saveFields()));
    wrap.appendChild(this.section('Compétences', this.skillFields()));

    const nav = el('div', { class: 'wizard-nav' });
    nav.appendChild(el('button', { class: 'btn', onclick: () => this.onCancel() }, 'Annuler'));
    nav.appendChild(el('div', { class: 'spacer' }));
    nav.appendChild(el('button', { class: 'btn btn-primary btn-glow', onclick: () => this.save() }, '💾 Enregistrer'));
    wrap.appendChild(nav);

    this.root.appendChild(wrap);
  },

  section(title, content) {
    return el('div', { class: 'editor-section' }, [el('h3', {}, title), content]);
  },

  numberField(label, value, onChange, opts = {}) {
    const input = el('input', { type: 'number', class: 'text-input', value: String(value) });
    if (opts.min !== undefined) input.min = opts.min;
    if (opts.max !== undefined) input.max = opts.max;
    if (opts.step !== undefined) input.step = opts.step;
    input.addEventListener('input', () => onChange(input.value === '' ? 0 : (opts.step ? parseFloat(input.value) : parseInt(input.value))));
    return el('label', {}, [label, input]);
  },

  textField(label, value, onChange) {
    const input = el('input', { type: 'text', class: 'text-input', value: value || '' });
    input.addEventListener('input', () => onChange(input.value));
    return el('label', {}, [label, input]);
  },

  selectField(label, options, value, onChange) {
    const select = el('select', { class: 'text-input' });
    for (const o of options) select.appendChild(el('option', { value: o.v }, o.l));
    select.value = value || '';
    select.addEventListener('change', () => onChange(select.value));
    return el('label', {}, [label, select]);
  },

  identityFields() {
    const d = this.data;
    const grid = el('div', { class: 'editor-grid' });
    grid.appendChild(this.textField('Nom', d.name, v => d.name = v));
    grid.appendChild(this.selectField('Race', DATA.races.map(r => ({ v: r.index, l: r.name })), d.raceIndex, v => { d.raceIndex = v; d.subraceIndex = null; this.render(); }));
    const race = getRace(d.raceIndex);
    if (race && race.subraces.length) {
      grid.appendChild(this.selectField('Sous-race', [{ v: '', l: '— aucune —' }, ...race.subraces.map(s => ({ v: s.index, l: s.name }))], d.subraceIndex, v => d.subraceIndex = v || null));
    }
    grid.appendChild(this.selectField('Classe', DATA.classes.map(c => ({ v: c.index, l: c.name })), d.classIndex, v => { d.classIndex = v; d.subclassIndex = null; this.render(); }));
    const cls = getClass(d.classIndex);
    if (cls && cls.subclasses.length) {
      grid.appendChild(this.selectField('Sous-classe / voie', [{ v: '', l: '— aucune —' }, ...allSubclasses(cls.index).map(s => ({ v: s.index, l: s.name + (s.srd ? '' : ` (${s.source})`) }))], d.subclassIndex, v => d.subclassIndex = v || null));
    }
    grid.appendChild(this.selectField('Historique', [{ v: '', l: '— personnalisé —' }, ...DATA.backgrounds.map(b => ({ v: b.index, l: b.name }))], d.backgroundIndex, v => { d.backgroundIndex = v || null; if (!v) d.backgroundCustom = d.backgroundCustom || 'Personnalisé'; }));
    if (!d.backgroundIndex) {
      grid.appendChild(this.textField('Nom de l\'historique personnalisé', d.backgroundCustom, v => d.backgroundCustom = v));
    }
    grid.appendChild(this.textField('Alignement', d.alignment, v => d.alignment = v));
    grid.appendChild(this.numberField('Niveau', d.level, v => d.level = Math.max(1, Math.min(20, v)), { min: 1, max: 20 }));
    grid.appendChild(this.numberField("Points d'expérience", d.xp, v => d.xp = Math.max(0, v)));
    return grid;
  },

  abilityFields() {
    const d = this.data;
    const grid = el('div', { class: 'editor-grid' });
    for (const a of ABILITY_ORDER) {
      grid.appendChild(this.numberField(ABILITY_NAMES[a], d.abilities[a], v => d.abilities[a] = Math.max(1, Math.min(30, v)), { min: 1, max: 30 }));
    }
    return grid;
  },

  combatFields() {
    const d = this.data;
    const grid = el('div', { class: 'editor-grid' });
    grid.appendChild(this.numberField('Vitesse (m)', speedInMeters(d.speed), v => d.speed = v, { step: 0.5, min: 0 }));
    grid.appendChild(this.numberField('PV maximum', d.hp.max, v => d.hp.max = Math.max(1, v)));
    grid.appendChild(this.numberField('PV actuels', d.hp.current, v => d.hp.current = v));
    grid.appendChild(this.numberField('PV temporaires', d.hp.temp, v => d.hp.temp = Math.max(0, v)));
    grid.appendChild(this.numberField('Dés de vie (total)', d.hitDiceTotal, v => d.hitDiceTotal = Math.max(1, v)));
    grid.appendChild(this.numberField('Dés de vie utilisés', d.hitDiceUsed, v => d.hitDiceUsed = Math.max(0, v)));
    const manualAC = el('input', { type: 'number', class: 'text-input', value: d.manualAC !== null && d.manualAC !== undefined ? d.manualAC : '' });
    manualAC.placeholder = 'Auto (armure équipée)';
    manualAC.addEventListener('input', () => d.manualAC = manualAC.value === '' ? null : parseInt(manualAC.value));
    grid.appendChild(el('label', {}, ['CA (vide = calcul auto)', manualAC]));
    return grid;
  },

  saveFields() {
    const d = this.data;
    const grid = el('div', { class: 'skill-check-grid' });
    for (const a of ABILITY_ORDER) {
      const checked = d.saveProficiencies.includes(a);
      const box = el('label', { class: 'skill-check' + (checked ? ' checked' : '') });
      const cb = el('input', { type: 'checkbox' });
      cb.checked = checked;
      cb.addEventListener('change', () => {
        d.saveProficiencies = cb.checked ? [...d.saveProficiencies, a] : d.saveProficiencies.filter(x => x !== a);
        box.classList.toggle('checked', cb.checked);
      });
      box.appendChild(cb);
      box.appendChild(document.createTextNode(' ' + ABILITY_NAMES[a]));
      grid.appendChild(box);
    }
    return grid;
  },

  skillFields() {
    const d = this.data;
    const grid = el('div', { class: 'skill-edit-grid' });
    grid.appendChild(el('div', { class: 'skill-edit-head' }, [el('span', {}, 'Compétence'), el('span', {}, 'Maîtrise'), el('span', {}, 'Expertise')]));
    for (const s of DATA.skills) {
      const prof = d.skillProficiencies.includes(s.index);
      const expert = d.skillExpertise.includes(s.index);
      const profCb = el('input', { type: 'checkbox' });
      profCb.checked = prof;
      const expertCb = el('input', { type: 'checkbox' });
      expertCb.checked = expert;
      profCb.addEventListener('change', () => {
        d.skillProficiencies = profCb.checked ? [...d.skillProficiencies, s.index] : d.skillProficiencies.filter(x => x !== s.index);
        if (!profCb.checked) { expertCb.checked = false; d.skillExpertise = d.skillExpertise.filter(x => x !== s.index); }
      });
      expertCb.addEventListener('change', () => {
        if (expertCb.checked && !profCb.checked) { profCb.checked = true; d.skillProficiencies = [...d.skillProficiencies, s.index]; }
        d.skillExpertise = expertCb.checked ? [...d.skillExpertise, s.index] : d.skillExpertise.filter(x => x !== s.index);
      });
      grid.appendChild(el('div', { class: 'skill-edit-row' }, [
        el('span', {}, `${s.name} (${s.ability.toUpperCase()})`),
        profCb,
        expertCb
      ]));
    }
    return grid;
  },

  save() {
    if (!this.data.name.trim()) { toast('Donne un nom à ton personnage.', 'warn'); return; }
    this.onSave(this.data);
  }
};
