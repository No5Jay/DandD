// Plateau de dés : lancer, animation, diffusion en direct (room) + historique (db)
const DICE_SET = [2, 4, 6, 8, 10, 12, 16, 20, 30, 100];

// Calcule un jet (avantage/désavantage seulement pour 1d20)
function computeRoll(count, sides, modifier, mode) {
  let results, total, natRoll = null;
  if (sides === 20 && mode !== 'normal' && count === 1) {
    const a = rollDie(20), b = rollDie(20);
    natRoll = mode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
    results = [a, b];
    total = natRoll + modifier;
  } else {
    results = rollNdX(count, sides);
    total = results.reduce((x, y) => x + y, 0) + modifier;
    if (sides === 20 && count === 1) natRoll = results[0];
  }
  return { results, total, natRoll };
}

const DiceTray = {
  open: false,
  count: 1,
  sides: 20,
  modifier: 0,
  mode: 'normal', // normal | advantage | disadvantage
  label: '',
  secret: false, // MJ uniquement : le jet n'est montré à personne d'autre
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

    const gm = isGameMaster(AppState.pseudo);
    const panel = el('div', { class: 'dice-panel' + (this.open ? ' open' : '') + (gm && this.secret ? ' secret-mode' : '') });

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

    if (gm) {
      panel.appendChild(el('button', {
        class: 'secret-toggle' + (this.secret ? ' on' : ''),
        onclick: () => { this.secret = !this.secret; this.render(); }
      }, this.secret ? '🔒 Jet secret : ACTIVÉ — les joueurs ne verront rien' : '🔓 Jet visible par la table (clique pour passer en secret)'));
    }

    const rollBtn = el('button', { class: 'btn btn-primary roll-btn', onclick: () => this.performRoll() }, `${gm && this.secret ? '🔒 Lancer en secret' : 'Lancer'} ${this.count}d${this.sides}${this.modifier ? fmtMod(this.modifier) : ''}`);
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
    const sides = this.sides, count = this.count;
    const { results, total, natRoll } = computeRoll(count, sides, this.modifier, this.mode);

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
    // Jet secret du MJ : on le garde pour lui, rien n'est envoyé à la table
    if (this.secret && isGameMaster(AppState.pseudo)) {
      await SecretDice.save(payload);
      return;
    }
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
  // opts.target = { name, ac } : on sait si ça touche (CA connue) ou on demande
  // (opts.askHit). Renvoie { hit, crit, damage } pour retirer les PV du monstre.
  async performWeaponAttack(weapon, characterName, opts = {}) {
    const target = opts.target || null;
    const mode = opts.mode || 'normal';
    const { results: atkResults, total: atkTotal, natRoll: atkRoll } = computeRoll(1, 20, weapon.attackBonus || 0, mode);
    let hit = null;
    if (target) {
      if (atkRoll === 20) hit = true;
      else if (atkRoll === 1) hit = false;
      else if (target.ac !== null && target.ac !== undefined) hit = atkTotal >= target.ac;
    }
    const atkPayload = this.basePayload({
      characterName: characterName || (AppState.currentCharacter && AppState.currentCharacter.name),
      label: `Attaque : ${weapon.name}${target ? ' → ' + target.name : ''}${hit === true ? ' (touché)' : hit === false ? ' (raté)' : ''}`,
      sides: 20, count: 1, modifier: weapon.attackBonus || 0, mode,
      results: atkResults, total: atkTotal, natRoll: atkRoll,
      weaponName: weapon.name, range: weapon.range || 'melee', combatPhase: 'attack',
      targetName: target ? target.name : null, hit
    });
    this.playCombatAnimation(atkPayload, true);
    await this.broadcastRoll(atkPayload);

    if (target) {
      if (hit === null && opts.askHit) hit = await opts.askHit(atkTotal, atkRoll);
      if (!hit) {
        await new Promise(r => setTimeout(r, 700));
        toast(`${weapon.name} rate ${target.name}…`, 'fumble');
        return { hit: false, crit: false, damage: 0 };
      }
    }
    await new Promise(r => setTimeout(r, 950));
    const crit = !!target && atkRoll === 20;
    const damage = await this.performDamageRoll(weapon, characterName, { crit, target });
    return { hit: true, crit, damage };
  },

  // Dégâts seuls (ou après un jet d'attaque réussi). crit = dés doublés.
  async performDamageRoll(weapon, characterName, opts = {}) {
    const m = /^(\d+)d(\d+)/.exec(weapon.damageDice || '');
    if (!m) return 0;
    const mult = opts.crit ? 2 : 1;
    let results = rollNdX(parseInt(m[1]) * mult, parseInt(m[2]));
    let total = results.reduce((a, b) => a + b, 0) + (weapon.damageBonus || 0);
    if (weapon.bonusDice) {
      const bm = /^(\d+)d(\d+)/.exec(weapon.bonusDice);
      if (bm) {
        const bonusResults = rollNdX(parseInt(bm[1]) * mult, parseInt(bm[2]));
        results = results.concat(bonusResults);
        total += bonusResults.reduce((a, b) => a + b, 0);
      }
    }
    total = Math.max(0, total);
    const target = opts.target || null;
    const dmgPayload = this.basePayload({
      characterName: characterName || (AppState.currentCharacter && AppState.currentCharacter.name),
      label: `Dégâts : ${weapon.name} (${formatWeaponDamage(weapon)})${opts.crit ? ' — CRITIQUE, dés doublés' : ''}${target ? ' → ' + target.name : ''}`,
      sides: parseInt(m[2]), count: results.length, modifier: weapon.damageBonus || 0, mode: 'normal',
      results, total, natRoll: null,
      weaponName: weapon.name, range: weapon.range || 'melee', combatPhase: 'damage',
      targetName: target ? target.name : null
    });
    this.playCombatAnimation(dmgPayload, true);
    await this.broadcastRoll(dmgPayload);
    return total;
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
        const tag = data.hit === true ? ' <span class="hit-tag ok">Touché !</span>' : data.hit === false ? ' <span class="hit-tag ko">Raté</span>' : '';
        resultLine.innerHTML = `<b>${data.total}</b>${tag}`;
        if (data.targetName) zone.querySelector('.combat-label').textContent = `${data.weaponName} → ${data.targetName}`;
        if (!isMine) toast(`${data.pseudo} attaque ${data.targetName || ''} avec ${data.weaponName} : ${data.total}${data.hit === true ? ' — touché !' : data.hit === false ? ' — raté' : ''}`);
      }, 650);
    } else {
      const dmgZone = el('div', { class: 'combat-damage-result' + critCls });
      dmgZone.appendChild(el('div', { class: 'combat-label' }, `Dégâts — ${data.weaponName}`));
      const resultLine = el('div', { class: 'combat-result' }, '…');
      dmgZone.appendChild(resultLine);
      stage.appendChild(dmgZone);
      setTimeout(() => {
        resultLine.innerHTML = `<b>${data.total}</b> <span class="roll-detail">(${data.results.join(', ')})</span>`;
        if (!isMine) toast(`${data.pseudo} inflige ${data.total} dégâts${data.targetName ? ' à ' + data.targetName : ''} avec ${data.weaponName}`);
      }, 350);
    }
  },

  renderFeed() {
    renderRollFeedInto(document.getElementById('dice-feed'), this.feed, 30);
    if (this.onFeedChange) this.onFeedChange(this.feed);
  }
};

