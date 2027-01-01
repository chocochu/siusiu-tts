import contract from "./yue_l1_1.json" with { type: "json" };

// Model fingerprints depend on these fields, independent of object order and descriptive notes.
const fields = [
  "schema_version", "layout", "devoice", "pitch_values", "reserved_unused_v1", "groups",
  "checked_finals", "not_phones", "edges", "default_closure_policy", "closure_policies",
] as const;
const payload = Object.fromEntries(fields.map(key => [key, contract[key]]));
const canonical = JSON.stringify(payload, (_, value) => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
});
const hash = Bun.SHA256.hash(canonical, "hex");

const { groups, checked_finals: checked, not_phones: notPhones, closure_policies: policies } = contract;
const {
  specials, punctuation, cantonese_initials: initials, cantonese_finals: finals,
  checked_closures: closures, english_vowels: vowels, english_consonants: consonants,
} = groups;
const symbols = [...specials, ...punctuation, ...initials, ...finals, ...closures, ...vowels, ...consonants];
const split = [...finals, ...vowels];
const atomic = split.filter(s => !checked.includes(s));

function validate() {
  if (symbols.length !== 136 || new Set(symbols).size !== 136) throw new Error("Expected 136 unique symbols");
  const expected = finals.filter(s => /[ptk]$/.test(s));
  if (checked.length !== 21 || expected.length !== 21 || !expected.every(s => checked.includes(s))) {
    throw new Error("checked_finals must contain all 21 checked Cantonese finals");
  }
  const nonPhones = [...specials.filter(s => s !== "<unk>"), ...punctuation];
  if (nonPhones.length !== notPhones.length || !nonPhones.every(s => notPhones.includes(s))) {
    throw new Error("not_phones must contain punctuation and all special symbols except <unk>");
  }
  const [start, end] = contract.edges;
  if (contract.edges.length !== 2 || start !== "<bos>" || end !== "<eos>") {
    throw new Error("Expected <bos> and <eos> boundaries");
  }
  const names = Object.keys(policies);
  if (names.length !== 2 || names[0] !== "split_closures" || names[1] !== "atomic_unclamped" ||
      !names.includes(contract.default_closure_policy)) {
    throw new Error("Unexpected closure policies or default policy");
  }
  for (const [name, policy] of Object.entries(policies)) {
    const emit = name === "split_closures";
    if (policy.emit_closures !== emit || policy.exclude_checked_finals_from_vowels !== !emit) {
      throw new Error(`Unexpected closure flags for ${name}`);
    }
  }
  if (split.length !== 77 || atomic.length !== 56) throw new Error("Expected 77 split and 56 atomic vowels");
}

function quote(value: string) {
  // Blood uses $$ to escape literal dollar signs.
  return JSON.stringify(value).replaceAll("$", () => "$$");
}

function array(name: string, items: string[]) {
  return `pub const ${name}: [str; ${items.length}] = [${items.map(quote).join(", ")}]`;
}

function frontendRanges() {
  const lines: string[] = [];
  function id(name: string, symbol: string) {
    const index = symbols.indexOf(symbol);
    if (index < 0) throw new Error(`Missing symbol ${symbol}`);
    lines.push(`pub const ${name}: u8 = ${index}`);
  }
  function range(name: string, items: string[]) {
    id(name + "_START", items[0]);
    id(name + "_END", items[items.length - 1]);
  }
  const names = {
    PAD: "<pad>", BOS: "<bos>", EOS: "<eos>", SP: "<sp>", UNK: "<unk>", BREAK_1: "#1", BREAK_2: "#2",
    COMMA: ",", PERIOD: ".", QUESTION: "?", EXCLAM: "!", DASH: "—", ELLIPSIS: "…",
  };
  for (const [name, symbol] of Object.entries(names)) id("SYM_" + name, symbol);
  range("YUE_INITIAL", initials);
  range("YUE_FINAL", finals);
  range("CLOSURE", closures);
  for (const symbol of ["p_cl", "t_cl", "k_cl"]) id("SYM_" + symbol.toUpperCase(), symbol);
  range("EN_VOWEL", vowels);
  range("EN_CONSONANT", consonants);
  return [...lines, ""];
}

function render(namespace: string) {
  return [
    "// AUTO-GENERATED from contracts/yue_l1_1.json. Do not edit by hand.",
    `namespace ${namespace}`,
    "",
    `pub const CONTRACT_SHA256: str = ${quote(hash)}`,
    `pub const LAYOUT_YUE_L1_1: str = ${quote(contract.layout)}`,
    `pub const DEVOICE_YUE: str = ${quote(contract.devoice)}`,
    `pub const PITCH_VALUES: u8 = ${contract.pitch_values}`,
    `pub const SYMBOL_COUNT: u64 = ${symbols.length}`,
    'pub const POLICY_SPLIT_CLOSURES: str = "split_closures"',
    'pub const POLICY_ATOMIC_UNCLAMPED: str = "atomic_unclamped"',
    "",
    ...(namespace === "yue_frontend" ? frontendRanges() : []),
    array("SYMBOLS", symbols),
    array("YUE_NOT_PHONES", notPhones),
    array("YUE_CHECKED_FINALS", checked),
    array("YUE_CHECKED_CLOSURES", closures),
    array("YUE_VOWELS_SPLIT_CLOSURES", split),
    array("YUE_VOWELS_ATOMIC_UNCLAMPED", atomic),
    "",
  ].join("\n");
}

export async function generate(mode: "check" | "write") {
  validate();
  for (const [dir, namespace] of Object.entries({ frontend: "yue_frontend", runtime: "smolpica" })) {
    const path = `src/${dir}/contract_generated.blood`;
    const file = Bun.file(`${import.meta.dir}/../${path}`);
    const content = render(namespace);
    if (mode === "check") {
      if (!(await file.exists()) || await file.text() !== content) {
        throw new Error(`Stale ${path}. Run bun run codegen to regenerate both contracts.`);
      }
    } else {
      await Bun.write(file, content);
    }
  }
  console.log(`${mode === "check" ? "Checked" : "Generated"} both Blood contracts (${hash.slice(0, 12)})`);
}

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--check")) {
    throw new Error("Usage: bun run codegen [--check]");
  }
  await generate(args[0] === "--check" ? "check" : "write");
}
