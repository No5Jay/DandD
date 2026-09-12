# Configurer Firebase pour Forge & Grimoire

Ça prend environ 5 minutes. Une seule personne (toi) a besoin d'un compte —
tes amis n'auront jamais à en créer un.

## 1. Créer le projet

1. Va sur https://console.firebase.google.com
2. Connecte-toi avec un compte Google (celui que tu veux).
3. Clique **"Ajouter un projet"**, donne-lui un nom (ex : `forge-grimoire`), continue avec les options par défaut.

## 2. Activer l'authentification anonyme

1. Dans le menu de gauche : **Build > Authentication**.
2. Onglet **"Sign-in method"**.
3. Clique sur **"Anonymous"** dans la liste des fournisseurs, active-le, enregistre.

(Ça ne montre jamais rien à tes amis — c'est juste une identité technique invisible en coulisses.)

## 3. Activer Firestore (la base de données)

1. Menu de gauche : **Build > Firestore Database**.
2. **"Créer une base de données"**.
3. Choisis une région proche de vous (ex : `eur3 (europe-west)`).
4. Démarre en **mode production** (on va coller nos propres règles juste après).

## 4. Coller les règles de sécurité

1. Dans Firestore, onglet **"Règles"**.
2. Remplace tout le contenu par :

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```

3. Clique **"Publier"**.

(Ça veut dire : toute personne qui a ouvert le site — donc identifiée anonymement à l'étape 2 — peut lire/écrire. C'est le même niveau de sécurité qu'un lien privé partagé entre amis.)

## 5. Récupérer la configuration

1. Icône ⚙️ en haut à gauche > **"Paramètres du projet"**.
2. Onglet **"Général"**, tout en bas : **"Vos applications"**.
3. Clique l'icône **`</>`** (Web) pour ajouter une appli web.
4. Donne-lui un nom (ex : `site`), **ne coche pas** "Firebase Hosting" (on utilise Vercel).
5. Firebase affiche un bloc `firebaseConfig = {...}` — copie-le en entier.

## 6. Colle-le dans le site

Ouvre le fichier `firebase-config.js` à la racine du projet et remplace son
contenu par ce que Firebase t'a donné, en gardant `window.FIREBASE_CONFIG =`
devant, par exemple :

```js
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSy...",
  authDomain: "forge-grimoire-xxxx.firebaseapp.com",
  projectId: "forge-grimoire-xxxx",
  storageBucket: "forge-grimoire-xxxx.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef"
};
```

C'est tout — une fois ce fichier mis à jour et le site déployé (voir
`DEPLOY.md`), le site utilisera automatiquement Firebase au lieu du mode
hors-ligne.
