/** Opções exibidas ao jogador, seja qual for o minijogo. */
export function opcoesDaQuestao(payload, ordem) {
  const opcoes = payload.alternatives ?? payload.cards ?? payload.molecules ?? [];
  if (!ordem?.length) return opcoes;
  const porId = new Map(opcoes.map((opcao) => [opcao.id, opcao]));
  const ordenadas = ordem.map((id) => porId.get(id));
  return ordenadas.length === opcoes.length && new Set(ordem).size === opcoes.length && ordenadas.every(Boolean)
    ? ordenadas : opcoes;
}

/** IDs das opções corretas (na ordem certa quando o minijogo é de ordenação). */
export const gabaritoDaQuestao = (payload) =>
  payload.correct_pair ??
  payload.correct_order ?? [
    payload.correct_alternative_id ??
      payload.correct_card_id ??
      payload.correct_molecule_id,
  ];
