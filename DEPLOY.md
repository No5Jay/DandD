# Mettre le site en ligne sur Vercel

Ce dossier est un site statique pur (pas de build, pas de serveur) : le
déployer est très simple, comme pour Fouineur.

## Option A — via GitHub (recommandé, comme pour Fouineur)

1. Crée un nouveau dépôt sur https://github.com/new (vide, sans README).
2. Mets tous les fichiers de ce dossier (`site-vercel/`) à la racine de ce
   dépôt. Le plus simple sans ligne de commande : sur la page du dépôt vide,
   clique **"uploading an existing file"** et glisse-dépose tous les
   fichiers (y compris le dossier `data/`).
3. Va sur https://vercel.com/new, connecte ton compte GitHub si ce n'est
   pas déjà fait, choisis ce dépôt.
4. Vercel détecte un site statique automatiquement ("Other" / pas de
   framework) — laisse les réglages par défaut, clique **"Deploy"**.
5. Après ~30 secondes, Vercel te donne un lien du type
   `https://ton-projet.vercel.app` — c'est le lien à envoyer à tes amis.

## Option B — Vercel CLI (si tu préfères le terminal)

Depuis ce dossier :

```bash
npx vercel --prod
```

Suis les instructions (connexion à ton compte, nom du projet). Vercel
republie le site à chaque fois que tu relances cette commande.

## Mettre à jour le site plus tard

- **Option A** : remplace les fichiers modifiés directement sur GitHub (ou
  repousse depuis ton ordinateur si tu clones le dépôt) — Vercel redéploie
  automatiquement à chaque changement sur la branche principale.
- **Option B** : relance `npx vercel --prod` depuis ce dossier.

## Vérifier que tout fonctionne

Une fois en ligne, ouvre le lien, choisis un pseudo, crée une table. Si
`firebase-config.js` est bien rempli (voir `FIREBASE_SETUP.md`), un
personnage créé doit être visible en te reconnectant depuis un autre
appareil/navigateur avec le même code de table — c'est le signe que
Firebase fonctionne. Si un message "mode hors-ligne" apparaît en bas de
l'écran à l'ouverture, `firebase-config.js` n'est pas encore configuré.
