// Toutes les spécialisations officielles (règles 2014) de chaque classe.
// Seules celles du SRD (gratuites) ont leur texte complet dans data/classes.json.
// Pour les autres : nom + lien vers 5e-drs.fr, et le joueur recopie lui-même
// les capacités depuis son livre (elles sont alors gardées sur sa fiche).

const RULES_SITE = 'https://5e-drs.fr/regles/classes/';

// Page de la classe sur 5e-drs.fr
const CLASS_SLUGS = {
  barbarian: 'barbare', bard: 'barde', cleric: 'clerc', druid: 'druide', fighter: 'guerrier', monk: 'moine',
  paladin: 'paladin', ranger: 'rodeur', rogue: 'roublard', sorcerer: 'ensorceleur', warlock: 'occultiste', wizard: 'magicien'
};

// [index, nom, livre, ancre sur 5e-drs.fr (si la spé y existe)]
const EXTRA_SUBCLASSES = {
  barbarian: [
    ['totem-warrior', 'Voie du guerrier totémique', 'Manuel des joueurs'],
    ['ancestral-guardian', 'Voie du gardien ancestral', 'Xanathar'],
    ['storm-herald', 'Voie du héraut de la tempête', 'Xanathar'],
    ['zealot', 'Voie du fanatique', 'Xanathar', 'voie-du-zelateur'],
    ['beast', 'Voie de la bête', 'Tasha'],
    ['wild-magic', 'Voie de la magie sauvage', 'Tasha']
  ],
  bard: [
    ['valor', 'Collège de la vaillance', 'Manuel des joueurs', 'college-de-la-vaillance'],
    ['glamour', 'Collège du charme', 'Xanathar', 'college-de-la-seduction'],
    ['swords', 'Collège des lames', 'Xanathar'],
    ['whispers', 'Collège des murmures', 'Xanathar'],
    ['creation', 'Collège de la création', 'Tasha'],
    ['eloquence', "Collège de l'éloquence", 'Tasha']
  ],
  cleric: [
    ['knowledge', 'Domaine de la connaissance', 'Manuel des joueurs'],
    ['light', 'Domaine de la lumière', 'Manuel des joueurs', 'domaine-de-la-lumiere'],
    ['nature', 'Domaine de la nature', 'Manuel des joueurs'],
    ['tempest', 'Domaine de la tempête', 'Manuel des joueurs'],
    ['trickery', 'Domaine de la duperie', 'Manuel des joueurs', 'domaine-de-la-ruse'],
    ['war', 'Domaine de la guerre', 'Manuel des joueurs', 'domaine-de-la-guerre'],
    ['forge', 'Domaine de la forge', 'Xanathar'],
    ['grave', 'Domaine de la tombe', 'Xanathar'],
    ['order', "Domaine de l'ordre", 'Tasha'],
    ['peace', 'Domaine de la paix', 'Tasha'],
    ['twilight', 'Domaine du crépuscule', 'Tasha']
  ],
  druid: [
    ['moon', 'Cercle de la lune', 'Manuel des joueurs', 'cercle-de-la-lune'],
    ['dreams', 'Cercle des rêves', 'Xanathar'],
    ['shepherd', 'Cercle du berger', 'Xanathar'],
    ['spores', 'Cercle des spores', 'Tasha'],
    ['stars', 'Cercle des étoiles', 'Tasha', 'cercle-des-astres'],
    ['wildfire', 'Cercle du feu sauvage', 'Tasha']
  ],
  fighter: [
    ['battle-master', 'Maître de guerre', 'Manuel des joueurs', 'maitre-de-guerre'],
    ['eldritch-knight', 'Chevalier occulte', 'Manuel des joueurs', 'chevalier-occulte'],
    ['arcane-archer', 'Archer arcanique', 'Xanathar', 'archer-arcanique'],
    ['cavalier', 'Cavalier', 'Xanathar'],
    ['samurai', 'Samouraï', 'Xanathar'],
    ['psi-warrior', 'Guerrier psionique', 'Tasha', 'soldat-psi'],
    ['rune-knight', 'Chevalier des runes', 'Tasha'],
    ['echo-knight', "Chevalier de l'écho", 'Wildemount']
  ],
  monk: [
    ['shadow', "Voie de l'ombre", 'Manuel des joueurs', 'credo-de-l-ombre'],
    ['four-elements', 'Voie des quatre éléments', 'Manuel des joueurs', 'credo-des-elements'],
    ['drunken-master', 'Voie du maître ivre', 'Xanathar'],
    ['kensei', 'Voie du kensei', 'Xanathar'],
    ['sun-soul', "Voie de l'âme solaire", 'Xanathar'],
    ['mercy', 'Voie de la miséricorde', 'Tasha', 'credo-de-la-misericorde'],
    ['astral-self', 'Voie du moi astral', 'Tasha']
  ],
  paladin: [
    ['ancients', 'Serment des anciens', 'Manuel des joueurs', 'serment-des-anciens'],
    ['vengeance', 'Serment de vengeance', 'Manuel des joueurs', 'serment-de-vengeance'],
    ['oathbreaker', 'Parjure', 'Guide du maître'],
    ['conquest', 'Serment de conquête', 'Xanathar'],
    ['redemption', 'Serment de rédemption', 'Xanathar'],
    ['glory', 'Serment de gloire', 'Tasha', 'serment-de-gloire'],
    ['watchers', 'Serment des veilleurs', 'Tasha']
  ],
  ranger: [
    ['beast-master', 'Maître des bêtes', 'Manuel des joueurs', 'belluaire'],
    ['gloom-stalker', 'Traqueur des ténèbres', 'Xanathar', 'traqueur-des-tenebres'],
    ['horizon-walker', "Arpenteur d'horizon", 'Xanathar'],
    ['monster-slayer', 'Tueur de monstres', 'Xanathar'],
    ['fey-wanderer', 'Vagabond féerique', 'Tasha', 'vagabond-feerique'],
    ['swarmkeeper', "Gardien de l'essaim", 'Tasha'],
    ['drakewarden', 'Gardien draconique', 'Fizban']
  ],
  rogue: [
    ['assassin', 'Assassin', 'Manuel des joueurs', 'assassin'],
    ['arcane-trickster', 'Escroc arcanique', 'Manuel des joueurs', 'arnaqueur-arcanique'],
    ['inquisitive', 'Inquisiteur', 'Xanathar'],
    ['mastermind', 'Cerveau', 'Xanathar'],
    ['scout', 'Éclaireur', 'Xanathar'],
    ['swashbuckler', 'Bretteur', 'Xanathar'],
    ['phantom', 'Fantôme', 'Tasha'],
    ['soulknife', "Lame d'âme", 'Tasha', 'ame-aceree']
  ],
  sorcerer: [
    ['wild-magic', 'Magie sauvage', 'Manuel des joueurs', 'sorcellerie-sauvage'],
    ['divine-soul', 'Âme divine', 'Xanathar'],
    ['shadow-magic', "Magie de l'ombre", 'Xanathar'],
    ['storm-sorcery', 'Sorcellerie des tempêtes', 'Xanathar'],
    ['aberrant-mind', 'Esprit aberrant', 'Tasha', 'sorcellerie-aberrante'],
    ['clockwork-soul', 'Âme mécanique', 'Tasha', 'sorcellerie-mecanique']
  ],
  warlock: [
    ['archfey', "L'Archifée", 'Manuel des joueurs', 'protecteur-archifee'],
    ['great-old-one', 'Le Grand Ancien', 'Manuel des joueurs', 'protecteur-grand-ancien'],
    ['celestial', 'Le Céleste', 'Xanathar', 'protecteur-celeste'],
    ['hexblade', 'La Lame maudite', 'Xanathar'],
    ['fathomless', "L'Insondable", 'Tasha'],
    ['genie', 'Le Génie', 'Tasha']
  ],
  wizard: [
    ['abjuration', "École d'abjuration", 'Manuel des joueurs', 'abjurateur'],
    ['conjuration', "École d'invocation", 'Manuel des joueurs', 'invocateur'],
    ['divination', 'École de divination', 'Manuel des joueurs', 'devin'],
    ['enchantment', "École d'enchantement", 'Manuel des joueurs', 'enchanteur'],
    ['illusion', "École d'illusion", 'Manuel des joueurs', 'illusionniste'],
    ['necromancy', 'École de nécromancie', 'Manuel des joueurs', 'necromancien'],
    ['transmutation', 'École de transmutation', 'Manuel des joueurs', 'transmutateur'],
    ['war-magic', 'Magie de guerre', 'Xanathar'],
    ['bladesinging', 'Chanteur de lame', 'Tasha'],
    ['scribes', 'Ordre des scribes', 'Tasha']
  ]
};

