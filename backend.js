// Abstraction sur le stockage : Firebase (Firestore + Auth anonyme) si un
// projet est configuré, sinon repli local (mono-joueur) via localStorage.
// L'interface (les méthodes ci-dessous) est identique à la version Claude
// Artifact : aucun autre fichier du site n'a besoin de changer.
const Backend = {
  mode: 'local', // 'remote' | 'local'
  db: null,
  auth: null,
  uid: null,
  _presenceTimer: null,
  _peers: [],

  async init() {
    try {
      const hasConfig = typeof window.FIREBASE_CONFIG !== 'undefined' && window.FIREBASE_CONFIG.apiKey && window.FIREBASE_CONFIG.apiKey !== 'REPLACE_ME';
      if (!hasConfig || typeof firebase === 'undefined') {
        this.mode = 'local';
        return this.mode;
      }
      firebase.initializeApp(window.FIREBASE_CONFIG);
      this.auth = firebase.auth();
      this.db = firebase.firestore();
      this.uid = await new Promise((resolve, reject) => {
        const unsub = this.auth.onAuthStateChanged(user => {
          if (user) { unsub(); resolve(user.uid); }
        }, reject);
        this.auth.signInAnonymously().catch(reject);
      });
      this.mode = 'remote';
    } catch (e) {
      console.error('Connexion Firebase impossible, repli local :', e);
      this.mode = 'local';
    }
    return this.mode;
  },

  // ---------- Campagnes ----------
  async createCampaign(name, dmPseudo) {
    const code = genCampaignCode();
    const campaign = { code, name, dm: dmPseudo, createdAt: Date.now() };
    if (this.mode === 'remote') {
      await this.db.collection('campaigns').doc(code).set(campaign);
    } else {
      const all = LS.get('local_campaigns', {});
      all[code] = campaign;
      LS.set('local_campaigns', all);
    }
    return campaign;
  },

  async getCampaign(code) {
    if (this.mode === 'remote') {
      const snap = await this.db.collection('campaigns').doc(code).get();
      return snap.exists ? snap.data() : null;
    } else {
      const all = LS.get('local_campaigns', {});
      return all[code] || null;
    }
  },

  // ---------- Personnages ----------
  async saveCharacter(char) {
    char.updatedAt = Date.now();
    if (this.mode === 'remote') {
      await this.db.collection('characters').doc(char.id).set(char);
    } else {
      const all = LS.get('local_characters', {});
      all[char.id] = char;
      LS.set('local_characters', all);
    }
    return char;
  },

  async deleteCharacter(id) {
    if (this.mode === 'remote') {
      await this.db.collection('characters').doc(id).delete();
    } else {
      const all = LS.get('local_characters', {});
      delete all[id];
      LS.set('local_characters', all);
    }
  },

  subscribeCharacters(code, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('characters').where('codes', 'array-contains', code).onSnapshot(
        snap => cb(snap.docs.map(d => normalizeCharacter(d.data()))),
        () => cb([])
      );
    } else {
      const all = LS.get('local_characters', {});
      cb(Object.values(all).map(normalizeCharacter).filter(c => (c.codes || []).includes(code)));
      return () => { };
    }
  },

  subscribeMyCharacters(pseudo, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('characters').where('owner', '==', pseudo).onSnapshot(
        snap => cb(snap.docs.map(d => normalizeCharacter(d.data()))),
        () => cb([])
      );
    } else {
      const all = LS.get('local_characters', {});
      cb(Object.values(all).map(normalizeCharacter).filter(c => c.owner === pseudo));
      return () => { };
    }
  },

  // Ajoute un buff sur la fiche d'un autre personnage sans écraser le reste
  async addBuff(characterId, buff) {
    if (this.mode === 'remote') {
      await this.db.collection('characters').doc(characterId).update({
        buffs: firebase.firestore.FieldValue.arrayUnion(buff)
      });
    } else {
      const all = LS.get('local_characters', {});
      const c = all[characterId];
      if (!c) return;
      c.buffs = (c.buffs || []).concat([buff]);
      LS.set('local_characters', all);
    }
  },

  async addCharacterToTable(characterId, code) {
    if (this.mode === 'remote') {
      await this.db.collection('characters').doc(characterId).update({
        codes: firebase.firestore.FieldValue.arrayUnion(code)
      });
    } else {
      const all = LS.get('local_characters', {});
      const c = all[characterId];
      if (!c) return;
      c.codes = c.codes || [];
      if (!c.codes.includes(code)) c.codes.push(code);
      LS.set('local_characters', all);
    }
  },

  subscribeCharacter(id, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('characters').doc(id).onSnapshot(
        snap => cb(snap.exists ? normalizeCharacter(snap.data()) : null),
        () => cb(null)
      );
    } else {
      const all = LS.get('local_characters', {});
      cb(all[id] ? normalizeCharacter(all[id]) : null);
      return () => { };
    }
  },

  // ---------- Carte de combat (doc unique par campagne) ----------
  async getMap(code) {
    if (this.mode === 'remote') {
      const snap = await this.db.collection('maps').doc(code).get();
      return snap.exists ? snap.data() : null;
    } else {
      const all = LS.get('local_maps', {});
      return all[code] || null;
    }
  },

  async ensureMap(code) {
    const existing = await this.getMap(code);
    if (existing) return existing;
    const blank = { cols: 16, rows: 10, props: {}, tokens: {} };
    if (this.mode === 'remote') {
      await this.db.collection('maps').doc(code).set(blank);
    } else {
      const all = LS.get('local_maps', {});
      all[code] = blank;
      LS.set('local_maps', all);
    }
    return blank;
  },

  subscribeMap(code, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('maps').doc(code).onSnapshot(
        snap => cb(snap.exists ? snap.data() : null),
        () => cb(null)
      );
    } else {
      const all = LS.get('local_maps', {});
      cb(all[code] || null);
      return () => { };
    }
  },

  // Fusion sûre pour des déplacements concurrents : on cible directement
  // les chemins imbriqués (Firestore ne fusionne pas les objets en
  // profondeur via update(), seulement des chemins "a.b.c" explicites).
  async patchMap(code, patch) {
    if (this.mode === 'remote') {
      const flat = {};
      for (const [topKey, obj] of Object.entries(patch)) {
        for (const [itemId, fields] of Object.entries(obj)) {
          for (const [field, val] of Object.entries(fields)) {
            flat[`${topKey}.${itemId}.${field}`] = val;
          }
        }
      }
      await this.db.collection('maps').doc(code).update(flat);
    } else {
      const all = LS.get('local_maps', {});
      all[code] = deepMerge(all[code] || { cols: 16, rows: 10, props: {}, tokens: {} }, patch);
      LS.set('local_maps', all);
    }
  },

  // Réglages de la carte : image de fond, nombre de cases, quadrillage
  async updateMapSettings(code, settings) {
    if (this.mode === 'remote') {
      await this.db.collection('maps').doc(code).update(settings);
    } else {
      const all = LS.get('local_maps', {});
      Object.assign(all[code], settings);
      LS.set('local_maps', all);
    }
  },

  async removeMapItem(code, kind, id) {
    if (this.mode === 'remote') {
      await this.db.collection('maps').doc(code).update({
        [`${kind}.${id}`]: firebase.firestore.FieldValue.delete()
      });
    } else {
      const all = LS.get('local_maps', {});
      const map = all[code];
      if (!map || !map[kind] || !(id in map[kind])) return;
      delete map[kind][id];
      LS.set('local_maps', all);
    }
  },

  async clearMap(code) {
    if (this.mode === 'remote') {
      await this.db.collection('maps').doc(code).update({ props: {}, tokens: {} });
    } else {
      const all = LS.get('local_maps', {});
      const prev = all[code] || {};
      all[code] = { ...prev, cols: prev.cols || 16, rows: prev.rows || 10, props: {}, tokens: {} };
      LS.set('local_maps', all);
    }
  },

  // ---------- Jets de dés (un document par jet, requête par code) ----------
  async pushRoll(code, roll) {
    if (this.mode === 'remote') {
      await this.db.collection('rolls').doc(roll.id).set({ ...roll, code });
    } else {
      const all = LS.get('local_rolls', {});
      all[code] = all[code] || {};
      all[code][roll.id] = roll;
      LS.set('local_rolls', all);
    }
  },

  subscribeRolls(code, cb) {
    if (this.mode === 'remote') {
      // Pas de orderBy ici : évite d'imposer un index composite Firestore.
      // On trie côté client, largement suffisant pour ce volume.
      return this.db.collection('rolls').where('code', '==', code).onSnapshot(
        snap => cb(snap.docs.map(d => d.data()).sort((a, b) => b.ts - a.ts)),
        () => cb([])
      );
    } else {
      const all = LS.get('local_rolls', {});
      cb(Object.values(all[code] || {}).sort((a, b) => b.ts - a.ts));
      return () => { };
    }
  },

  // ---------- Ordre d'initiative (doc unique par campagne) ----------
  async saveInitiative(code, data) {
    const clean = JSON.parse(JSON.stringify(data));
    if (this.mode === 'remote') {
      await this.db.collection('initiative').doc(code).set(clean);
    } else {
      const all = LS.get('local_initiative', {});
      all[code] = clean;
      LS.set('local_initiative', all);
    }
  },

  // Retire des PV à un monstre de l'initiative (attaque d'un joueur, ou
  // dégâts/soins du MJ : amount négatif = soin, plafonné aux PV max).
  // Transaction : deux joueurs qui frappent en même temps ne s'écrasent pas.
  // Renvoie { hp, maxHp } (hp null si le MJ n'a pas mis de PV) ou null.
  async damageInitiativeEntry(code, entryId, amount) {
    const apply = e => {
      if (!e) return null;
      if (e.maxHp === null || e.maxHp === undefined) return { hp: null, maxHp: null };
      const cur = e.hp === null || e.hp === undefined ? e.maxHp : e.hp;
      return { hp: Math.max(0, Math.min(e.maxHp, cur - amount)), maxHp: e.maxHp };
    };
    if (this.mode === 'remote') {
      const ref = this.db.collection('initiative').doc(code);
      return this.db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        if (!snap.exists) return null;
        const r = apply((snap.data().entries || {})[entryId]);
        if (r && r.hp !== null) tx.update(ref, new firebase.firestore.FieldPath('entries', entryId, 'hp'), r.hp);
        return r;
      });
    }
    const all = LS.get('local_initiative', {});
    const e = all[code] && all[code].entries[entryId];
    const r = apply(e);
    if (r && r.hp !== null) { e.hp = r.hp; LS.set('local_initiative', all); }
    return r;
  },

  subscribeInitiative(code, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('initiative').doc(code).onSnapshot(
        snap => cb(snap.exists ? snap.data() : null),
        () => cb(null)
      );
    } else {
      const all = LS.get('local_initiative', {});
      cb(all[code] ? JSON.parse(JSON.stringify(all[code])) : null);
      return () => { };
    }
  },

  // ---------- Bestiaire du MJ (monstres préparés à l'avance) ----------
  // Un document par MJ : bestiary/<pseudo en minuscules> = { monsters: [...] }
  async saveBestiary(dmPseudo, monsters) {
    const key = String(dmPseudo).trim().toLowerCase();
    const clean = JSON.parse(JSON.stringify(monsters));
    if (this.mode === 'remote') {
      await this.db.collection('bestiary').doc(key).set({ monsters: clean, updatedAt: Date.now() });
    } else {
      const all = LS.get('local_bestiary', {});
      all[key] = clean;
      LS.set('local_bestiary', all);
    }
  },

  async loadBestiary(dmPseudo) {
    const key = String(dmPseudo).trim().toLowerCase();
    if (this.mode === 'remote') {
      const snap = await this.db.collection('bestiary').doc(key).get();
      return snap.exists ? (snap.data().monsters || []) : [];
    }
    return LS.get('local_bestiary', {})[key] || [];
  },

  // ---------- Images et fichiers ----------
  // Un document Firestore est limité à 1 Mo : un contenu plus gros est coupé
  // en morceaux files/<id>, files/<id>_1, files/<id>_2…
  async saveFile(meta, data) {
    const SIZE = 900000;
    const parts = [];
    for (let i = 0; i < data.length; i += SIZE) parts.push(data.slice(i, i + SIZE));
    if (this.mode === 'remote') {
      const col = this.db.collection('files');
      for (let i = 1; i < parts.length; i++) await col.doc(`${meta.id}_${i}`).set({ part: i, data: parts[i] });
      await col.doc(meta.id).set({ ...meta, parts: parts.length, data: parts[0] || '' });
    } else {
      const all = LS.get('local_files', {});
      all[meta.id] = { ...meta, data };
      try { localStorage.setItem('local_files', JSON.stringify(all)); }
      catch { throw new Error('Plus assez de place sur cet appareil (mode hors-ligne).'); }
    }
  },

  async getFile(id) {
    if (this.mode === 'remote') {
      const col = this.db.collection('files');
      const snap = await col.doc(id).get();
      if (!snap.exists) return null;
      const { data, parts } = snap.data();
      const rest = await Promise.all(Array.from({ length: (parts || 1) - 1 }, (_, i) => col.doc(`${id}_${i + 1}`).get()));
      if (rest.some(s => !s.exists)) return null;
      return data + rest.map(s => s.data().data).join('');
    }
    const f = LS.get('local_files', {})[id];
    return f ? f.data : null;
  },

  async deleteFile(ref) {
    if (this.mode === 'remote') {
      const col = this.db.collection('files');
      const snap = await col.doc(ref.id).get();
      if (!snap.exists) return;
      for (let i = 1; i < (snap.data().parts || 1); i++) await col.doc(`${ref.id}_${i}`).delete();
      await col.doc(ref.id).delete();
    } else {
      const all = LS.get('local_files', {});
      delete all[ref.id];
      LS.set('local_files', all);
    }
  },

  // ---------- Tables d'un joueur (retrouvées sur tous ses appareils) ----------
  playerKey(pseudo) { return 'p_' + encodeURIComponent(String(pseudo).trim()); },

  async rememberTable(pseudo, code, hidden = false) {
    const entry = { at: Date.now(), hidden };
    if (this.mode === 'remote') {
      await this.db.collection('players').doc(this.playerKey(pseudo)).set({ pseudo, tables: { [code]: entry } }, { merge: true });
    } else {
      const all = LS.get('local_players', {});
      const key = this.playerKey(pseudo);
      all[key] = all[key] || { pseudo, tables: {} };
      all[key].tables[code] = entry;
      LS.set('local_players', all);
    }
  },

  async getPlayerTables(pseudo) {
    if (this.mode === 'remote') {
      const snap = await this.db.collection('players').doc(this.playerKey(pseudo)).get();
      return snap.exists ? (snap.data().tables || {}) : {};
    }
    return (LS.get('local_players', {})[this.playerKey(pseudo)] || {}).tables || {};
  },

  // Personnages amenés sur une table (une seule lecture, sans abonnement)
  async listTableCharacters(code) {
    if (this.mode === 'remote') {
      const snap = await this.db.collection('characters').where('codes', 'array-contains', code).get();
      return snap.docs.map(d => d.data());
    }
    return Object.values(LS.get('local_characters', {})).filter(c => (c.codes || []).includes(code));
  },

  // Supprime une table pour tout le monde : carte, combat, jets, notes et
  // leurs images. Les personnages sont gardés, juste détachés de la table.
  // La table elle-même part en dernier : en cas de coupure, on peut relancer.
  async deleteCampaign(code) {
    if (this.mode === 'remote') {
      const db = this.db;
      const [map, notes, rolls, chars] = await Promise.all([
        db.collection('maps').doc(code).get(),
        db.collection('tableNotes').where('code', '==', code).get(),
        db.collection('rolls').where('code', '==', code).get(),
        db.collection('characters').where('codes', 'array-contains', code).get()
      ]);
      const files = notes.docs.map(d => d.data().file).filter(Boolean);
      if (map.exists && map.data().bg) files.push(map.data().bg);
      for (const f of files) await this.deleteFile(f);
      for (const d of chars.docs) await d.ref.update({ codes: firebase.firestore.FieldValue.arrayRemove(code) });
      const refs = [...notes.docs, ...rolls.docs].map(d => d.ref);
      refs.push(db.collection('maps').doc(code), db.collection('initiative').doc(code));
      for (let i = 0; i < refs.length; i += 400) {
        const batch = db.batch();
        refs.slice(i, i + 400).forEach(r => batch.delete(r));
        await batch.commit();
      }
      await db.collection('campaigns').doc(code).delete();
      return;
    }
    const notes = LS.get('local_table_notes', {}), maps = LS.get('local_maps', {}), chars = LS.get('local_characters', {});
    const files = Object.values(notes).filter(n => n.code === code).map(n => n.file).filter(Boolean);
    if (maps[code] && maps[code].bg) files.push(maps[code].bg);
    for (const f of files) await this.deleteFile(f);
    for (const id of Object.keys(notes)) if (notes[id].code === code) delete notes[id];
    LS.set('local_table_notes', notes);
    for (const c of Object.values(chars)) c.codes = (c.codes || []).filter(x => x !== code);
    LS.set('local_characters', chars);
    for (const key of ['local_maps', 'local_initiative', 'local_rolls', 'local_campaigns']) {
      const all = LS.get(key, {});
      delete all[code];
      LS.set(key, all);
    }
  },

  // ---------- Notes de la table ----------
  async saveTableNote(note) {
    const clean = JSON.parse(JSON.stringify(note));
    if (this.mode === 'remote') {
      await this.db.collection('tableNotes').doc(note.id).set(clean);
    } else {
      const all = LS.get('local_table_notes', {});
      all[note.id] = clean;
      LS.set('local_table_notes', all);
    }
  },

  async deleteTableNote(id) {
    if (this.mode === 'remote') {
      await this.db.collection('tableNotes').doc(id).delete();
    } else {
      const all = LS.get('local_table_notes', {});
      delete all[id];
      LS.set('local_table_notes', all);
    }
  },

  subscribeTableNotes(code, cb) {
    const sort = list => list.sort((a, b) => b.createdAt - a.createdAt);
    if (this.mode === 'remote') {
      return this.db.collection('tableNotes').where('code', '==', code).onSnapshot(
        snap => cb(sort(snap.docs.map(d => d.data()))),
        e => { console.error('Notes de la table :', e); cb([]); }
      );
    }
    cb(sort(Object.values(LS.get('local_table_notes', {})).filter(n => n.code === code)));
    return () => { };
  },

  // ---------- Jets secrets du MJ ----------
  // Rangés dans une collection à part ("secretRolls") : les joueurs n'écoutent
  // que "rolls", donc ces jets n'apparaissent jamais chez eux.
  async pushSecretRoll(roll) {
    if (this.mode === 'remote') {
      await this.db.collection('secretRolls').doc(roll.id).set(roll);
    } else {
      const all = LS.get('local_secret_rolls', {});
      all[roll.id] = roll;
      LS.set('local_secret_rolls', all);
    }
  },

  subscribeSecretRolls(dmPseudo, cb) {
    if (this.mode === 'remote') {
      return this.db.collection('secretRolls').where('dm', '==', dmPseudo).onSnapshot(
        snap => cb(snap.docs.map(d => d.data()).sort((a, b) => b.ts - a.ts)),
        () => cb([])
      );
    } else {
      const all = LS.get('local_secret_rolls', {});
      cb(Object.values(all).filter(r => r.dm === dmPseudo).sort((a, b) => b.ts - a.ts));
      return () => { };
    }
  },

  async listCampaignsByDM(dmPseudo) {
    if (this.mode === 'remote') {
      const snap = await this.db.collection('campaigns').where('dm', '==', dmPseudo).get();
      return snap.docs.map(d => d.data());
    } else {
      return Object.values(LS.get('local_campaigns', {})).filter(c => c.dm === dmPseudo);
    }
  },

  // ---------- "Live" (présence + relais instantané des jets) ----------
  // Pas de canal pub/sub séparé ici : on s'appuie sur les docChanges de
  // Firestore pour repérer les jets tout juste ajoutés par les autres.
  emitRoll() { /* inutile avec Firestore : pushRoll suffit, voir onRoll */ },

  onRoll(handler) {
    if (this.mode !== 'remote') return () => { };
    const code = AppState.campaign && AppState.campaign.code;
    if (!code) return () => { };
    let ready = false;
    return this.db.collection('rolls').where('code', '==', code).onSnapshot(snap => {
      if (!ready) { ready = true; return; } // ignore le lot initial à l'abonnement
      snap.docChanges().forEach(change => {
        if (change.type === 'added' && change.doc.data().pseudo !== AppState.pseudo) {
          handler(change.doc.data());
        }
      });
    });
  },

  setPresence(patch) {
    if (this.mode !== 'remote' || !this.uid) return;
    const write = () => this.db.collection('presence').doc(this.uid).set({ ...patch, uid: this.uid, updatedAt: Date.now() });
    write();
    if (this._presenceTimer) clearInterval(this._presenceTimer);
    this._presenceTimer = setInterval(write, 20000);
  },

  onPeers(handler) {
    if (this.mode !== 'remote') return () => { };
    return this.db.collection('presence').onSnapshot(snap => {
      this._peers = snap.docs.map(d => d.data());
      handler();
    });
  },

  peers() {
    if (this.mode !== 'remote') return [];
    const cutoff = Date.now() - 45000;
    return this._peers.filter(p => p.updatedAt > cutoff).map(p => ({ presence: p }));
  }
};
