// Chargement et mise en cache des données SRD 5e (français)
const DATA = {
  abilityScores: [], skills: [], languages: [], conditions: [],
  races: [], backgrounds: [], classes: [], equipment: [], spells: [], damageTypes: [],
  loaded: false
};

const ABILITY_NAMES = { str: 'Force', dex: 'Dextérité', con: 'Constitution', int: 'Intelligence', wis: 'Sagesse', cha: 'Charisme' };
const ABILITY_ABBR = { str: 'FOR', dex: 'DEX', con: 'CON', int: 'INT', wis: 'SAG', cha: 'CHA' };
const ABILITY_ORDER = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

async function loadData() {
  const files = ['ability-scores', 'skills', 'languages', 'conditions', 'races', 'backgrounds', 'classes', 'equipment', 'spells', 'damage-types'];
  const results = await Promise.all(files.map(f => fetch(`data/${f}.json`).then(r => r.json())));
  DATA.abilityScores = results[0];
  DATA.skills = results[1];
  DATA.languages = results[2];
  DATA.conditions = results[3];
  DATA.races = results[4];
  DATA.backgrounds = results[5];
  DATA.classes = results[6];
  DATA.equipment = results[7];
  DATA.spells = results[8];
  DATA.damageTypes = results[9];
  DATA.loaded = true;
}

function getRace(index) { return DATA.races.find(r => r.index === index); }
function getSubrace(raceIndex, subraceIndex) {
  const race = getRace(raceIndex);
  return race ? race.subraces.find(s => s.index === subraceIndex) : null;
}
function getClass(index) { return DATA.classes.find(c => c.index === index); }
function getSubclass(classIndex, subclassIndex) {
  const cls = getClass(classIndex);
  if (!cls) return null;
  return allSubclasses(classIndex).find(s => s.index === subclassIndex) || null;
}
function getBackground(index) { return DATA.backgrounds.find(b => b.index === index); }
function getSkill(index) { return DATA.skills.find(s => s.index === index); }
function getEquipment(index) { return DATA.equipment.find(e => e.index === index); }
function getSpell(index) { return DATA.spells.find(s => s.index === index); }
function damageTypeName(index) { const d = DATA.damageTypes.find(d => d.index === index); return d ? d.name : ''; }

function abilityMod(score) { return Math.floor((score - 10) / 2); }
function fmtMod(n) { return n >= 0 ? `+${n}` : `${n}`; }

function classLevelData(classIndex, level) {
  const cls = getClass(classIndex);
  if (!cls) return null;
  return cls.levels.find(l => l.level === level);
}

// Toutes les features de classe/sous-classe cumulées jusqu'au niveau donné
function classFeaturesUpTo(classIndex, subclassIndex, level) {
  const cls = getClass(classIndex);
  if (!cls) return [];
  let out = [];
  for (const lv of cls.levels) {
    if (lv.level > level) break;
    for (const f of lv.features) out.push({ ...f, level: lv.level, source: cls.name });
  }
  if (subclassIndex) {
    const sub = getSubclass(classIndex, subclassIndex);
    if (sub) {
      for (const lv of sub.levels) {
        if (lv.level > level) break;
        for (const f of lv.features) out.push({ ...f, level: lv.level, source: sub.name });
      }
    }
  }
  return out;
}

function raceTraitsCombined(raceIndex, subraceIndex) {
  const race = getRace(raceIndex);
  if (!race) return { traits: [], abilityBonuses: [], speed: 30, size: 'Moyenne', languages: [] };
  let traits = [...race.traits];
  let abilityBonuses = [...race.ability_bonuses];
  let languages = [...race.languages];
  if (subraceIndex) {
    const sub = getSubrace(raceIndex, subraceIndex);
    if (sub) {
      traits = traits.concat(sub.traits);
      abilityBonuses = abilityBonuses.concat(sub.ability_bonuses);
    }
  }
  return { traits, abilityBonuses, speed: race.speed, size: race.size, languages, sizeDesc: race.size_description };
}

function subclassChoiceLevel(classIndex) {
  const cls = getClass(classIndex);
  if (!cls || !cls.subclasses.length) return null;
  const sub = cls.subclasses[0];
  return sub.levels.length ? sub.levels[0].level : 1;
}

const PROFICIENCY_BY_LEVEL = [2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6];
function proficiencyBonus(level) { return PROFICIENCY_BY_LEVEL[Math.min(19, Math.max(0, level - 1))]; }
