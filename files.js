// Images et fichiers du site (illustration d'un objet, document de la table,
// fond de la carte de combat). Le contenu est rangé dans la collection
// "files" ; les fiches ne gardent qu'une petite référence { id, name, type }.
const Files = {
  MAX_RAW: 4 * 1024 * 1024, // 4 Mo pour un fichier qui n'est pas une image
  cache: new Map(), // id -> Promise<adresse locale du contenu>

  presets: {
    item: { max: 1000, limit: 450000 },
    note: { max: 1800, limit: 900000 },
    map: { max: 2600, limit: 2600000 }
  },

  readAsDataURL(blob) {
    return new Promise((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(r.result);
      r.onerror = () => ko(new Error('Fichier illisible.'));
      r.readAsDataURL(blob);
    });
  },

  loadImage(src) {
    return new Promise((ok, ko) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ko(new Error("Cette image n'est pas lisible. Essaie en JPG ou en PNG."));
      img.src = src;
    });
  },

  // Réduit l'image pour qu'elle se charge vite chez tout le monde
  async compress(file, preset) {
    const url = URL.createObjectURL(file);
    try {
      const img = await this.loadImage(url);
      const w0 = img.naturalWidth || 1000, h0 = img.naturalHeight || 1000;
      let scale = Math.min(1, preset.max / Math.max(w0, h0));
      for (let tries = 0; tries < 8; tries++) {
        const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#241a12'; // fond des images transparentes
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        for (const q of [0.86, 0.74, 0.6]) {
          const data = cv.toDataURL('image/jpeg', q);
          if (data.length <= preset.limit) return { data, w, h };
        }
        scale *= 0.75;
      }
      throw new Error('Cette image est trop lourde.');
    } finally { URL.revokeObjectURL(url); }
  },

  isImageFile(f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|heic|avif|bmp)$/i.test(f.name); },

  // Envoie un fichier choisi par le joueur ; renvoie la référence à garder
  async upload(file, kind) {
    const preset = this.presets[kind] || this.presets.item;
    const id = uid();
    let ref, data;
    if (this.isImageFile(file)) {
      const r = await this.compress(file, preset);
      data = r.data;
      ref = { id, name: file.name, type: 'image', w: r.w, h: r.h };
    } else {
      if (file.size > this.MAX_RAW) throw new Error('Ce fichier est trop lourd (4 Mo maximum).');
      data = await this.readAsDataURL(file);
      const type = /\.pdf$/i.test(file.name) ? 'pdf' : (/\.txt$/i.test(file.name) ? 'text' : 'other');
      ref = { id, name: file.name, type };
    }
    await Backend.saveFile({ ...ref, owner: AppState.pseudo, createdAt: Date.now() }, data);
    return ref;
  },

  // Adresse locale (blob) du contenu. Le type est imposé par nous, jamais par
  // le fichier : un document piégé ne peut donc pas s'exécuter dans le site.
  url(ref) {
    if (!this.cache.has(ref.id)) {
      const p = (async () => {
        const data = await Backend.getFile(ref.id);
        if (!data) throw new Error('Fichier introuvable.');
        const bin = atob(data.slice(data.indexOf(',') + 1));
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const mime = { image: 'image/jpeg', pdf: 'application/pdf', text: 'text/plain;charset=utf-8' }[ref.type] || 'application/octet-stream';
        return URL.createObjectURL(new Blob([bytes], { type: mime }));
      })();
      p.catch(() => this.cache.delete(ref.id));
      this.cache.set(ref.id, p);
    }
    return this.cache.get(ref.id);
  },

  remove(ref) {
    if (!ref) return;
    Backend.deleteFile(ref).catch(e => console.error('Suppression du fichier :', e));
  },

  icon(ref) { return { image: '🖼', pdf: '📕', text: '📄' }[ref.type] || '📎'; },

  // Vignette cliquable (image) ou étiquette cliquable (autre fichier)
  thumb(ref, cls = '') {
    if (ref.type !== 'image') {
      return el('button', { class: 'file-pill', title: 'Ouvrir le fichier', onclick: () => this.open(ref) }, `${this.icon(ref)} ${ref.name}`);
    }
    const btn = el('button', { class: 'file-thumb ' + cls, title: "Agrandir l'image", onclick: () => this.open(ref) });
    this.url(ref).then(src => btn.appendChild(el('img', { src, alt: ref.name }))).catch(() => { btn.textContent = '🖼'; });
    return btn;
  },

  open(ref) {
    if (ref.type === 'image') {
      const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
      const onKey = e => { if (e.key === 'Escape') close(); };
      const ov = el('div', { class: 'file-viewer', onclick: close }, [el('button', { class: 'icon-btn file-viewer-close', title: 'Fermer' }, '✕')]);
      document.addEventListener('keydown', onKey);
      document.body.appendChild(ov);
      this.url(ref).then(src => ov.appendChild(el('img', { src, alt: ref.name }))).catch(e => { close(); toast(e.message, 'warn'); });
      return;
    }
    Sheet.modal(`${this.icon(ref)} ${ref.name}`, body => {
      const wait = el('p', { class: 'muted' }, 'Chargement du fichier…');
      body.appendChild(wait);
      this.url(ref).then(href => {
        wait.remove();
        const row = el('div', { class: 'adv-row' });
        if (ref.type === 'pdf' || ref.type === 'text') row.appendChild(el('a', { class: 'btn btn-primary', href, target: '_blank', rel: 'noopener' }, 'Ouvrir'));
        row.appendChild(el('a', { class: 'btn', href, download: ref.name }, 'Télécharger'));
        body.appendChild(row);
      }).catch(() => { wait.textContent = "Ce fichier n'est plus disponible."; });
    });
  },

  // Champ « choisir une image ou un fichier » pour les formulaires.
  // commit() envoie le fichier et renvoie la référence finale (ou null) ;
  // cleanup() efface l'ancien fichier, à appeler une fois la fiche enregistrée.
  picker(current, { kind = 'item', imagesOnly = false, onPick = null } = {}) {
    let pending = null, kept = current || null, uploaded = null, previewUrl = null;
    const input = el('input', { type: 'file', accept: imagesOnly ? 'image/*' : 'image/*,.pdf,.txt,.doc,.docx,.odt', class: 'file-input' });
    const preview = el('div', { class: 'file-preview' });
    const draw = () => {
      preview.innerHTML = '';
      if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
      if (pending) {
        if (this.isImageFile(pending)) {
          previewUrl = URL.createObjectURL(pending);
          preview.appendChild(el('img', { src: previewUrl, alt: '' }));
        }
        preview.appendChild(el('span', { class: 'muted' }, pending.name));
      } else if (kept) preview.appendChild(this.thumb(kept));
      if (pending || kept) preview.appendChild(el('button', { class: 'btn small', type: 'button', onclick: () => { pending = null; kept = null; input.value = ''; draw(); if (onPick) onPick(null); } }, 'Retirer'));
    };
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (!f) return;
      if (imagesOnly && !this.isImageFile(f)) { toast('Choisis une image (JPG ou PNG).', 'warn'); input.value = ''; return; }
      pending = f; uploaded = null; draw(); if (onPick) onPick(f);
    });
    draw();
    const root = el('div', { class: 'file-picker' }, [
      el('label', { class: 'btn small file-btn' }, [imagesOnly ? '🖼 Choisir une image' : '🖼 Choisir une image ou un fichier', input]),
      preview
    ]);
    return {
      root,
      has: () => !!(pending || kept),
      commit: async () => {
        if (!pending) return kept;
        if (!uploaded) uploaded = await this.upload(pending, kind);
        return uploaded;
      },
      cleanup: finalRef => { if (current && (!finalRef || finalRef.id !== current.id)) this.remove(current); }
    };
  },

  // Bouton d'enregistrement : évite les doubles clics pendant l'envoi
  async busy(btn, fn) {
    if (btn.disabled) return;
    const label = btn.textContent;
    btn.disabled = true; btn.textContent = 'Enregistrement…';
    try { await fn(); }
    catch (e) { console.error(e); toast(e.message || "L'enregistrement n'a pas marché. Réessaie.", 'warn'); }
    finally { btn.disabled = false; btn.textContent = label; }
  }
};
