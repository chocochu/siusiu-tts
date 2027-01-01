#!/usr/bin/env python3
"""Single-source contract codegen & verifier for `yue-l1-1`.

Reads `contracts/yue_l1_1.json` and generates/checks:
  - `src/frontend/symbols_generated.blood`
  - `src/runtime/yue_contract_generated.blood`
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "contracts" / "yue_l1_1.json"

TARGETS = {
    "blood_frontend": ROOT / "src" / "frontend" / "symbols_generated.blood",
    "blood_runtime": ROOT / "src" / "runtime" / "yue_contract_generated.blood",
}

SEMANTIC_KEYS = (
    "schema_version",
    "layout",
    "devoice",
    "pitch_values",
    "reserved_unused_v1",
    "groups",
    "checked_finals",
    "not_phones",
    "edges",
    "default_closure_policy",
    "closure_policies",
)


def semantic_contract_sha256(data: dict) -> str:
    """Hash only semantically meaningful contract fields (cosmetic comments/formatting don't orphan checkpoints)."""
    payload = {key: data[key] for key in SEMANTIC_KEYS}
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def load_and_validate_manifest(path: Path = MANIFEST) -> tuple[dict, str, dict]:
    raw = path.read_text(encoding="utf-8")
    data = json.loads(raw)
    sha256 = semantic_contract_sha256(data)

    groups = data["groups"]
    specials = tuple(groups["specials"])
    punctuation = tuple(groups["punctuation"])
    yue_initials = tuple(groups["cantonese_initials"])
    yue_finals = tuple(groups["cantonese_finals"])
    closures = tuple(groups["checked_closures"])
    en_vowels = tuple(groups["english_vowels"])
    en_consonants = tuple(groups["english_consonants"])

    symbols = specials + punctuation + yue_initials + yue_finals + closures + en_vowels + en_consonants
    if len(symbols) != 136:
        raise ValueError(f"Expected 136 symbols, got {len(symbols)}")
    if len(set(symbols)) != len(symbols):
        raise ValueError("Duplicate symbol detected in yue_l1_1.json")

    checked_finals = tuple(data["checked_finals"])
    expected_checked = tuple(f for f in yue_finals if f.endswith(("p", "t", "k")))
    if set(checked_finals) != set(expected_checked) or len(checked_finals) != 21:
        raise ValueError(f"checked_finals mismatch: {checked_finals} vs {expected_checked}")

    not_phones = tuple(data["not_phones"])
    if set(not_phones) != (set(specials) - {"<unk>"}) | set(punctuation):
        raise ValueError("not_phones must equal specials \\ {<unk>} U punctuation")

    edges = tuple(data["edges"])
    if edges != ("<bos>", "<eos>"):
        raise ValueError(f"Unexpected edges: {edges}")

    # Derive vowel lists directly from manifest `closure_policies` flags and validate invariants.
    policies = data["closure_policies"]
    if tuple(policies.keys()) != ("split_closures", "atomic_unclamped"):
        raise ValueError(f"Unexpected closure_policies keys: {tuple(policies.keys())}")
    if data["default_closure_policy"] not in policies:
        raise ValueError("default_closure_policy not found in closure_policies")

    split_cfg = policies["split_closures"]
    atomic_cfg = policies["atomic_unclamped"]
    if split_cfg.get("emit_closures") is not True or split_cfg.get("exclude_checked_finals_from_vowels") is not False:
        raise ValueError(f"split_closures policy flags corrupted: {split_cfg}")
    if atomic_cfg.get("emit_closures") is not False or atomic_cfg.get("exclude_checked_finals_from_vowels") is not True:
        raise ValueError(f"atomic_unclamped policy flags corrupted: {atomic_cfg}")

    checked_set = set(checked_finals)

    def _vowels_for(p_cfg: dict) -> tuple[str, ...]:
        if p_cfg["exclude_checked_finals_from_vowels"]:
            return tuple(f for f in yue_finals if f not in checked_set) + en_vowels
        return yue_finals + en_vowels

    vowels_split = _vowels_for(split_cfg)
    vowels_atomic = _vowels_for(atomic_cfg)
    if len(vowels_split) != 77 or len(vowels_atomic) != 56:
        raise ValueError(f"Unexpected vowel counts: split={len(vowels_split)}, atomic={len(vowels_atomic)}")

    derived = {
        "specials": specials,
        "punctuation": punctuation,
        "yue_initials": yue_initials,
        "yue_finals": yue_finals,
        "checked_finals": checked_finals,
        "closures": closures,
        "en_vowels": en_vowels,
        "en_consonants": en_consonants,
        "symbols": symbols,
        "not_phones": not_phones,
        "edges": edges,
        "vowels_split": vowels_split,
        "vowels_atomic": vowels_atomic,
        "policy_names": tuple(policies.keys()),
        "reserved_unused_v1": tuple(data["reserved_unused_v1"]),
    }
    return data, sha256, derived


def _blood_str(s: str) -> str:
    # Escape '$' as '$$' for Blood string interpolation safety.
    escaped = json.dumps(s, ensure_ascii=False)
    return escaped.replace("$", "$$")


def _blood_array(name: str, items: tuple[str, ...]) -> str:
    body = ", ".join(_blood_str(x) for x in items)
    return f"pub const {name}: [str; {len(items)}] = [{body}]"


def render_blood(data: dict, sha256: str, d: dict, *, namespace: str = "yue_frontend", include_ranges: bool = True) -> str:
    sym = d["symbols"]
    p_split, p_atomic = d["policy_names"]
    lines = [
        "// AUTO-GENERATED from contracts/yue_l1_1.json. Do not edit by hand.",
        f"namespace {namespace}",
        "",
        f"pub const CONTRACT_SHA256: str = {_blood_str(sha256)}",
        f"pub const LAYOUT_YUE_L1_1: str = {_blood_str(data['layout'])}",
        f"pub const DEVOICE_YUE: str = {_blood_str(data['devoice'])}",
        f"pub const PITCH_VALUES: u8 = {int(data['pitch_values'])}",
        f"pub const SYMBOL_COUNT: u64 = {len(sym)}",
        f"pub const POLICY_SPLIT_CLOSURES: str = {_blood_str(p_split)}",
        f"pub const POLICY_ATOMIC_UNCLAMPED: str = {_blood_str(p_atomic)}",
        "",
    ]
    if include_ranges:
        lines.extend(
            [
                f"pub const SYM_PAD: u8 = {sym.index('<pad>')}",
                f"pub const SYM_BOS: u8 = {sym.index('<bos>')}",
                f"pub const SYM_EOS: u8 = {sym.index('<eos>')}",
                f"pub const SYM_SP: u8 = {sym.index('<sp>')}",
                f"pub const SYM_UNK: u8 = {sym.index('<unk>')}",
                f"pub const SYM_BREAK_1: u8 = {sym.index('#1')}",
                f"pub const SYM_BREAK_2: u8 = {sym.index('#2')}",
                f"pub const SYM_COMMA: u8 = {sym.index(',')}",
                f"pub const SYM_PERIOD: u8 = {sym.index('.')}",
                f"pub const SYM_QUESTION: u8 = {sym.index('?')}",
                f"pub const SYM_EXCLAM: u8 = {sym.index('!')}",
                f"pub const SYM_DASH: u8 = {sym.index('—')}",
                f"pub const SYM_ELLIPSIS: u8 = {sym.index('…')}",
                f"pub const YUE_INITIAL_START: u8 = {sym.index(d['yue_initials'][0])}",
                f"pub const YUE_INITIAL_END: u8 = {sym.index(d['yue_initials'][-1])}",
                f"pub const YUE_FINAL_START: u8 = {sym.index(d['yue_finals'][0])}",
                f"pub const YUE_FINAL_END: u8 = {sym.index(d['yue_finals'][-1])}",
                f"pub const CLOSURE_START: u8 = {sym.index(d['closures'][0])}",
                f"pub const CLOSURE_END: u8 = {sym.index(d['closures'][-1])}",
                f"pub const SYM_P_CL: u8 = {sym.index('p_cl')}",
                f"pub const SYM_T_CL: u8 = {sym.index('t_cl')}",
                f"pub const SYM_K_CL: u8 = {sym.index('k_cl')}",
                f"pub const EN_VOWEL_START: u8 = {sym.index(d['en_vowels'][0])}",
                f"pub const EN_VOWEL_END: u8 = {sym.index(d['en_vowels'][-1])}",
                f"pub const EN_CONSONANT_START: u8 = {sym.index(d['en_consonants'][0])}",
                f"pub const EN_CONSONANT_END: u8 = {sym.index(d['en_consonants'][-1])}",
                "",
            ]
        )
    lines.extend(
        [
            _blood_array("SYMBOLS", d["symbols"]),
            _blood_array("YUE_NOT_PHONES", d["not_phones"]),
            _blood_array("YUE_CHECKED_FINALS", d["checked_finals"]),
            _blood_array("YUE_CHECKED_CLOSURES", d["closures"]),
            _blood_array("YUE_VOWELS_SPLIT_CLOSURES", d["vowels_split"]),
            _blood_array("YUE_VOWELS_ATOMIC_UNCLAMPED", d["vowels_atomic"]),
            "",
        ]
    )
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Exit non-zero if generated files are out of date")
    args = parser.parse_args(argv)

    data, sha256, derived = load_and_validate_manifest()
    rendered = {
        TARGETS["blood_frontend"]: render_blood(data, sha256, derived, namespace="yue_frontend", include_ranges=True),
        TARGETS["blood_runtime"]: render_blood(data, sha256, derived, namespace="chibi_tts", include_ranges=False),
    }

    stale = []
    for path, content in rendered.items():
        if args.check:
            if not path.is_file() or path.read_text(encoding="utf-8") != content:
                stale.append(path)
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(content, encoding="utf-8")
            print(f"wrote {path.relative_to(ROOT)}")

    if args.check and stale:
        for p in stale:
            print(f"OUT OF DATE: {p.relative_to(ROOT)}", file=sys.stderr)
        return 1
    if args.check:
        print(f"OK: all {len(rendered)} contract targets match contracts/yue_l1_1.json ({sha256[:12]})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
