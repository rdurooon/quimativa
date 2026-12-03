/** Opções exibidas ao jogador, seja qual for o minijogo. */
export const opcoesDaQuestao = (payload) =>
  payload.alternatives ?? payload.cards ?? payload.molecules;

/** IDs das opções corretas (na ordem certa quando o minijogo é de ordenação). */
export const gabaritoDaQuestao = (payload) =>
  payload.correct_pair ??
  payload.correct_order ?? [
    payload.correct_alternative_id ??
      payload.correct_card_id ??
      payload.correct_molecule_id,
  ];
