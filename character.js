// Modèle de personnage : création, calculs dérivés, montée de niveau.

// Phrase française complète pour chaque type de dégâts (pour les débutants :
// on affiche toujours "1d8 dégâts tranchants", jamais juste "1d8 Tranchant").
const DAMAGE_PHRASE = {
  slashing: 'dégâts tranchants', bludgeoning: 'dégâts contondants', piercing: 'dégâts perforants',
  fire: 'dégâts de feu', cold: 'dégâts de froid', lightning: 'dégâts de foudre', thunder: 'dégâts de tonnerre',
  acid: "dégâts d'acide", poison: 'dégâts de poison', force: 'dégâts de force',
  necrotic: 'dégâts nécrotiques', psychic: 'dégâts psychiques', radiant: 'dégâts radiants'
};

function damagePhrase(typeIndex) { return DAMAGE_PHRASE[typeIndex] || 'dégâts'; }

// Construit "1d8 dégâts tranchants" ou, avec un dégât secondaire (arme
// magique, sort élémentaire...), "1d8 dégâts tranchants + 1d6 dégâts de froid".
function formatWeaponDamage(w) {
  if (!w) return '';
  if (!w.damageDice) return w.damage || '';
  let out = `${w.damageDice} ${damagePhrase(w.damageType)}`;
  if (w.bonusDice) out += ` + ${w.bonusDice} ${damagePhrase(w.bonusType)}`;
  return out;
}

function blankAbilities() { return { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 }; }

const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
const POINT_BUY_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };

function newCharacterDraft(codes, owner) {
  return {
    id: uid(),
    codes: codes || [], owner,
    name: '',
    raceIndex: null, subraceIndex: null,
    classIndex: null, subclassIndex: null,
    backgroundIndex: null, backgroundCustom: null,
    alignment: '',
    level: 1, xp: 0,
    abilityMethod: 'standard',
    baseAbilities: blankAbilities(),
    skillProficiencies: [],
    languagesExtra: [],
    equipmentChoices: [],
    personality: '', ideal: '', bond: '', flaw: '', backstory: ''
  };
}

function raceAbilityBonuses(raceIndex, subraceIndex) {
  const combo = raceTraitsCombined(raceIndex, subraceIndex);
  const bonuses = { str: 0, dex: 0, con: 0, int: 0, wis: 0, cha: 0 };
  for (const b of combo.abilityBonuses) bonuses[b.ability] += b.bonus;
  return bonuses;
}

function finalAbilityScores(draft) {
  const bonuses = raceAbilityBonuses(draft.raceIndex, draft.subraceIndex);
  const out = {};
  for (const a of ABILITY_ORDER) out[a] = (draft.baseAbilities[a] || 8) + (bonuses[a] || 0);
  return out;
}

function buildCharacterFromDraft(draft) {
  const cls = getClass(draft.classIndex);
  const abilities = finalAbilityScores(draft);
  const conMod = abilityMod(abilities.con);
  const hpMax = cls.hit_die + conMod;
  const race = getRace(draft.raceIndex);
  const combo = raceTraitsCombined(draft.raceIndex, draft.subraceIndex);
  const bg = draft.backgroundIndex ? getBackground(draft.backgroundIndex) : null;

  const char = {
    id: draft.id, codes: draft.codes || [], owner: draft.owner,
    createdAt: Date.now(), updatedAt: Date.now(),
    name: draft.name || 'Aventurier sans nom',
    raceIndex: draft.raceIndex, subraceIndex: draft.subraceIndex,
    classIndex: draft.classIndex, subclassIndex: draft.subclassIndex || null,
    backgroundIndex: draft.backgroundIndex, backgroundCustom: draft.backgroundCustom || null,
    alignment: draft.alignment || '',
    level: 1, xp: 0,
    abilities,
    hp: { max: hpMax, current: hpMax, temp: 0 },
    hitDiceTotal: 1, hitDiceUsed: 0,
    speed: speedInMeters(combo.speed),
    inspiration: false,
    manualAC: null,
    equippedArmorIndex: null, equippedShieldEquipped: false,
    skillProficiencies: draft.skillProficiencies.slice(),
    skillExpertise: [],
    saveProficiencies: cls.saving_throws.slice(),
    languages: combo.languages.concat(draft.languagesExtra || [], bg ? [] : []),
    inventoryNotes: (draft.equipmentChoices || []).join('\n'),
    weapons: [],
    spellsKnown: [], spellsPrepared: [],
    spellSlotsUsed: {},
    currency: { gold: 0, silver: 0, copper: 0 },
    personality: draft.personality || '', ideal: draft.ideal || '', bond: draft.bond || '', flaw: draft.flaw || '',
    backstory: draft.backstory || '',
    deathSaves: { success: 0, fail: 0 },
    conditions: [],
    notes: '',
    asiLevelsApplied: []
  };
  return char;
}