// ---------- Dés secrets du MJ ----------
const SecretDice = {
  feed: [],
  unsub: null,
  count: 1, sides: 20, modifier: 0, mode: 'normal', label: '',

  start() {
    if (this.unsub) return;
    this.unsub = Backend.subscribeSecretRolls(AppState.pseudo, list => {
      this.feed = list;
      this.refreshViews();
    });
  },

  stop() {
    if (this.unsub) { this.unsub(); this.unsub = null; }
    this.feed = [];
  },

  // Met à jour tous les historiques de jets secrets affichés à l'écran
  refreshViews() {
    document.querySelectorAll('[data-secret-feed]').forEach(host => renderRollFeedInto(host, this.feed, 50, 'Aucun jet secret pour le moment.'));
  },

  async save(payload) {
    await Backend.pushSecretRoll({ ...payload, secret: true, dm: AppState.pseudo });
    if (Backend.mode === 'local') { this.stop(); this.start(); }
  },

  // Petit plateau de dés autonome pour l'Antre du MJ
  renderPanel(host) {
    host.innerHTML = '';
    const panel = el('div', { class: 'secret-panel' });
    panel.appendChild(el('h3', {}, '🔒 Dés secrets'));
    panel.appendChild(el('p', { class: 'muted' }, 'Ces jets restent entre toi et les dés : aucun joueur ne les voit.'));

    const grid = el('div', { class: 'dice-grid' });
    for (const s of DICE_SET) {
      grid.appendChild(el('button', {
        class: 'die-btn' + (this.sides === s ? ' active' : ''),
        onclick: () => { this.sides = s; this.mode = 'normal'; this.renderPanel(host); }
      }, `d${s}`));
    }
    panel.appendChild(grid);

    const countInput = el('input', { type: 'number', min: '1', max: '20', value: this.count, class: 'dice-num' });
    countInput.addEventListener('input', e => { this.count = Math.max(1, Math.min(20, parseInt(e.target.value) || 1)); rollBtn.textContent = this.btnLabel(); });
    const modInput = el('input', { type: 'number', value: this.modifier, class: 'dice-num' });
    modInput.addEventListener('input', e => { this.modifier = parseInt(e.target.value) || 0; rollBtn.textContent = this.btnLabel(); });
    const labelInput = el('input', { type: 'text', placeholder: 'Raison du jet (ex : Discrétion du gobelin)', class: 'dice-label-input', value: this.label });
    labelInput.addEventListener('input', e => this.label = e.target.value);
    panel.appendChild(el('div', { class: 'dice-controls' }, [
      el('label', {}, ['Nombre de dés', countInput]),
      el('label', {}, ['Modificateur', modInput])
    ]));
    panel.appendChild(labelInput);

    if (this.sides === 20) {
      const advRow = el('div', { class: 'adv-row' });
      for (const m of [['normal', 'Normal'], ['advantage', 'Avantage'], ['disadvantage', 'Désavantage']]) {
        advRow.appendChild(el('button', {
          class: 'adv-btn' + (this.mode === m[0] ? ' active' : ''),
          onclick: () => { this.mode = m[0]; this.renderPanel(host); }
        }, m[1]));
      }
      panel.appendChild(advRow);
    }

    const stage = el('div', { class: 'dice-stage' });
    const rollBtn = el('button', { class: 'btn btn-primary roll-btn', onclick: () => this.roll(stage) }, this.btnLabel());
    panel.appendChild(rollBtn);
    panel.appendChild(stage);

    panel.appendChild(el('div', { class: 'feed-title' }, 'Mes derniers jets secrets'));
    const feed = el('div', { class: 'dice-feed', 'data-secret-feed': '1' });
    panel.appendChild(feed);
    host.appendChild(panel);
    renderRollFeedInto(feed, this.feed, 50, 'Aucun jet secret pour le moment.');
  },

  btnLabel() {
    return `🔒 Lancer en secret ${this.count}d${this.sides}${this.modifier ? fmtMod(this.modifier) : ''}`;
  },

  async roll(stage) {
    const { results, total, natRoll } = computeRoll(this.count, this.sides, this.modifier, this.mode);
    const payload = {
      id: uid(), code: AppState.campaign ? AppState.campaign.code : null,
      pseudo: AppState.pseudo, color: colorForPseudo(AppState.pseudo), characterName: null,
      label: this.label || null, sides: this.sides, count: this.count, modifier: this.modifier, mode: this.mode,
      results, total, natRoll, ts: Date.now()
    };
    const cls = natRoll === 20 ? ' crit' : (natRoll === 1 ? ' fumble' : '');
    const anim = el('div', { class: 'roll-anim' + cls });
    const die = el('div', { class: 'die-spin' }, `d${payload.sides}`);
    const resultLine = el('div', { class: 'roll-anim-result' });
    anim.appendChild(die); anim.appendChild(resultLine);
    stage.innerHTML = '';
    stage.appendChild(anim);
    setTimeout(() => {
      die.classList.add('settled');
      const detail = payload.count > 1 || results.length > 1 ? `(${results.join(', ')})` : '';
      resultLine.innerHTML = `<b>${total}</b> <span class="roll-detail">${payload.count}d${payload.sides}${payload.modifier ? fmtMod(payload.modifier) : ''} ${detail}</span>`;
    }, 700);
    await this.save(payload);
  }
};

function renderRollFeedInto(host, feed, limit, emptyText) {
  if (!host) return;
  host.innerHTML = '';
  if (!feed.length) {
    host.appendChild(el('div', { class: 'feed-empty' }, emptyText || 'Aucun jet pour le moment. Lancez les dés !'));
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