// Ancres 5e-drs.fr des spés SRD déjà présentes dans data/classes.json
const SRD_SUBCLASS_ANCHORS = {
  barbarian: 'voie-du-berserker', bard: 'college-du-savoir', cleric: 'domaine-de-la-vie', druid: 'cercle-de-la-terre',
  fighter: 'champion', monk: 'credo-de-la-paume', paladin: 'serment-de-devotion', ranger: 'chasseur',
  rogue: 'voleur', sorcerer: 'sorcellerie-draconique', warlock: 'protecteur-fielon', wizard: 'evocateur'
};

function classRulesLink(classIndex) {
  return RULES_SITE + (CLASS_SLUGS[classIndex] || '') + '/';
}

// Liste complète des spés d'une classe (SRD d'abord, puis les autres)
function allSubclasses(classIndex) {
  const cls = getClass(classIndex);
  if (!cls) return [];
  const srd = cls.subclasses.map(s => ({ ...s, srd: true, source: 'SRD (texte complet)', link: classRulesLink(classIndex) + '#' + (SRD_SUBCLASS_ANCHORS[classIndex] || '') }));
  const extra = (EXTRA_SUBCLASSES[classIndex] || []).map(([index, name, source, anchor]) => ({
    index: 'x-' + index, name, source, srd: false, levels: [], desc: '',
    link: classRulesLink(classIndex) + (anchor ? '#' + anchor : '')
  }));
  return srd.concat(extra);
}

// Niveaux où la spé donne de nouvelles capacités (identiques pour toutes
// les spés d'une même classe en 2014 : on les lit sur la spé du SRD)
function subclassFeatureLevels(classIndex) {
  const cls = getClass(classIndex);
  if (!cls || !cls.subclasses.length) return [];
  return cls.subclasses[0].levels.map(l => l.level);
}

// Sorts connus (classes qui « connaissent » leurs sorts, règles 2014)
const SPELLS_KNOWN = {
  bard: [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22],
  sorcerer: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15],
  warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
  ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11]
};
// Classes qui préparent leurs sorts chaque jour (niveau + modificateur)
const PREPARED_CASTERS = { cleric: 1, druid: 1, paladin: 0.5, wizard: 1 };