function blankCharacter(codes, owner) {
  return {
    id: uid(), codes: codes || [], owner,
    createdAt: Date.now(), updatedAt: Date.now(),
    name: 'Nouveau personnage',
    raceIndex: 'human', subraceIndex: null,
    classIndex: 'fighter', subclassIndex: null,
    backgroundIndex: null, backgroundCustom: 'Personnalisé',
    alignment: '',
    level: 1, xp: 0,
    abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    hp: { max: 10, current: 10, temp: 0 },
    hitDiceTotal: 1, hitDiceUsed: 0,
    speed: 9,
    inspiration: false,
    manualAC: 10,
    equippedArmorIndex: null, equippedShieldEquipped: false,
    skillProficiencies: [], skillExpertise: [],
    saveProficiencies: [],
    languages: ['Commun'],
    inventoryNotes: '',
    weapons: [],
    spellsKnown: [], spellsPrepared: [],
    spellSlotsUsed: {},
    currency: { gold: 0, silver: 0, copper: 0 },
    personality: '', ideal: '', bond: '', flaw: '',
    backstory: '',
    deathSaves: { success: 0, fail: 0 },
    conditions: [],
    notes: '',
    asiLevelsApplied: []
  };
}

// Comble les champs manquants sur une fiche sauvegardée avant une mise à
// jour du site (nouvelle monnaie, inventaire libre, sauvegardes éditables...).
function normalizeCharacter(charIn) {
  if (!charIn) return charIn;
  // Les snapshots db sont gelés : on clone avant de compléter les champs manquants.
  const char = { ...charIn };
  if (!char.currency) {
    char.currency = { gold: char.gold || 0, silver: 0, copper: 0 };
  }
  if (char.inventoryNotes === undefined) {
    char.inventoryNotes = Array.isArray(char.inventory) ? char.inventory.map(i => `${i.qty}x ${i.name}`).join('\n') : '';
  }
  if (!char.saveProficiencies) {
    const cls = getClass(char.classIndex);
    char.saveProficiencies = cls ? cls.saving_throws.slice() : [];
  }
  if (!char.weapons) char.weapons = [];
  char.weapons = char.weapons.map(migrateWeaponShape);
  if (!char.skillExpertise) char.skillExpertise = [];
  if (!char.conditions) char.conditions = [];
  if (!char.asiLevelsApplied) char.asiLevelsApplied = [];
  if (!char.spellSlotsUsed) char.spellSlotsUsed = {};
  if (!char.spellsKnown) char.spellsKnown = [];
  if (!char.customFeatures) char.customFeatures = [];
  if (!char.soul) char.soul = { name: '', desc: '' };
  if (!char.buffs) char.buffs = [];
  if (!char.items) char.items = [];
  if (!char.spellsPrepared) char.spellsPrepared = [];
  if (!char.gear) char.gear = gearFromNotes(char);
  if (!char.codes) char.codes = char.code ? [char.code] : [];
  char.speed = speedInMeters(char.speed);
  return char;
}

// Convertit une ancienne arme (simple chaîne "1d8 Tranchant") vers le format
// structuré (dé + type séparés) utilisé pour l'affichage et le jet combiné.
function migrateWeaponShape(w) {
  if (w.damageDice !== undefined) return w;
  const out = { ...w };
  const m = /^(\d+d\d+)\s+(.+)$/i.exec(w.damage || '');
  if (m) {
    const typeName = m[2].trim().toLowerCase();
    const type = DATA.damageTypes.find(d => d.name.toLowerCase() === typeName);
    out.damageDice = m[1];
    out.damageType = type ? type.index : null;
  } else {
    out.damageDice = null;
    out.damageType = null;
  }
  out.bonusDice = out.bonusDice || null;
  out.bonusType = out.bonusType || null;
  out.range = out.range || 'melee';
  return out;
}

