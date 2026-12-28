import { readdir, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const sourceDirectory = "Chem question bank for revision";
const sourcePath = join(root, sourceDirectory);
const entries = await readdir(sourcePath, { withFileTypes: true });
const files = entries
  .filter((entry) => entry.isFile() && entry.name.endsWith(".pdf"))
  .map((entry) => entry.name);
const typeLabels = {
  mcq: "Multiple choice",
  sq: "Structured questions",
  arq: "Assertion-reason questions",
};
const typeOrder = { mcq: 0, sq: 1, arq: 2 };
const chapterTitles = {
  1: "Introduction to Chemistry",
  2: "The atmosphere",
  3: "The ocean",
  4: "Rocks and minerals",
  5: "Atomic structure",
  6: "The Periodic Table",
  7: "Metallic bonding and ionic bonding",
  8: "Covalent bonding",
  9: "Structures and properties of substances",
  10: "Occurrence and extraction of metals",
  11: "Reactivity of metals",
  12: "Reacting masses",
  13: "Corrosion of metals and their protection",
  14: "Introduction to acids and alkalis",
  15: "Concentration of solutions",
  16: "Indicators and pH",
  17: "Strength of acids and alkalis",
  18: "Salts and neutralization",
  19: "Volumetric analysis involving acids and alkalis",
  20: "Hydrocarbons from fossil fuels",
  21: "Homologous series, structural formulae and naming of carbon compounds",
  22: "Chemical reactions of alkanes and alkenes",
  23: "Addition polymers",
  24: "Simple molecular substances with non-octet structures and shapes of simple molecules",
  25: "Polarity of bond and molecule",
  26: "Intermolecular forces",
  27: "Structure and properties of ice",
  28: "Chemical cells in daily life",
  29: "Simple chemical cells",
  30: "Redox reactions",
  31: "Redox reactions in chemical cells",
  32: "Electrolysis",
  33: "Enthalpy changes in chemical reactions",
  34: "Standard enthalpy changes of reactions",
  35: "Hess's Law",
  36: "Rate of chemical reaction",
  37: "Factors affecting rate of reaction",
  38: "Molar volume of gases at room temperature and pressure (r.t.p.)",
  39: "Dynamic equilibrium",
  40: "Equilibrium constant",
  41: "The effect of changes in concentration and temperature on chemical equilibria",
  42: "Introduction to selected homologous series",
  43: "Isomerism",
  44: "Typical reactions of various functional groups",
  45: "Inter-conversions of carbon compounds",
  46: "Important organic substances",
  47: "Periodic variation in physical properties of the elements from Li to Ar",
  48: "Bonding, behaviour in water and acid-base properties of the oxides of elements from Na to Cl",
  49: "General properties of transition metals",
  50: "Importance of industrial processes",
  51: "Rate equation",
  52: "Activation energy",
  53: "Catalysis and industrial processes",
  54: "Industrial processes",
  55: "Green chemistry for industrial processes",
  61: "Detecting the presence of chemical species in a substance",
  62: "Separation and purification methods",
  63: "Quantitative methods of analysis",
  64: "Instrumental analytical methods",
  65: "Contribution of analytical chemistry to our society",
};
const chapterParts = [
  { through: 4, title: "Part I · Planet Earth" },
  { through: 9, title: "Part II · Microscopic World I" },
  { through: 13, title: "Part III · Metals" },
  { through: 19, title: "Part IV · Acids and Bases" },
  { through: 23, title: "Part V · Fossil Fuels and Carbon Compounds" },
  { through: 27, title: "Part VI · Microscopic World II" },
  { through: 32, title: "Part VII · Redox Reactions, Chemical Cells and Electrolysis" },
  { through: 35, title: "Part VIII · Chemical Reactions and Energy" },
  { through: 38, title: "Part IX · Rate of Reaction" },
  { through: 41, title: "Part X · Chemical Equilibrium" },
  { through: 46, title: "Part XI · Chemistry of Carbon Compounds" },
  { through: 49, title: "Part XII · Patterns in the Chemical World" },
  { through: 55, title: "Part XIII · Industrial Chemistry" },
  { through: 65, title: "Part XV · Analytical Chemistry" },
];
const documents = [];

for (const name of files) {
  const chapterMatch = name.match(/^chemqb_ch(\d+)_(mcq|sq|arq)_e\.pdf$/);
  const sampleMatch = name.match(/^chemqb_sampt(\d+)_e\.pdf$/);
  const specialMatch = name.match(/^chemqb_(ctq|ecq)_e\.pdf$/);
  const size = (await stat(join(sourcePath, name))).size;
  const path = `${sourceDirectory}/${name}`;

  if (chapterMatch) {
    const chapter = Number(chapterMatch[1]);
    const type = chapterMatch[2];
    const part = chapterParts.find((entry) => chapter <= entry.through)?.title;
    documents.push({
      id: `ch${String(chapter).padStart(2, "0")}-${type}`,
      name,
      path,
      chapter,
      chapterTitle: chapterTitles[chapter] ?? `Chapter ${chapter}`,
      part,
      kind: "chapter",
      type,
      typeLabel: typeLabels[type],
      title: `Chapter ${chapter} · ${typeLabels[type]}`,
      subtitle: `${part} · Chapter ${chapter}`,
      order: chapter * 10 + typeOrder[type],
      size,
    });
    continue;
  }

  if (sampleMatch) {
    const sample = Number(sampleMatch[1]);
    documents.push({
      id: `sample-${String(sample).padStart(2, "0")}`,
      name,
      path,
      chapter: null,
      kind: "sample",
      type: "paper",
      typeLabel: "Sample paper",
      title: `Sample paper ${sample}`,
      subtitle: "Part I · Planet Earth · Samples of new questions",
      order: 10000 + sample,
      size,
    });
    continue;
  }

  if (specialMatch) {
    const code = specialMatch[1].toUpperCase();
    const title = code === "CTQ" ? "Cross-topic questions" : "Questions for effective communication";
    documents.push({
      id: code.toLowerCase(),
      name,
      path,
      chapter: null,
      kind: "extra",
      type: "extra",
      typeLabel: "Supplementary set",
      title,
      subtitle: "Samples of new questions",
      order: 11000 + (code === "CTQ" ? 0 : 1),
      size,
    });
  }
}

documents.sort((a, b) => a.order - b.order);
await writeFile(join(root, "question-bank.json"), `${JSON.stringify(documents, null, 2)}\n`);
console.log(`Indexed ${documents.length} PDF files across ${new Set(documents.filter((document) => document.chapter !== null).map((document) => document.chapter)).size} chapters.`);
