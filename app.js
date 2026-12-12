const AppState = {
  pseudo: LS.get('dnd_pseudo', ''),
  campaign: null, // table active, ou null quand on est sur "Mon espace"
  currentCharacter: null,
  view: 'login', // login | home | table
  charList: [],
  myCharacters: [],
  unsubMyChars: null,
  unsubChars: null,
  unsubPeers: null,
};

const App = {
  root: null,
  expandedCards: {},
  mapOpen: false,
  notesOpen: false,
  onMyCharactersChange: null,

  async init() {
    this.root = document.getElementById('app');
    this.root.innerHTML = '<div class="loading-screen"><div class="loading-emblem">⚔</div><p>Chargement du grimoire des règles…</p></div>';
    await loadData();
    await Backend.init();
    if (Backend.mode === 'local') {
      toast('Mode hors-ligne : la synchronisation multijoueur est indisponible dans ce contexte. Les données restent sur cet appareil.', 'warn');
    }
    this.goLogin();
  },

  goLogin() {
    AppState.view = 'login';
    this.teardownAll();
    this.renderLogin();
  },

  renderLogin() {
    this.root.innerHTML = '';
    const wrap = el('div', { class: 'login-screen fade-in' });
    wrap.appendChild(el('div', { class: 'login-emblem' }, '🐉'));
    wrap.appendChild(el('h1', { class: 'app-title' }, 'Forge & Grimoire'));
    wrap.appendChild(el('p', { class: 'app-subtitle' }, "Fiches de personnages, jets de dés partagés et campagnes D&D 5e entre amis"));

    const pseudoInput = el('input', { type: 'text', class: 'text-input big', placeholder: "Ton pseudo d'aventurier", value: AppState.pseudo });
    wrap.appendChild(pseudoInput);

    const enterBtn = el('button', {
      class: 'btn btn-primary big', onclick: () => {
        const pseudo = pseudoInput.value.trim();
        if (!pseudo) { toast('Entre un pseudo.', 'warn'); return; }
        AppState.pseudo = pseudo; LS.set('dnd_pseudo', pseudo);
        this.goHome();
      }
    }, 'Entrer');
    pseudoInput.addEventListener('keydown', e => { if (e.key === 'Enter') enterBtn.click(); });
    wrap.appendChild(enterBtn);
    wrap.appendChild(el('p', { class: 'muted login-hint' }, "Tes personnages restent liés à ton pseudo : tu les retrouveras à chaque connexion, quelle que soit la table que tu rejoins."));

    this.root.appendChild(wrap);
  },

  goHome() {
    AppState.view = 'home';
    AppState.campaign = null;
    this.teardownCampaign();
    this.renderShell();
  },

  enterCampaign(camp) {
    AppState.campaign = camp;
    AppState.view = 'table';
    if (isGameMaster(AppState.pseudo)) {
      const recent = LS.get('dm_recent_tables', []).filter(c => c !== camp.code);
      recent.unshift(camp.code);
      LS.set('dm_recent_tables', recent.slice(0, 12));
    }
    Backend.rememberTable(AppState.pseudo, camp.code).catch(e => console.error('Mes tables :', e));
    this.mapOpen = false;
    this.notesOpen = false;
    Backend.setPresence({ pseudo: AppState.pseudo, code: camp.code, color: colorForPseudo(AppState.pseudo) });
    this.renderShell();
    this.wirePresence();
  },

  leaveCampaign() {
    this.teardownCampaign();
    AppState.campaign = null;
    AppState.view = 'home';
    this.mapOpen = false;
    this.renderShell();
  },

  teardownCampaign() {
    if (AppState.unsubChars) { AppState.unsubChars(); AppState.unsubChars = null; }
    if (AppState.unsubPeers) { AppState.unsubPeers(); AppState.unsubPeers = null; }
    DiceTray.onFeedChange = null;
    DiceTray.onRollEvent = null;
    DiceTray.destroy();
    Sheet.destroy();
    BattleMap.destroy();
    TableNotes.destroy();
    Initiative.destroy();
  },

  teardownAll() {
    if (AppState.unsubMyChars) { AppState.unsubMyChars(); AppState.unsubMyChars = null; }
    SecretDice.stop();
    DiceTray.secret = false;
    this.teardownCampaign();
  },

  // ---------- Coquille commune (Mon espace / Table) ----------
  renderShell() {
    this.root.innerHTML = '';
    const shell = el('div', { class: 'campaign-shell fade-in' });

    const header = el('div', { class: 'campaign-header' });
    if (AppState.campaign) {
      header.appendChild(el('div', {}, [
        el('h1', { class: 'app-title small' }, [AppState.campaign.name, isGameMaster(AppState.pseudo) ? el('span', { class: 'dm-badge' }, '👑 MJ') : null]),
        el('div', { class: 'campaign-code' }, ['Code de la table : ', el('b', {}, AppState.campaign.code)])
      ]));
      header.appendChild(el('div', { class: 'presence-row', id: 'presence-row' }));
      header.appendChild(el('button', { class: 'btn', onclick: () => this.leaveCampaign() }, '← Mon espace'));
    } else {
      header.appendChild(el('h1', { class: 'app-title small' }, isGameMaster(AppState.pseudo)
        ? ['Antre du Maître du Jeu', el('span', { class: 'dm-badge' }, '👑 ' + AppState.pseudo)]
        : `Mon espace — ${AppState.pseudo}`));
      header.appendChild(el('button', { class: 'btn', onclick: () => this.goLogin() }, 'Changer de pseudo'));
    }
    shell.appendChild(header);

    const mainArea = el('div', { class: 'main-area', id: 'main-area' });
    shell.appendChild(mainArea);

    if (AppState.campaign) shell.appendChild(el('div', { class: 'dice-tray-root', id: 'dice-root' }));
    shell.appendChild(el('div', { id: 'toast-host' }));

    this.root.appendChild(shell);

    if (AppState.campaign) DiceTray.mount(document.getElementById('dice-root'));

    if (!AppState.unsubMyChars) {
      AppState.unsubMyChars = Backend.subscribeMyCharacters(AppState.pseudo, list => {
        AppState.myCharacters = list;
        if (this.onMyCharactersChange) this.onMyCharactersChange(list);
      });
    }

    if (isGameMaster(AppState.pseudo)) SecretDice.start();

    if (AppState.campaign) this.renderTableView(mainArea);
    else if (isGameMaster(AppState.pseudo)) this.renderDMHome(mainArea);
    else this.renderHomeView(mainArea);
  },

  wirePresence() {
    AppState.unsubPeers = Backend.onPeers(() => {
      const row = document.getElementById('presence-row');
      if (!row) return;
      row.innerHTML = '';
      const peers = Backend.peers().filter(p => p.presence && p.presence.code === AppState.campaign.code);
      for (const p of peers) {
        row.appendChild(el('span', { class: 'presence-pill', style: `border-color:${p.presence.color || '#888'}` }, p.presence.pseudo || '?'));
      }
    });
  },

  // ---------- Mon espace (roster personnel, indépendant des tables) ----------
  renderHomeView(mainArea) {
    mainArea.innerHTML = '';
    const wrap = el('div', {});
    wrap.appendChild(el('div', { class: 'char-list-head' }, [
      el('h2', {}, 'Mes personnages'),
      el('div', { class: 'char-list-actions' }, [
        el('button', { class: 'btn', onclick: () => this.startImport(mainArea, null) }, '📋 Importer un personnage existant'),
        el('button', { class: 'btn btn-primary btn-glow', onclick: () => this.startWizard(mainArea, null) }, '+ Créer un personnage')
      ])
    ]));
    const grid = el('div', { class: 'char-grid', id: 'my-char-grid' });
    wrap.appendChild(grid);

    wrap.appendChild(el('h2', { class: 'section-gap' }, '🏰 Mes tables'));
    const tablesBox = el('div', { class: 'dm-table-list' }, el('p', { class: 'muted' }, 'Chargement des tables…'));
    wrap.appendChild(tablesBox);

    wrap.appendChild(el('h2', { class: 'section-gap' }, 'Rejoindre ou créer une table'));
    wrap.appendChild(this.buildJoinCreateRow());

    mainArea.appendChild(wrap);

    this.loadMyTables(tablesBox);
    this.onMyCharactersChange = list => { this.renderMyCharGrid(grid, list); this.loadMyTables(tablesBox); };
    this.renderMyCharGrid(grid, AppState.myCharacters);
  },

  buildJoinCreateRow() {
    const codeInput = el('input', { type: 'text', class: 'text-input big', placeholder: 'Code de la table', maxlength: '5' });
    const nameInput = el('input', { type: 'text', class: 'text-input big', placeholder: 'Nom de la nouvelle table' });
    const joinBtn = el('button', {
      class: 'btn btn-primary big', onclick: async () => {
        const code = codeInput.value.trim().toUpperCase();
        if (!code) { toast('Entre un code de table.', 'warn'); return; }
        const camp = await Backend.getCampaign(code);
        if (!camp) { toast('Aucune table trouvée avec ce code.', 'warn'); return; }
        this.enterCampaign(camp);
      }
    }, 'Rejoindre');
    const createBtn = el('button', {
      class: 'btn btn-primary big', onclick: async () => {
        const name = nameInput.value.trim() || `Table de ${AppState.pseudo}`;
        const camp = await Backend.createCampaign(name, AppState.pseudo);
        toast(`Table créée ! Code : ${camp.code}`, 'success');
        this.enterCampaign(camp);
      }
    }, 'Créer');
    return el('div', { class: 'table-join-row' }, [
      el('div', { class: 'login-block' }, [el('h3', {}, 'Rejoindre'), codeInput, joinBtn]),
      el('div', { class: 'login-block' }, [el('h3', {}, 'Créer'), nameInput, createBtn])
    ]);
  },

  // ---------- Antre du MJ (page d'accueil de tontonmolex) ----------
  renderDMHome(mainArea) {
    mainArea.innerHTML = '';
    const layout = el('div', { class: 'dm-home' });

    const left = el('div', {});
    left.appendChild(el('p', { class: 'muted' }, "Bienvenue, maître du jeu. Retrouve tes tables, lance tes dés en secret, et prépare la suite de l'aventure."));
    left.appendChild(el('h2', {}, '🏰 Mes tables'));
    const tablesBox = el('div', { class: 'dm-table-list' }, el('p', { class: 'muted' }, 'Chargement des tables…'));
    left.appendChild(tablesBox);

    left.appendChild(el('h2', { class: 'section-gap' }, '📖 Mon bestiaire'));
    left.appendChild(el('p', { class: 'muted' }, 'Prépare tes monstres avant la partie : pendant le combat, bouton « 📖 Bestiaire » dans l\'ordre d\'initiative pour les ajouter en un clic.'));
    const bestiaryBox = el('div', { class: 'bestiary-box' });
    left.appendChild(bestiaryBox);
    Bestiary.renderManager(bestiaryBox, false);

    left.appendChild(el('h2', { class: 'section-gap' }, 'Rejoindre ou créer une table'));
    left.appendChild(this.buildJoinCreateRow());

    left.appendChild(el('div', { class: 'char-list-head section-gap' }, [
      el('h2', {}, 'Mes personnages et PNJ'),
      el('div', { class: 'char-list-actions' }, [
        el('button', { class: 'btn', onclick: () => this.startImport(mainArea, null) }, '📋 Importer'),
        el('button', { class: 'btn btn-primary', onclick: () => this.startWizard(mainArea, null) }, '+ Créer')
      ])
    ]));
    const grid = el('div', { class: 'char-grid' });
    left.appendChild(grid);

    const right = el('div', { class: 'dm-home-side' });
    layout.appendChild(left);
    layout.appendChild(right);
    mainArea.appendChild(layout);

    SecretDice.renderPanel(right);
    this.loadMyTables(tablesBox);
    this.onMyCharactersChange = list => { this.renderMyCharGrid(grid, list); this.loadMyTables(tablesBox); };
    this.renderMyCharGrid(grid, AppState.myCharacters);
  },

  // ---------- Mes tables (joueurs et MJ) ----------
  // On réunit : les tables déjà visitées (gardées avec le pseudo, donc sur
  // tous les appareils), celles de mes personnages et celles que j'ai créées.
  async loadMyTables(box) {
    const turn = this._tablesTurn = (this._tablesTurn || 0) + 1;
    const pseudo = AppState.pseudo;
    const found = {}; // code -> { camp, at }
    try {
      const visited = await Backend.getPlayerTables(pseudo).catch(() => ({}));
      const created = await Backend.listCampaignsByDM(pseudo);
      for (const c of created) found[c.code] = { camp: c, at: c.createdAt || 0 };
      const codes = new Set([...Object.keys(visited), ...AppState.myCharacters.flatMap(c => c.codes || [])]);
      if (isGameMaster(pseudo)) LS.get('dm_recent_tables', []).forEach(c => codes.add(c));
      await Promise.all([...codes].map(async code => {
        if (visited[code] && visited[code].hidden) return;
        if (!found[code]) { const camp = await Backend.getCampaign(code); if (camp) found[code] = { camp, at: 0 }; }
      }));
      for (const code of Object.keys(found)) {
        if (!visited[code]) continue;
        if (visited[code].hidden) delete found[code]; else found[code].at = visited[code].at;
      }
    } catch (e) { console.error('Mes tables :', e); }
    if (turn !== this._tablesTurn || pseudo !== AppState.pseudo) return; // une demande plus récente est en cours
    box.innerHTML = '';
    const list = Object.values(found).sort((a, b) => b.at - a.at);
    if (!list.length) { box.appendChild(el('p', { class: 'muted' }, "Aucune table pour l'instant. Rejoins-en une avec son code : elle restera ensuite affichée ici.")); return; }
    for (const { camp } of list) {
      const mine = AppState.myCharacters.filter(c => (c.codes || []).includes(camp.code)).map(c => c.name);
      box.appendChild(el('div', { class: 'dm-table-item' }, [
        el('div', {}, [el('b', {}, camp.name), el('div', { class: 'muted' }, `Code : ${camp.code}${mine.length ? ' · ' + mine.join(', ') : ''}`)]),
        el('div', { class: 'table-item-actions' }, [
          el('button', { class: 'btn btn-primary small', onclick: () => this.enterCampaign(camp) }, 'Entrer →'),
          el('button', { class: 'icon-btn', title: 'Retirer ou supprimer', onclick: () => this.tableRemoveDialog(camp, box) }, '✕')
        ])
      ]));
    }
  },

  // ✕ : masquer la table chez moi ou, pour son créateur et le MJ, la supprimer
  tableRemoveDialog(camp, box) {
    const canDelete = camp.dm === AppState.pseudo || isGameMaster(AppState.pseudo);
    const ov = Sheet.modal(`Table « ${camp.name} »`, b => {
      b.appendChild(el('p', {}, `Retirer de ma liste : la table n'est plus affichée chez toi, mais elle existe toujours. Tu peux y revenir avec le code ${camp.code}.`));
      b.appendChild(el('button', { class: 'btn btn-primary', onclick: async () => {
        ov.remove();
        await Backend.rememberTable(AppState.pseudo, camp.code, true);
        this.loadMyTables(box);
      } }, 'Retirer de ma liste'));
      if (!canDelete) { b.appendChild(el('p', { class: 'muted section-gap' }, `Seuls ${camp.dm} (qui a créé la table) et le MJ peuvent la supprimer pour tout le monde.`)); return; }
      b.appendChild(el('p', { class: 'section-gap' }, 'Supprimer la table : elle disparaît pour tous les joueurs, définitivement.'));
      b.appendChild(el('button', { class: 'btn btn-danger', onclick: () => { ov.remove(); this.confirmDeleteTable(camp, box); } }, '🗑 Supprimer pour tout le monde…'));
    });
  },

  async confirmDeleteTable(camp, box) {
    let chars;
    try { chars = await Backend.listTableCharacters(camp.code); }
    catch (e) { console.error(e); toast('Impossible de vérifier cette table. Réessaie.', 'warn'); return; }
    const ov = Sheet.modal(`Supprimer « ${camp.name} » ?`, b => {
      b.appendChild(el('p', {}, 'La carte de combat, l\'ordre d\'initiative, les jets de dés et les notes de cette table seront effacés pour tout le monde. On ne peut pas revenir en arrière.'));
      const btn = el('button', { class: 'btn btn-danger', onclick: () => Files.busy(btn, async () => {
        await Backend.deleteCampaign(camp.code);
        LS.set('dm_recent_tables', LS.get('dm_recent_tables', []).filter(c => c !== camp.code));
        ov.remove();
        toast(`Table « ${camp.name} » supprimée.`, 'success');
        if (Backend.mode === 'local') Backend.subscribeMyCharacters(AppState.pseudo, list => { AppState.myCharacters = list; if (this.onMyCharactersChange) this.onMyCharactersChange(list); });
        else this.loadMyTables(box);
      }) }, 'Supprimer définitivement');
      if (chars.length) {
        // Table utilisée : on demande le code pour éviter une fausse manœuvre
        b.appendChild(el('p', {}, [el('b', {}, `⚠ ${chars.length} personnage${chars.length > 1 ? 's' : ''} sur cette table : `), `${chars.map(c => c.name).join(', ')}. Les fiches sont gardées.`]));
        const input = el('input', { type: 'text', class: 'text-input', maxlength: '5', autocomplete: 'off' });
        btn.disabled = true;
        input.addEventListener('input', () => { btn.disabled = input.value.trim().toUpperCase() !== camp.code; });
        b.appendChild(el('label', {}, [`Pour confirmer, écris le code ${camp.code}`, input]));
      }
      b.appendChild(btn);
    });
  },

  renderMyCharGrid(grid, list) {
    grid.innerHTML = '';
    if (!list.length) { grid.appendChild(el('p', { class: 'muted' }, "Tu n'as pas encore de personnage. Crée-en un ou importe celui que tu utilises déjà en partie !")); return; }
    for (const c of list) {
      const race = getRace(c.raceIndex);
      const sub = c.subraceIndex ? getSubrace(c.raceIndex, c.subraceIndex) : null;
      const cls = getClass(c.classIndex);
      const inThisTable = AppState.campaign && (c.codes || []).includes(AppState.campaign.code);

      const card = el('div', { class: 'char-card' });
      card.appendChild(el('div', { class: 'char-card-name' }, c.name));
      card.appendChild(el('div', { class: 'char-card-sub' }, `${sub ? sub.name : (race ? race.name : '?')} · ${cls ? cls.name : '?'} · Niv ${c.level}`));
      card.appendChild(el('div', { class: 'char-card-owner' }, (c.codes || []).length ? `Tables : ${c.codes.join(', ')}` : "Pas encore amené sur une table"));

      const actions = el('div', { class: 'char-card-actions' });
      actions.appendChild(el('button', { class: 'btn small', onclick: () => this.editRosterCharacter(c.id) }, '✏ Modifier'));
      if (AppState.campaign && !inThisTable) {
        actions.appendChild(el('button', { class: 'btn small btn-primary', onclick: () => this.bringCharacterToTable(c) }, '+ Amener à la table'));
      }
      if (inThisTable) {
        actions.appendChild(el('button', { class: 'btn small btn-primary', onclick: () => this.openSheet(c.id) }, 'Ouvrir dans la table →'));
      }
      actions.appendChild(el('button', { class: 'icon-btn', onclick: () => this.confirmDeleteRoster(c) }, '🗑'));
      card.appendChild(actions);

      grid.appendChild(card);
    }
  },

  editRosterCharacter(id) {
    const mainArea = document.getElementById('main-area');
    const c = AppState.myCharacters.find(x => x.id === id);
    if (!c || !mainArea) return;
    mainArea.innerHTML = '';
    const editorRoot = el('div', {});
    mainArea.appendChild(editorRoot);
    Editor.open(editorRoot, c, async (updated) => {
      await Backend.saveCharacter(updated);
      toast('Fiche mise à jour.', 'success');
      this.renderShell();
    }, () => this.renderShell());
  },

  confirmDeleteRoster(c) {
    const overlay = Sheet.modal('Supprimer ce personnage ?', body => {
      body.appendChild(el('p', {}, `${c.name} sera supprimé définitivement, y compris sur toutes les tables où il a été amené.`));
      body.appendChild(el('button', {
        class: 'btn btn-danger', onclick: () => {
          Backend.deleteCharacter(c.id).then(() => toast(`${c.name} supprimé.`, 'info'));
          overlay.remove();
        }
      }, 'Supprimer définitivement'));
    });
  },

  async bringCharacterToTable(c) {
    await Backend.addCharacterToTable(c.id, AppState.campaign.code);
    toast(`${c.name} rejoint la table !`, 'success');
    if (Backend.mode === 'local') {
      Backend.subscribeCharacters(AppState.campaign.code, list => {
        AppState.charList = list;
        const grid = document.getElementById('char-grid');
        if (grid) this.renderCharGrid(grid, list);
      });
      Backend.subscribeMyCharacters(AppState.pseudo, list => {
        AppState.myCharacters = list;
        if (this.onMyCharactersChange) this.onMyCharactersChange(list);
      });
    }
  },

  // ---------- Vue de table (personnages en jeu + dés en direct) ----------
  renderTableView(mainArea) {
    mainArea.innerHTML = '';
    const isDM = isGameMaster(AppState.pseudo) || AppState.pseudo === AppState.campaign.dm;
    const view = el('div', { class: 'table-view' });

    const main = el('div', { class: 'table-view-main' });
    main.appendChild(el('div', { class: 'char-list-head' }, [
      el('h2', {}, 'Vue de la table'),
      el('div', { class: 'char-list-actions' }, [
        el('button', { class: 'btn', onclick: () => this.toggleMap(mapSection, isDM) }, '🗺️ Carte de combat'),
        el('button', { class: 'btn', onclick: () => this.toggleNotes(notesSection, isDM) }, '📜 Notes de la table'),
        el('button', { class: 'btn', onclick: () => this.startImport(mainArea, AppState.campaign.code) }, '📋 Importer un personnage existant'),
        el('button', { class: 'btn btn-primary btn-glow', onclick: () => this.startWizard(mainArea, AppState.campaign.code) }, '+ Créer un personnage')
      ])
    ]));

    const initRoot = el('div', { class: 'init-section hidden', id: 'init-root' });
    main.appendChild(initRoot);

    main.appendChild(el('div', { class: 'bring-row', id: 'bring-row' }));

    const grid = el('div', { class: 'char-grid', id: 'char-grid' });
    main.appendChild(grid);
    view.appendChild(main);

    const side = el('div', { class: 'table-view-side' });
    side.appendChild(el('h3', {}, '🎲 Jets en direct'));
    side.appendChild(el('div', { class: 'live-feed-embed', id: 'live-feed-embed' }));
    if (isGameMaster(AppState.pseudo)) {
      side.appendChild(el('h3', { class: 'section-gap' }, '🔒 Mes jets secrets'));
      side.appendChild(el('p', { class: 'muted' }, 'Active « Jet secret » dans le plateau de dés : le résultat n\'apparaît qu\'ici.'));
      side.appendChild(el('div', { class: 'live-feed-embed', 'data-secret-feed': '1' }));
    }
    view.appendChild(side);

    mainArea.appendChild(view);

    const mapSection = el('div', { class: 'map-section hidden', id: 'map-section' }, [
      el('h2', {}, 'Carte de combat'),
      el('div', { id: 'map-root' })
    ]);
    mainArea.appendChild(mapSection);
    if (this.mapOpen) { mapSection.classList.remove('hidden'); BattleMap.mount(document.getElementById('map-root'), AppState.campaign.code, isDM, AppState.charList); }

    const notesRoot = el('div', {});
    const notesSection = el('div', { class: 'map-section hidden' }, [el('h2', {}, '📜 Notes de la table'), notesRoot]);
    notesSection.notesRoot = notesRoot;
    mainArea.appendChild(notesSection);
    if (this.notesOpen) { notesSection.classList.remove('hidden'); TableNotes.mount(notesRoot, AppState.campaign.code, isDM); }

    Initiative.charList = AppState.charList || [];
    Initiative.mount(initRoot, AppState.campaign.code, isDM);

    if (AppState.unsubChars) AppState.unsubChars();
    AppState.unsubChars = Backend.subscribeCharacters(AppState.campaign.code, list => {
      AppState.charList = list;
      this.renderCharGrid(grid, list);
      Initiative.setCharacters(list);
      if (this.mapOpen) BattleMap.ensurePcTokens(list);
    });

    this.onMyCharactersChange = list => this.renderBringRow(document.getElementById('bring-row'), list);
    this.renderBringRow(document.getElementById('bring-row'), AppState.myCharacters);

    DiceTray.onFeedChange = feed => renderRollFeedInto(document.getElementById('live-feed-embed'), feed, 50);
    renderRollFeedInto(document.getElementById('live-feed-embed'), DiceTray.feed, 50);
    DiceTray.onRollEvent = data => this.flashCardForRoll(data);
    SecretDice.refreshViews();
  },

  toggleMap(mapSection, isDM) {
    this.mapOpen = !this.mapOpen;
    if (this.mapOpen) {
      mapSection.classList.remove('hidden');
      BattleMap.mount(document.getElementById('map-root'), AppState.campaign.code, isDM, AppState.charList);
    } else {
      mapSection.classList.add('hidden');
      BattleMap.destroy();
    }
  },

  toggleNotes(section, isDM) {
    this.notesOpen = !this.notesOpen;
    section.classList.toggle('hidden', !this.notesOpen);
    if (this.notesOpen) {
      TableNotes.mount(section.notesRoot, AppState.campaign.code, isDM);
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else TableNotes.destroy();
  },

  renderBringRow(row, myChars) {
    if (!row) return;
    row.innerHTML = '';
    const notIn = myChars.filter(c => !(c.codes || []).includes(AppState.campaign.code));
    if (!notIn.length) return;
    row.appendChild(el('span', { class: 'bring-label' }, 'Amener un de mes personnages :'));
    for (const c of notIn) {
      row.appendChild(el('button', { class: 'bring-pill', onclick: () => this.bringCharacterToTable(c) }, `+ ${c.name}`));
    }
  },

  flashCardForRoll(data) {
    const grid = document.getElementById('char-grid');
    if (!grid) return;
    const match = data.characterName
      ? grid.querySelector(`[data-charname="${CSS.escape(data.characterName)}"]`)
      : grid.querySelector(`[data-owner="${CSS.escape(data.pseudo)}"]`);
    if (!match) return;
    const bubble = el('div', { class: 'roll-flash-bubble' + (data.natRoll === 20 ? ' crit' : data.natRoll === 1 ? ' fumble' : '') }, '…');
    match.appendChild(bubble);
    setTimeout(() => { bubble.textContent = data.total; }, 650);
    setTimeout(() => bubble.remove(), 2600);
  },

  renderCharGrid(grid, list) {
    grid.innerHTML = '';
    if (!list.length) { grid.appendChild(el('p', { class: 'muted' }, "Aucun personnage sur cette table pour l'instant.")); return; }
    for (const c of list) {
      const race = getRace(c.raceIndex);
      const sub = c.subraceIndex ? getSubrace(c.raceIndex, c.subraceIndex) : null;
      const cls = getClass(c.classIndex);
      const d = derivedStats(c);
      const expanded = !!this.expandedCards[c.id];

      const card = el('div', { class: 'char-card', 'data-charname': c.name, 'data-owner': c.owner });
      const top = el('div', { class: 'char-card-top' });
      top.appendChild(el('div', {}, [
        el('div', { class: 'char-card-name' }, c.name),
        el('div', { class: 'char-card-sub' }, `${sub ? sub.name : (race ? race.name : '?')} · ${cls ? cls.name : '?'} · Niv ${c.level}`),
        el('div', { class: 'char-card-owner' }, `par ${c.owner}`)
      ]));
      card.appendChild(top);

      const hpPct = Math.max(0, Math.min(100, (c.hp.current / c.hp.max) * 100));
      const bar = el('div', { class: 'hp-bar mini' });
      bar.appendChild(el('div', { class: 'hp-bar-fill', style: `width:${hpPct}%` }));
      card.appendChild(bar);
      card.appendChild(el('div', { class: 'char-card-hp-text' }, `${c.hp.current} / ${c.hp.max} PV`));
      if (c.soul && c.soul.name) card.appendChild(el('div', { class: 'char-card-soul' }, `✨ ${c.soul.name}`));
      if ((c.buffs || []).length) {
        card.appendChild(el('div', { class: 'char-card-buffs' }, c.buffs.map(b => el('span', { class: 'buff-pill' + (b.value <= 0 ? ' empty' : ''), title: b.from ? `Donné par ${b.from}` : '' }, `${b.name} ${b.value}`))));
      }

      card.appendChild(el('div', { class: 'char-card-quickstats' }, [
        el('span', {}, `CA ${d.ac}`),
        el('span', {}, `Init ${fmtMod(d.initiative)}`),
        el('span', {}, `Perc. ${d.passivePerception}`)
      ]));

      const abilRow = el('div', { class: 'char-card-abilities' });
      for (const a of ABILITY_ORDER) {
        abilRow.appendChild(el('span', {}, [el('b', {}, a.toUpperCase()), ' ' + fmtMod(abilityMod(c.abilities[a]))]));
      }
      card.appendChild(abilRow);

      const expandBtn = el('button', { class: 'btn small expand-toggle', onclick: (e) => { e.stopPropagation(); this.expandedCards[c.id] = !expanded; this.renderCharGrid(grid, list); } }, expanded ? '▴ Masquer les détails' : '▾ Voir les détails');
      card.appendChild(expandBtn);

      if (expanded) {
        const detail = el('div', { class: 'char-card-detail' });
        const statRow = (label, value) => el('div', { class: 'mini-stat-list-row' }, [el('span', {}, label), el('span', {}, String(value))]);

        const savesList = el('div', { class: 'mini-stat-list' });
        savesList.appendChild(el('div', { class: 'mini-stat-list-title' }, 'Jets de sauvegarde'));
        for (const s of d.saves) savesList.appendChild(statRow(ABILITY_NAMES[s.ability], fmtMod(s.mod)));
        detail.appendChild(savesList);

        const skillsList = el('div', { class: 'mini-stat-list' });
        skillsList.appendChild(el('div', { class: 'mini-stat-list-title' }, 'Compétences maîtrisées'));
        const profSkills = d.skills.filter(s => s.proficient);
        if (!profSkills.length) skillsList.appendChild(el('div', { class: 'muted' }, 'Aucune'));
        for (const s of profSkills) skillsList.appendChild(statRow(s.name, fmtMod(s.mod)));
        detail.appendChild(skillsList);

        if (d.spellcasting) {
          const spellBox = el('div', { class: 'mini-stat-list' });
          spellBox.appendChild(el('div', { class: 'mini-stat-list-title' }, 'Incantation'));
          spellBox.appendChild(statRow('DD', d.spellcasting.saveDC));
          spellBox.appendChild(statRow('Attaque', fmtMod(d.spellcasting.attackBonus)));
          detail.appendChild(spellBox);
        }
        card.appendChild(detail);
      }

      const openBtn = el('button', { class: 'btn btn-primary small', onclick: (e) => { e.stopPropagation(); this.openSheet(c.id); } }, 'Fiche complète →');
      card.appendChild(openBtn);

      grid.appendChild(card);
    }
  },

  startWizard(mainArea, code) {
    BattleMap.destroy();
    mainArea.innerHTML = '';
    const wizardRoot = el('div', {});
    mainArea.appendChild(wizardRoot);
    Wizard.start(wizardRoot, code ? [code] : [], AppState.pseudo, async (char) => {
      await Backend.saveCharacter(char);
      toast(`${char.name} rejoint l'aventure !`, 'success');
      if (code) this.openSheet(char.id); else this.renderShell();
    });
  },

  startImport(mainArea, code) {
    BattleMap.destroy();
    mainArea.innerHTML = '';
    const editorRoot = el('div', {});
    mainArea.appendChild(editorRoot);
    const draft = blankCharacter(code ? [code] : [], AppState.pseudo);
    Editor.open(editorRoot, draft, async (finished) => {
      await Backend.saveCharacter(finished);
      toast(`${finished.name} a rejoint l'aventure !`, 'success');
      if (code) this.openSheet(finished.id); else this.renderShell();
    }, () => this.renderShell());
  },

  openSheet(id) {
    BattleMap.destroy();
    const mainArea = document.getElementById('main-area');
    mainArea.innerHTML = '';
    const sheetRoot = el('div', { class: 'sheet-root' });
    mainArea.appendChild(sheetRoot);
    Sheet.mount(sheetRoot, id, () => {
      Sheet.destroy();
      this.renderShell();
    });
  }
};

window.addEventListener('DOMContentLoaded', () => App.init());