function computeAC(char) {
  if (char.manualAC !== null && char.manualAC !== undefined) return char.manualAC;
  const dexMod = abilityMod(char.abilities.dex);
  let base = 10 + dexMod;
  if (char.equippedArmorIndex) {
    const armor = getEquipment(char.equippedArmorIndex);
    if (armor && armor.armor_class) {
      base = armor.armor_class.base;
      if (armor.armor_class.dex_bonus) {
        const max = armor.armor_class.max_bonus;
        base += (max !== null && max !== undefined) ? Math.min(dexMod, max) : dexMod;
      }
    }
  }
  if (char.equippedShieldEquipped) base += 2;
  return base;
}

function computeSkills(char) {
  const profBonus = proficiencyBonus(char.level);
  return DATA.skills.map(s => {
    const mod = abilityMod(char.abilities[s.ability]);
    const proficient = char.skillProficiencies.includes(s.index);
    const expertise = char.skillExpertise.includes(s.index);
    const total = mod + (proficient ? profBonus : 0) + (expertise ? profBonus : 0);
    return { index: s.index, name: s.name, ability: s.ability, mod: total, proficient, expertise };
  });
}

function computeSaves(char) {
  const profBonus = proficiencyBonus(char.level);
  const profs = char.saveProficiencies || [];
  return ABILITY_ORDER.map(a => {
    const mod = abilityMod(char.abilities[a]);
    const proficient = profs.includes(a);
    return { ability: a, mod: mod + (proficient ? profBonus : 0), proficient };
  });
}

function computeSpellcasting(char) {
  const cls = getClass(char.classIndex);
  if (!cls || !cls.spellcasting_ability) return null;
  const lvData = classLevelData(char.classIndex, char.level);
  if (!lvData || !lvData.spellcasting) return null;
  const profBonus = proficiencyBonus(char.level);
  const mod = abilityMod(char.abilities[cls.spellcasting_ability]);
  return {
    ability: cls.spellcasting_ability,
    abilityName: ABILITY_NAMES[cls.spellcasting_ability],
    saveDC: 8 + profBonus + mod,
    attackBonus: profBonus + mod,
    cantripsKnown: lvData.spellcasting.cantrips_known,
    slots: lvData.spellcasting.slots
  };
}

function passivePerception(char) {
  const skills = computeSkills(char);
  const perc = skills.find(s => s.index === 'perception');
  return 10 + (perc ? perc.mod : 0);
}

function derivedStats(char) {
  return {
    profBonus: proficiencyBonus(char.level),
    ac: computeAC(char),
    initiative: abilityMod(char.abilities.dex),
    passivePerception: passivePerception(char),
    skills: computeSkills(char),
    saves: computeSaves(char),
    spellcasting: computeSpellcasting(char),
    features: classFeaturesUpTo(char.classIndex, char.subclassIndex, char.level).concat(
      (char.customFeatures || []).filter(f => f.level <= char.level)
        .map(f => ({ name: f.name, desc: f.desc, source: f.source, level: f.level, customId: f.id }))
    )
  };
}

function nextSubclassChoiceLevel(char) {
  return subclassChoiceLevel(char.classIndex);
}

function levelUp(char, hpGain) {
  char.level += 1;
  char.hitDiceTotal = char.level;
  char.hp.max += hpGain;
  char.hp.current += hpGain;
  const lvData = classLevelData(char.classIndex, char.level);
  const asiAvailable = lvData && lvData.ability_score_bonuses > 0 && !char.asiLevelsApplied.includes(char.level);
  const subclassLevel = nextSubclassChoiceLevel(char);
  const subclassChoiceAvailable = subclassLevel === char.level && !char.subclassIndex;
  return { asiAvailable, subclassChoiceAvailable, newFeatures: lvData ? lvData.features : [] };
}

function applyASI(char, increases) {
  for (const [ability, amount] of Object.entries(increases)) {
    char.abilities[ability] = Math.min(20, char.abilities[ability] + amount);
  }
  char.asiLevelsApplied.push(char.level);
}

function avgHitDie(hitDie) { return Math.floor(hitDie / 2) + 1; }
