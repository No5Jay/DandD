// Plateau de dés : lancer, animation, diffusion en direct (room) + historique (db)
const DICE_SET = [2, 4, 6, 8, 10, 12, 16, 20, 30, 100];

const DiceTray = {
  open: false,
  count: 1,
  sides: 20,
  modifier: 0,
  mode: 'normal', // normal | advantage | disadvantage
  label: '',
  unsubRolls: null,
  unsubLive: null,
  feed: [],
  onFeedChange: null, // callback(feedArray), pour l'écran de table
  onRollEvent: null, // callback(data), pour l'animation sur les cartes de perso

  mount(root) {
    this.root = root;
    this.render();
    this.wireLive();
  },

  destroy() {
    if (this.unsubRolls) this.unsubRolls();
    if (this.unsubLive) this.unsubLive();
  },

  wireLive() {
    const code = AppState.campaign.code;
    this.unsubRolls = Backend.subscribeRolls(code, list => {
      this.feed = list;
      this.renderFeed();
    });
    this.unsubLive = Backend.onRoll(data => {
      if (data.code !== code) return;
      this.playAnimationFor(data);
    });
  },

  toggle() {
    this.open = !this.open;
    this.render();
  },

  setSides(s) {
    this.sides = s;
    this.mode = 'normal';
    this.render();
  },

  render() {
    if (!this.root) return;
    this.root.innerHTML = '';
    const fab = el('button', { class: 'dice-fab', onclick: () => this.toggle() }, this.diceIcon(this.sides));
    this.root.appendChild(fab);

    const panel = el('div', { class: 'dice-panel' + (this.open ? ' open' : '') });

    panel.appendChild(el('div', { class: 'dice-panel-head' }, [
      el('span', {}, '🎲 Table de jets'),
      el('button', { class: 'icon-btn', onclick: () => this.toggle() }, '✕')
    ]));

    const grid = el('div', { class: 'dice-grid' });
    for (const s of DICE_SET) {
      const btn = el('button', {
        class: 'die-btn' + (this.sides === s ? ' active' : ''),
        onclick: () => this.setSides(s)
      }, `d${s}`);
      grid.appendChild(btn);
    }
    panel.appendChild(grid);

    const controls = el('div', { class: 'dice-controls' });
    const countInput = el('input', { type: 'number', min: '1', max: '20', value: this.count, class: 'dice-num' });
    countInput.addEventListener('input', e => this.count = Math.max(1, Math.min(20, parseInt(e.target.value) || 1)));
    const modInput = el('input', { type: 'number', value: this.modifier, class: 'dice-num' });
    modInput.addEventListener('input', e => this.modifier = parseInt(e.target.value) || 0);
    const labelInput = el('input', { type: 'text', placeholder: 'Raison du jet (optionnel)', class: 'dice-label-input', value: this.label });
    labelInput.addEventListener('input', e => this.label = e.target.value);

    controls.appendChild(el('label', {}, ['Nombre de dés', countInput]));
    controls.appendChild(el('label', {}, ['Modificateur', modInput]));
    panel.appendChild(controls);
    panel.appendChild(labelInput);

    if (this.sides === 20) {
      const advRow = el('div', { class: 'adv-row' });
      for (const m of [['normal', 'Normal'], ['advantage', 'Avantage'], ['disadvantage', 'Désavantage']]) {
        const b = el('button', {
          class: 'adv-btn' + (this.mode === m[0] ? ' active' : ''),
          onclick: () => { this.mode = m[0]; this.render(); }
        }, m[1]);
        advRow.appendChild(b);
      }
      panel.appendChild(advRow);
    }

    const rollBtn = el('button', { class: 'btn btn-primary roll-btn', onclick: () => this.performRoll() }, `Lancer ${this.count}d${this.sides}${this.modifier ? fmtMod(this.modifier) : ''}`);
    panel.appendChild(rollBtn);

    panel.appendChild(el('div', { class: 'dice-stage', id: 'dice-stage' }));

    panel.appendChild(el('div', { class: 'feed-title' }, 'Derniers jets de la table'));
    panel.appendChild(el('div', { class: 'dice-feed', id: 'dice-feed' }));

    this.root.appendChild(panel);
    this.renderFeed();
  },

  diceIcon(sides) {
    return `d${sides}`;
  },

  async performRoll() {
    let results, total, sides = this.sides, count = this.count, natRoll = null;
    if (sides === 20 && this.mode !== 'normal' && count === 1) {
      const a = rollDie(20), b = rollDie(20);
      natRoll = this.mode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
      results = [a, b];
      total = natRoll + this.modifier;
    } else {
      results = rollNdX(count, sides);
      total = results.reduce((a, b) => a + b, 0) + this.modifier;
      if (sides === 20 && count === 1) natRoll = results[0];
    }

    const char = AppState.currentCharacter;
    const payload = {
      id: uid(),
      code: AppState.campaign.code,
      pseudo: AppState.pseudo,
      color: colorForPseudo(AppState.pseudo),
      characterName: char ? char.name : null,
      label: this.label || null,
      sides, count, modifier: this.modifier, mode: this.mode,
      results, total, natRoll,
      ts: Date.now()
    };

    this.playAnimationFor(payload, true);
    await this.broadcastRoll(payload);
  },

  async broadcastRoll(payload) {
    Backend.emitRoll(payload);
    await Backend.pushRoll(AppState.campaign.code, payload);
    if (Backend.mode === 'local') {
      Backend.subscribeRolls(AppState.campaign.code, list => { this.feed = list; this.renderFeed(); });
    }
  },

  basePayload(extra) {
    const char = AppState.currentCharacter;
    return {
      id: uid(), code: AppState.campaign.code, pseudo: AppState.pseudo, color: colorForPseudo(AppState.pseudo),
      characterName: char ? char.name : null, ts: Date.now(), ...extra
    };
  },

  // Une attaque complète en un clic : jet d'attaque (d20) puis dégâts,
  // avec une animation de combat (épée / flèche selon l'arme).
  async performWeaponAttack(weapon, characterName) {
    const atkRoll = rollDie(20);
    const atkTotal = atkRoll + (weapon.attackBonus || 0);
    const atkPayload = this.basePayload({
      characterName: characterName || (AppState.currentCharacter && AppState.currentCharacter.name),
      label: `Attaque : ${weapon.name}`, sides: 20, count: 1, modifier: weapon.attackBonus || 0, mode: 'normal',
      results: [atkRoll], total: atkTotal, natRoll: atkRoll,
      weaponName: weapon.name, range: weapon.range || 'melee', combatPhase: 'attack'
    });
    this.playCombatAnimation(atkPayload, true);
    await this.broadcastRoll(atkPayload);

    const m = /^(\d+)d(\d+)/.exec(weapon.damageDice || '');
    if (!m) return;
    await new Promise(r => setTimeout(r, 950));

    let results = rollNdX(parseInt(m[1]), parseInt(m[2]));
    let total = results.reduce((a, b) => a + b, 0) + (weapon.damageBonus || 0);
    if (weapon.bonusDice) {
      const bm = /^(\d+)d(\d+)/.exec(weapon.bonusDice);
      if (bm) {
        const bonusResults = rollNdX(parseInt(bm[1]), parseInt(bm[2]));
        results = results.concat(bonusResults);
        total += bonusResults.reduce((a, b) => a + b, 0);
      }
    }
    const dmgPayload = this.basePayload({
      characterName: characterName || (AppState.currentCharacter && AppState.currentCharacter.name),
      label: `Dégâts : ${weapon.name} (${formatWeaponDamage(weapon)})`, sides: parseInt(m[2]), count: results.length, modifier: weapon.damageBonus || 0, mode: 'normal',
      results, total, natRoll: null,
      weaponName: weapon.name, range: weapon.range || 'melee', combatPhase: 'damage'
    });
    this.playCombatAnimation(dmgPayload, true);
    await this.broadcastRoll(dmgPayload);
  },

  playAnimationFor(data, isMine) {
    if (data.combatPhase) { this.playCombatAnimation(data, isMine); return; }
    const stage = document.getElementById('dice-stage');
    const cls = data.natRoll === 20 ? ' crit' : (data.natRoll === 1 ? ' fumble' : '');
    const who = el('div', { class: 'roll-anim' + cls });
    const die = el('div', { class: 'die-spin' }, `d${data.sides}`);
    who.appendChild(die);
    const resultLine = el('div', { class: 'roll-anim-result' });
    who.appendChild(resultLine);
    if (stage) {
      stage.innerHTML = '';
      stage.appendChild(who);
    }
    if (data.natRoll === 20) toast(`${data.pseudo} fait un 20 NATUREL !`, 'crit');
    if (data.natRoll === 1) toast(`${data.pseudo} fait un échec critique (1)…`, 'fumble');
    if (this.onRollEvent) this.onRollEvent(data);
    if (!stage) return;
    setTimeout(() => {
      die.classList.add('settled');
      const detail = data.count > 1 || data.results.length > 1 ? `(${data.results.join(', ')})` : '';
      resultLine.innerHTML = `<b>${data.total}</b> <span class="roll-detail">${data.count}d${data.sides}${data.modifier ? fmtMod(data.modifier) : ''} ${detail}</span>`;
      if (!isMine) toast(`${data.pseudo} a lancé ${data.count}d${data.sides} : ${data.total}${data.label ? ' — ' + data.label : ''}`);
    }, 700);
  },

  playCombatAnimation(data, isMine) {
    const stage = document.getElementById('dice-stage');
    if (this.onRollEvent) this.onRollEvent(data);
    if (!stage) return;
    const isAttack = data.combatPhase === 'attack';
    const critCls = data.natRoll === 20 ? ' crit' : (data.natRoll === 1 ? ' fumble' : '');
    if (isAttack) {
      stage.innerHTML = '';
      const zone = el('div', { class: 'combat-zone' + critCls });
      const animEl = el('div', { class: 'combat-anim ' + (data.range === 'ranged' ? 'anim-arrow' : 'anim-melee') });
      animEl.appendChild(el('div', { class: data.range === 'ranged' ? 'arrow' : 'blade' }));
      zone.appendChild(animEl);
      zone.appendChild(el('div', { class: 'combat-label' }, `Jet d'attaque — ${data.weaponName}`));
      const resultLine = el('div', { class: 'combat-result' });
      zone.appendChild(resultLine);
      stage.appendChild(zone);
      if (data.natRoll === 20) toast(`${data.pseudo} touche avec un 20 NATUREL !`, 'crit');
      if (data.natRoll === 1) toast(`${data.pseudo} rate lamentablement (1 naturel)…`, 'fumble');
      setTimeout(() => {
        animEl.classList.add('settled');
        resultLine.innerHTML = `<b>${data.total}</b>`;
        if (!isMine) toast(`${data.pseudo} attaque avec ${data.weaponName} : ${data.total} au jet d'attaque`);
      }, 650);
    } else {
      const dmgZone = el('div', { class: 'combat-damage-result' + critCls });
      dmgZone.appendChild(el('div', { class: 'combat-label' }, `Dégâts — ${data.weaponName}`));
      const resultLine = el('div', { class: 'combat-result' }, '…');
      dmgZone.appendChild(resultLine);
      stage.appendChild(dmgZone);
      setTimeout(() => {
        resultLine.innerHTML = `<b>${data.total}</b> <span class="roll-detail">(${data.results.join(', ')})</span>`;
        if (!isMine) toast(`${data.pseudo} inflige ${data.total} dégâts avec ${data.weaponName}`);
      }, 350);
    }
  },

  renderFeed() {
    renderRollFeedInto(document.getElementById('dice-feed'), this.feed, 30);
    if (this.onFeedChange) this.onFeedChange(this.feed);
  }
};

function renderRollFeedInto(host, feed, limit) {
  if (!host) return;
  host.innerHTML = '';
  if (!feed.length) {
    host.appendChild(el('div', { class: 'feed-empty' }, 'Aucun jet pour le moment. Lancez les dés !'));
    return;
  }
  for (const r of feed.slice(0, limit)) {
    const line = el('div', { class: 'feed-item' + (r.natRoll === 20 ? ' feed-crit' : r.natRoll === 1 ? ' feed-fumble' : '') });
    line.appendChild(el('span', { class: 'feed-dot', style: `background:${r.color || '#888'}` }));
    line.appendChild(el('span', { class: 'feed-who' }, r.characterName || r.pseudo));
    line.appendChild(el('span', { class: 'feed-formula' }, `${r.count}d${r.sides}${r.modifier ? fmtMod(r.modifier) : ''}`));
    line.appendChild(el('span', { class: 'feed-total' }, String(r.total)));
    if (r.label) line.appendChild(el('span', { class: 'feed-label' }, r.label));
    host.appendChild(line);
  }
}
