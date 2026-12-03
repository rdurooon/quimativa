import { chamar } from "./bridge";

export const iniciarPartida = (dados) => chamar("partidas_iniciar", dados);
export const finalizarPartida = (id, resumo) =>
  chamar("partidas_finalizar", id, resumo);
export const abandonarPartida = (id, resumo) =>
  chamar("partidas_abandonar", id, resumo);
export const listarPartidas = (filtros) => chamar("partidas_listar", filtros);
export const obterPartida = (id) => chamar("partidas_obter", id);
export const removerPartida = (id) => chamar("partidas_remover", id);
