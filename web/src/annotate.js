import ToJyutping from "to-jyutping";

const HAN = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{3134f}\u3007]/u;

/**
 * Annote un texte. Retourne un tableau de lignes ; chaque ligne est un tableau
 * de jetons { ch, candidates: string[], reading: string|null, han: boolean }.
 * L'analyse se fait ligne par ligne (le contexte de la ligne sert à choisir
 * la lecture des polyphones, grâce à la segmentation de to-jyutping).
 */
export function annotate(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return lines.map((line) => {
    if (!line) return [];
    return ToJyutping.getJyutpingCandidates(line).map(([ch, cands]) => ({
      ch,
      candidates: cands || [],
      reading: cands && cands.length ? cands[0] : null,
      han: HAN.test(ch),
    }));
  });
}

/** Applique les choix manuels { "ligne:index": lecture }. */
export function applyOverrides(lines, overrides) {
  return lines.map((tokens, li) =>
    tokens.map((t, ti) => {
      const o = overrides[`${li}:${ti}`];
      return o ? { ...t, reading: o, overridden: true } : t;
    })
  );
}
