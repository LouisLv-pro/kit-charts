#!/usr/bin/env python3
"""Agrège les résultats de `claude plugin eval` (un JSON par modèle) en tableaux de KPI.

Pour chaque modèle et chaque bras (avec ou sans le skill) : score des correcteurs, taux de
réussite, coût, durée, tours, tokens produits (lus dans la trace), erreurs d'outil.
Usage : python3 -I agreger.py resultats/haiku.json resultats/sonnet.json resultats/opus.json
"""
import json
import os
import sys


def trace_stats(path):
    """Tokens produits, appels d'outil et erreurs d'outil, lus dans la trace d'un run."""
    out = {"output_tokens": 0, "tool_calls": 0, "tool_errors": 0, "deck_calls": 0, "deck_exit0": 0}
    if not path or not os.path.exists(path):
        return out
    pending = {}
    for line in open(path, encoding="utf-8"):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        if d.get("type") == "result":
            out["output_tokens"] = (d.get("usage") or {}).get("output_tokens", 0)
        msg = d.get("message") or {}
        content = msg.get("content") if isinstance(msg.get("content"), list) else []
        for c in content:
            if c.get("type") == "tool_use":
                out["tool_calls"] += 1
                cmd = json.dumps(c.get("input", {}), ensure_ascii=False)
                if "kit-charts" in cmd and " deck " in cmd.replace('"', " "):
                    out["deck_calls"] += 1
                    pending[c.get("id")] = True
            elif c.get("type") == "tool_result":
                if c.get("is_error"):
                    out["tool_errors"] += 1
                elif pending.pop(c.get("tool_use_id"), False):
                    out["deck_exit0"] += 1
    return out


def main(files):
    rows = []
    for f in files:
        data = json.load(open(f, encoding="utf-8"))
        model = data.get("suite", {}).get("modelOverride") or os.path.basename(f)
        for case in data.get("cases", []):
            for arm, runs in (case.get("arms") or {}).items():
                for r in runs:
                    t = trace_stats(r.get("tracePath"))
                    rows.append({
                        "model": model, "case": case["name"], "arm": arm,
                        "score": r.get("score", 0), "passed": bool(r.get("passed")),
                        "cost": r.get("costUsd") or 0, "judge": r.get("judgeCostUsd") or 0,
                        "duration": r.get("durationSeconds") or 0, "turns": r.get("turns") or 0,
                        "error": r.get("error"), **t,
                    })
    json.dump(rows, open(os.path.join(os.path.dirname(files[0]), "runs.json"), "w"), ensure_ascii=False, indent=1)

    def agg(sel):
        n = len(sel) or 1
        return {
            "runs": len(sel),
            "score": sum(r["score"] for r in sel) / n,
            "reussite": sum(r["passed"] for r in sel) / n,
            "cout": sum(r["cost"] for r in sel) / n,
            "duree": sum(r["duration"] for r in sel) / n,
            "tours": sum(r["turns"] for r in sel) / n,
            "tokens": sum(r["output_tokens"] for r in sel) / n,
            "erreurs_outil": sum(r["tool_errors"] for r in sel) / n,
            "runs_en_erreur": sum(1 for r in sel if r["error"]),
        }

    print("| Modèle | Bras | Runs | Score | Réussite | Coût moyen (USD) | Durée (s) | Tours | Tokens produits | Erreurs d'outil |")
    print("|---|---|---|---|---|---|---|---|---|---|")
    for model in sorted({r["model"] for r in rows}):
        for arm in ("without", "with"):
            sel = [r for r in rows if r["model"] == model and r["arm"] == arm]
            if not sel:
                continue
            a = agg(sel)
            label = "avec kit-charts" if arm == "with" else "sans kit-charts"
            print(f"| {model} | {label} | {a['runs']} | {a['score']:.2f} | {a['reussite']:.0%} | {a['cout']:.3f} | {a['duree']:.0f} | {a['tours']:.1f} | {a['tokens']:.0f} | {a['erreurs_outil']:.1f} |")
    total = sum(r["cost"] + r["judge"] for r in rows)
    print(f"\nCoût total facturé (agents et correcteurs) : {total:.2f} USD sur {len(rows)} runs.")


if __name__ == "__main__":
    main(sys.argv[1:])
