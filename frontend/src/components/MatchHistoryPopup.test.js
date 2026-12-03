import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

vi.mock("../services/partidas", () => ({
  listarPartidas: vi.fn(),
  obterPartida: vi.fn(),
  removerPartida: vi.fn(),
}));
vi.mock("../services/questoes", () => ({
  listarAssets: vi.fn().mockResolvedValue([]),
  importarSvg: vi.fn(),
}));

import {
  listarPartidas,
  obterPartida,
  removerPartida,
} from "../services/partidas";
import MatchHistoryPopup from "./MatchHistoryPopup.vue";

const partida = {
  id: "p1",
  mode_name: "Partida rápida",
  status: "finished",
  status_name: "Finalizada",
  started_at: "2026-12-03T14:00:00.123456",
  duration_seconds: 125,
  winners: ["A"],
  teams: [
    { id: "a", name: "A", points: 100, lives: 2, best_streak: 1, placement: 1 },
    { id: "b", name: "B", points: 0, lives: 0, best_streak: 0, placement: 2, eliminated: true },
  ],
};
const turno = {
  turn_number: 1,
  round: 1,
  team: "B",
  minigame_name: "Identificação de função orgânica",
  result: "wrong",
  result_name: "Erro",
  points: 0,
  answer: ["B"],
  question: {
    statement: "Qual é a função?",
    difficulty: 1,
    payload: {
      alternatives: [{ id: "A", label: "Cetona" }, { id: "B", label: "Álcool" }],
      correct_alternative_id: "A",
    },
  },
};
const botao = (texto) =>
  [...document.querySelectorAll("button")].find((b) =>
    b.textContent.includes(texto),
  );

describe("MatchHistoryPopup", () => {
  let wrapper;
  beforeEach(() => {
    listarPartidas.mockReset().mockResolvedValue({ items: [partida], total: 1 });
    obterPartida.mockReset().mockResolvedValue({ ...partida, turns: [turno] });
    removerPartida.mockReset().mockResolvedValue({ id: "p1" });
  });
  afterEach(() => {
    wrapper.unmount();
    document.body.innerHTML = "";
  });

  it("lista as partidas e mostra a resposta da equipe na questão do turno", async () => {
    wrapper = mount(MatchHistoryPopup, { props: { open: true } });
    await flushPromises();
    expect(document.body.textContent).toContain("Equipe A venceu");
    expect(document.body.textContent).toContain("2 min 5 s");

    botao("Ver detalhes").click();
    await flushPromises();
    expect(document.body.textContent).toContain("Eliminada");

    document.querySelector(".historico-questao").click();
    await flushPromises();
    expect(document.querySelector(".previa-opcao-correta").textContent).toContain("Cetona");
    const errada = document.querySelector(".previa-opcao-errada").textContent;
    expect(errada).toContain("Álcool");
    expect(errada).toContain("Resposta da equipe");
  });

  it("só remove depois da confirmação", async () => {
    wrapper = mount(MatchHistoryPopup, { props: { open: true } });
    await flushPromises();
    document.querySelector(".historico-remover").click();
    await flushPromises();
    expect(removerPartida).not.toHaveBeenCalled();

    listarPartidas.mockResolvedValue({ items: [], total: 0 });
    document.querySelector(".historico-confirmar").click();
    await flushPromises();
    expect(removerPartida).toHaveBeenCalledWith("p1");
    expect(document.body.textContent).toContain("Nenhuma partida registrada ainda.");
  });
});
