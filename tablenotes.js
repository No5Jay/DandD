// Notes de la table : un carnet commun, séparé des fiches de personnage.
// Chaque note est visible par toute la table ou seulement par son auteur,
// et peut contenir une image ou un fichier (indice, portrait, plan…).
const TableNotes = {
  code: null, root: null, unsub: null, notes: [], editing: null,

  mount(root, code, isDM) {
    this.destroy();
    this.root = root; this.code = code; this.isDM = isDM; this.editing = null;
    root.innerHTML = '';
    this.formBox = el('div', {});
    this.listBox = el('div', { class: 'tnote-list' }, el('p', { class: 'muted' }, 'Chargement des notes…'));
    root.appendChild(this.formBox);
    root.appendChild(this.listBox);
    this.renderForm();
    this.subscribe();
  },

  subscribe() {
    if (this.unsub) this.unsub();
    this.unsub = Backend.subscribeTableNotes(this.code, list => { this.notes = list; this.renderList(); });
  },

  destroy() { if (this.unsub) this.unsub(); this.unsub = null; this.root = null; this.notes = []; },

  draftKey() { return `note_draft_${this.code}_${AppState.pseudo}`; },

  // Le formulaire n'est jamais redessiné quand une note arrive : on ne perd
  // pas ce qu'on est en train d'écrire. Le brouillon survit à un rechargement.
  renderForm() {
    const n = this.editing;
    this.formBox.innerHTML = '';
    const draft = n || (LS.get(this.draftKey(), null) || {});
    const title = el('input', { type: 'text', class: 'text-input', placeholder: 'Titre (ex : Session 3, le village maudit)', value: draft.title || '' });
    const text = el('textarea', { class: 'text-input', rows: '4', placeholder: 'Ce qui s\'est passé, un nom à retenir, une piste à suivre…' });
    text.value = draft.text || '';
    const who = el('select', { class: 'text-input' }, [el('option', { value: 'all' }, '👥 Visible par toute la table'), el('option', { value: 'me' }, '🔒 Visible par moi seul')]);
    who.value = draft.secret ? 'me' : 'all';
    const keep = () => { if (!n) LS.set(this.draftKey(), { title: title.value, text: text.value, secret: who.value === 'me' }); };
    title.addEventListener('input', keep); text.addEventListener('input', keep); who.addEventListener('change', keep);
    const pick = Files.picker(n ? n.file : null, { kind: 'note' });
    const code = this.code;
    const btn = el('button', { class: 'btn btn-primary', onclick: () => Files.busy(btn, async () => {
      if (!title.value.trim() && !text.value.trim() && !pick.has()) { toast('Écris quelque chose ou ajoute une image.', 'warn'); return; }
      const file = await pick.commit();
      const now = Date.now();
      await Backend.saveTableNote({
        id: n ? n.id : uid(), code, author: AppState.pseudo, title: title.value.trim(), text: text.value.trim(),
        secret: who.value === 'me', file, createdAt: n ? n.createdAt : now, updatedAt: now
      });
      pick.cleanup(file);
      if (!n) LS.set(this.draftKey(), null);
      toast(n ? 'Note modifiée.' : 'Note ajoutée.', 'success');
      if (!this.root || this.code !== code) return;
      this.editing = null;
      this.renderForm();
      if (Backend.mode === 'local') this.subscribe();
    }) }, n ? 'Enregistrer' : 'Ajouter la note');
    this.formBox.appendChild(el('div', { class: 'tnote-form' }, [
      n ? el('b', {}, 'Modifier la note') : null, title, text, pick.root,
      el('div', { class: 'tnote-form-end' }, [who, n ? el('button', { class: 'btn', onclick: () => { this.editing = null; this.renderForm(); } }, 'Annuler') : null, btn])
    ]));
  },

  renderList() {
    if (!this.root) return;
    this.listBox.innerHTML = '';
    const list = this.notes.filter(n => !n.secret || n.author === AppState.pseudo);
    if (!list.length) { this.listBox.appendChild(el('p', { class: 'muted' }, 'Aucune note pour le moment. La première est pour toi !')); return; }
    for (const n of list) {
      const mine = n.author === AppState.pseudo;
      const card = el('div', { class: 'tnote' + (n.secret ? ' secret' : '') });
      const head = el('div', { class: 'tnote-head' }, [
        el('div', {}, [
          n.title ? el('b', { class: 'tnote-title' }, n.title) : null,
          el('div', { class: 'muted' }, `${n.secret ? '🔒 ' : ''}${n.author} · ${new Date(n.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`)
        ])
      ]);
      const acts = el('div', { class: 'tnote-actions' });
      if (mine) acts.appendChild(el('button', { class: 'icon-btn', title: 'Modifier', onclick: () => { this.editing = n; this.renderForm(); this.formBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, '✎'));
      if (mine || this.isDM) acts.appendChild(el('button', { class: 'icon-btn', title: 'Supprimer', onclick: () => this.confirmDelete(n) }, '✕'));
      head.appendChild(acts);
      card.appendChild(head);
      if (n.text) card.appendChild(el('div', { class: 'tnote-text' }, n.text));
      if (n.file) card.appendChild(Files.thumb(n.file, 'large'));
      this.listBox.appendChild(card);
    }
  },

  confirmDelete(n) {
    const ov = Sheet.modal('Supprimer cette note ?', b => {
      b.appendChild(el('p', {}, `La note${n.title ? ` « ${n.title} »` : ''} de ${n.author} sera effacée pour toute la table.`));
      b.appendChild(el('button', { class: 'btn btn-danger', onclick: async () => {
        ov.remove();
        await Backend.deleteTableNote(n.id);
        Files.remove(n.file);
        if (this.editing && this.editing.id === n.id) { this.editing = null; this.renderForm(); }
        if (Backend.mode === 'local') this.subscribe();
      } }, 'Supprimer'));
    });
  }
};
