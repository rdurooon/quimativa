import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { createRouter, createMemoryHistory, RouterView } from "vue-router";
import GameView from "./GameView.vue";
import IntroView from "./IntroView.vue";
import MenuView from "./MenuView.vue";
import FirstTeamDraw from "../components/FirstTeamDraw.vue";
import MinigameDraw from "../components/MinigameDraw.vue";
import MatchQuestion from "../components/MatchQuestion.vue";
import MatchResults from "../components/MatchResults.vue";
import QuickGameView from "./QuickGameView.vue";
import PopupTemplate from "../components/PopupTemplate.vue";
import { tocar, tocarAbertura, tocarClique } from "../services/audio";
import { atualizarPreferencia, restaurarPreferencias } from "../services/preferencias";
import { listarQuestoes, obterQuestao } from "../services/questoes";
import { abandonarPartida, finalizarPartida, iniciarPartida, registrarTurno } from "../services/partidas";
import { aplicarResultado, minigameDoTurno, prepararCiclo } from "../services/partidaRapida";
import { PADRAO } from "../services/configuracaoPartida";
vi.mock("../services/audio", () => ({ tocarAbertura: vi.fn(), tocarClique: vi.fn(), tocar: vi.fn() }));

vi.mock("../services/partidas", () => ({
  iniciarPartida: vi.fn(async ({ id }) => ({ id })),
  registrarTurno: vi.fn(async (_id, turno) => ({ turn_number: turno.turn_number })),
  finalizarPartida: vi.fn().mockResolvedValue({ status: "finished" }),
  abandonarPartida: vi.fn().mockResolvedValue({ status: "abandoned" }),
  listarPartidas: vi.fn().mockResolvedValue({ items: [], total: 0 }),
}));

vi.mock("../services/questoes", () => ({
  obterMetadados: vi
    .fn()
    .mockResolvedValue({ minigames: [], difficulties: [] }),
  listarPacotes: vi.fn().mockResolvedValue([]),
  removerPacote: vi.fn(),
  listarQuestoes: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  removerQuestao: vi.fn(),
  obterQuestao: vi.fn(),
  atualizarQuestao: vi.fn(),
  listarAssets: vi.fn().mockResolvedValue([]),
  importarSvg: vi.fn(),
}));

function createTestRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: IntroView },
      { path: "/menu", component: MenuView },
      { path: "/game", component: GameView },
      { path: "/game/quick", component: QuickGameView },
      { path: "/game/teams", component: QuickGameView, props: { configurada: true } },
    ],
  });
}

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

describe("initial views", () => {
  it("shows successive highlights before revealing each draw with reduced motion", async () => {
    vi.useFakeTimers();
    atualizarPreferencia("movimento", "reduzido");
    const equipes = ["A", "B"].map((letra) => ({ letra, vidas: 3, alunos: [], pontos: 0, sequencia: 0 }));
    const equipe = mount(FirstTeamDraw, { props: { equipes, primeiraEquipe: "B", ativo: true } });
    const minigame = mount(MinigameDraw, {
      props: { equipes, equipeAtiva: "B", equipeAnterior: "A", ordemAleatoria: true, ativo: true },
    });
    try {
      await equipe.vm.$nextTick();
      const setor = equipe.get(".roleta-rotulo-ativo").text();
      const item = minigame.get(".minigame-sorteado").text();
      expect(equipe.find(".roleta-girando").exists()).toBe(false);
      expect(minigame.find(".minigame-faixa-girando").exists()).toBe(false);
      expect(minigame.find(".minigame-equipe-apontada").exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(350);
      expect(equipe.get(".roleta-rotulo-ativo").text()).not.toBe(setor);
      expect(minigame.get(".minigame-sorteado").text()).not.toBe(item);
      expect(equipe.emitted("concluido")).toBeUndefined();
      expect(minigame.emitted("selecionado")).toBeUndefined();
      await vi.advanceTimersByTimeAsync(3300);
      expect(equipe.get(".sorteio-vencedora h2").text()).toBe("Equipe B");
      expect(minigame.emitted("selecionado")).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1000);
      expect(equipe.emitted("concluido")).toHaveLength(1);
    } finally {
      equipe.unmount();
      minigame.unmount();
      restaurarPreferencias();
    }
  });

  it("does not close a modal that is not open when Escape is pressed", async () => {
    const wrapper = mount(PopupTemplate);

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await flushPromises();

    expect(wrapper.emitted("close")).toBeUndefined();
    wrapper.unmount();
  });

  it("traps Tab focus inside an open modal and closes with Escape", async () => {
    vi.useFakeTimers();
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const wrapper = mount(PopupTemplate, {
      props: { open: true, showClose: false },
      slots: {
        default:
          "<button data-first>Primeiro</button><button data-last>Ultimo</button>",
      },
    });
    await flushPromises();

    expect(document.activeElement?.closest('[role="dialog"]')).not.toBeNull();
    document.querySelector("[data-last]").focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab" }));
    expect(document.activeElement?.getAttribute("data-first")).toBe("");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.advanceTimersByTimeAsync(220);
    expect(wrapper.emitted("close")).toHaveLength(1);

    await wrapper.setProps({ open: false });
    expect(document.activeElement).toBe(opener);
    wrapper.unmount();
  });

  it("keeps the underlying modal open and focused when the top modal closes", async () => {
    vi.useFakeTimers();
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const background = mount(PopupTemplate, {
      props: { open: true, title: "Banco de questões", showClose: false },
      slots: { default: "<button data-background>Banco</button>" },
    });
    await flushPromises();
    const backgroundButton = document.querySelector("[data-background]");

    const foreground = mount(PopupTemplate, {
      props: { open: true, title: "Criar questão", showClose: false },
      slots: { default: "<button data-foreground>Criar</button>" },
    });
    await flushPromises();

    const [backgroundOverlay, foregroundOverlay] =
      document.querySelectorAll(".popup-fundo");
    expect(backgroundOverlay.getAttribute("aria-hidden")).toBe("true");
    expect(backgroundOverlay.hasAttribute("inert")).toBe(true);
    expect(Number(foregroundOverlay.style.zIndex)).toBeGreaterThan(
      Number(backgroundOverlay.style.zIndex),
    );

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.advanceTimersByTimeAsync(220);
    expect(foreground.emitted("close")).toHaveLength(1);
    expect(background.emitted("close")).toBeUndefined();

    await foreground.setProps({ open: false });
    await flushPromises();
    expect(document.querySelectorAll(".popup-fundo")).toHaveLength(1);
    expect(document.activeElement).toBe(backgroundButton);
    expect(document.body.style.overflow).toBe("hidden");

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await vi.advanceTimersByTimeAsync(220);
    expect(background.emitted("close")).toHaveLength(1);
    await background.setProps({ open: false });
    await flushPromises();
    expect(document.body.style.overflow).toBe("");

    foreground.unmount();
    background.unmount();
  });

  it("renders the introduction", async () => {
    sessionStorage.clear();
    const router = createTestRouter();
    await router.push("/");
    await router.isReady();
    const wrapper = mount(IntroView, { global: { plugins: [router] } });
    expect(wrapper.get('[aria-label="Quimativa"]').exists()).toBe(true);
    expect(wrapper.get("button").text()).toBe("Fechar");
    for (const [seletor, animationName] of [[".golpe-relogio", "golpe-relogio"], [".ponteiro", "volta"]]) {
      wrapper.get(seletor).element.dispatchEvent(
        Object.assign(new Event("animationstart", { bubbles: true }), { animationName }),
      );
    }
    expect(tocarAbertura).toHaveBeenNthCalledWith(1, "abertura-colisao");
    expect(tocarAbertura).toHaveBeenNthCalledWith(2, "abertura-giro");
    wrapper.unmount();
  });

  it("uses the confirmation popup from the introduction close button", async () => {
    sessionStorage.clear();
    const router = createTestRouter();
    await router.push("/");
    await router.isReady();
    const wrapper = mount(IntroView, { global: { plugins: [router] } });

    await wrapper.get('[aria-label="Fechar"]').trigger("click");
    await flushPromises();

    expect(document.body.textContent).toContain("Deseja fechar o Quimativa?");
    wrapper.unmount();
  });

  it("renders the menu options", async () => {
    const router = createTestRouter();
    await router.push("/menu");
    await router.isReady();
    const wrapper = mount(MenuView, { global: { plugins: [router] } });
    expect(wrapper.findAll(".menu-opcao").map((botao) => botao.text())).toEqual([
      "Banco de questões", "Histórico de partidas", "Configurações",
    ]);
    vi.mocked(tocarClique).mockClear();
    await wrapper.findAll(".menu-opcao")[1].trigger("click");
    expect(document.querySelector('[role="dialog"] h1')?.textContent).toBe("Histórico de partidas");
    expect(tocarClique).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe("/menu");
    wrapper.unmount();
  });

  it.each(["Continuar a partida", "Finalizar tutorial"])("guides a practice match through the first question and lets the player choose %s", async (acaoFinal) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    const router = createTestRouter();
    await router.push("/menu");
    const wrapper = mount(RouterView, {
      attachTo: document.body,
      global: { plugins: [router], stubs: { transition: false } },
    });
    try {
      const tutorial = wrapper.get(".menu-tutorial");
      await tutorial.trigger("click");
      expect(wrapper.get(".tutorial-apresentacao h1").text()).toBe("QUIMATIVA");
      expect(wrapper.get(".menu-conteudo").attributes()).toHaveProperty("inert");
      expect(wrapper.get(".tutorial-dica").text()).toBe("Clique para continuar");
      expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("0");
      await wrapper.get(".tutorial-cena").trigger("keydown", { key: "Enter" });
      expect(wrapper.get(".tutorial-dica").text()).toBe("Continuar para a partida rápida");
      expect(wrapper.get('[role="progressbar"]').attributes("aria-valuenow")).toBe("15");
      expect(wrapper.get(".tutorial-cena .sr-only h1").text()).toBe("Opções do menu");
      expect(wrapper.findAll(".tutorial-cena dt").map((item) => item.text())).toEqual([
        "Banco de questões", "Histórico de partidas", "Configurações",
        "Iniciar partida rápida", "Configurar partida",
      ]);
      expect(wrapper.findAll(".menu-tutorial-descricao")).toHaveLength(3);
      expect(wrapper.get(".partida-rapida .cartao-tutorial-texto").text()).toContain("Inscreva as equipes");
      await wrapper.get(".tutorial-cena").trigger("click");
      await flushPromises();
      await vi.waitFor(() => expect(wrapper.find(".tutorial-cena").exists()).toBe(false));
      expect(document.activeElement).toBe(wrapper.get(".partida-rapida").element);
      expect(wrapper.get(".partida-configurada").attributes()).toHaveProperty("inert");
      expect(wrapper.get(".tutorial-popup").text()).toContain("partida de treino");

      await wrapper.get(".partida-rapida").trigger("click");
      await vi.advanceTimersByTimeAsync(2200);
      await flushPromises();
      expect(router.currentRoute.value.path).toBe("/game/quick");
      expect(wrapper.get(".tutorial-popup").text()).toContain("20 segundos");
      expect(wrapper.get(".inscricao-equipes").attributes()).toHaveProperty("inert");
      await wrapper.get(".tutorial-acoes .btn").trigger("click");
      await flushPromises();
      const comecar = wrapper.get(".inscricao-comecar");
      const adicionar = async (letra, nome) => {
        const formulario = wrapper.get(`[data-equipe="${letra}"]`);
        await formulario.get("input").setValue(nome);
        await formulario.trigger("submit");
        await flushPromises();
      };
      expect(document.activeElement).toBe(wrapper.get('[data-equipe="A"] input').element);
      await adicionar("A", "Ana");
      expect(comecar.element.disabled).toBe(true);
      await adicionar("A", "Alice");
      expect(document.activeElement).toBe(wrapper.get('[data-equipe="B"] input').element);
      await adicionar("B", "Bruno");
      expect(comecar.element.disabled).toBe(true);
      await adicionar("B", "Bia");
      expect(comecar.element.disabled).toBe(false);
      expect(document.activeElement).toBe(comecar.element);

      const registrosAntes = vi.mocked(iniciarPartida).mock.calls.length;
      const consultasAntes = vi.mocked(listarQuestoes).mock.calls.length;
      const aleatorio = vi.spyOn(Math, "random").mockReturnValue(0);
      try {
        await comecar.trigger("click");
      } finally {
        aleatorio.mockRestore();
      }
      expect(document.querySelector(".popup-acao-confirmar")).toBeNull();
      await vi.waitFor(() => expect(wrapper.find(".roleta-girando").exists()).toBe(true));
      expect(wrapper.get(".sorteio-tutorial h2").text()).toBe("Sorteio de equipes");
      expect(wrapper.find(".tutorial-popup").exists()).toBe(false);
      await wrapper.get(".roleta-girando").trigger("animationend");
      await vi.advanceTimersByTimeAsync(1000);

      await vi.waitFor(() => expect(wrapper.get(".tutorial-popup h2").text()).toBe("Cartões das equipes"));
      expect(wrapper.find(".minigame-faixa-girando").exists()).toBe(false);
      await wrapper.get(".minigame-faixa").trigger("animationend");
      await vi.advanceTimersByTimeAsync(6000);
      expect(wrapper.find(".minigame-sorteado").exists()).toBe(false);
      expect(listarQuestoes).toHaveBeenCalledTimes(consultasAntes);

      await wrapper.get(".tutorial-acoes .btn").trigger("click");
      expect(wrapper.get(".tutorial-popup h2").text()).toBe("Pontuação e sequência");
      await wrapper.get(".tutorial-acoes .btn").trigger("click");
      expect(wrapper.get(".tutorial-popup h2").text()).toBe("Sorteio de minigames");
      expect(wrapper.findAll(".minigame-tutorial-catalogo li")).toHaveLength(6);
      expect(wrapper.find(".minigame-faixa-girando").exists()).toBe(false);

      await wrapper.get(".tutorial-acoes .btn").trigger("click");
      expect(wrapper.find(".tutorial-popup").exists()).toBe(false);
      expect(wrapper.find(".minigame-faixa-girando").exists()).toBe(true);
      listarQuestoes.mockResolvedValueOnce({ items: [{ id: "treino", difficulty: 2 }], total: 1 });
      obterQuestao.mockResolvedValueOnce({
        id: "treino",
        minigame_name: "Identificação de função orgânica",
        statement: "Qual é a função orgânica?",
        explanation: "A estrutura tem uma hidroxila ligada a um carbono saturado.",
        payload: {
          alternatives: [{ id: "A", label: "Álcool" }, { id: "B", label: "Cetona" }],
          correct_alternative_id: "A",
        },
      });
      await wrapper.get(".minigame-faixa-girando").trigger("animationend");
      expect(wrapper.get(".minigame-sorteado").text()).toBe("Identificação de função orgânica");
      await vi.advanceTimersByTimeAsync(1500);
      await vi.waitFor(() => expect(wrapper.get(".tutorial-popup h2").text()).toBe("A questão"));
      expect(listarQuestoes).toHaveBeenLastCalledWith({ minigame_type: "identification", limite: 200, deslocamento: 0 });

      window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
      await vi.advanceTimersByTimeAsync(25000);
      expect(wrapper.get(".questao-tempo strong").text()).toBe("20 s");
      expect(wrapper.findAll(".questao-alternativa:disabled")).toHaveLength(2);
      expect(wrapper.find(".questao-tempo-correndo, .opcao-correta").exists()).toBe(false);
      for (const titulo of ["Alternativas", "Cronômetro", "Equipe e placar", "Tutorial concluído"]) {
        await wrapper.get(".tutorial-acoes .btn").trigger("click");
        expect(wrapper.get(".tutorial-popup h2").text()).toBe(titulo);
        expect(wrapper.get(".questao-tempo strong").text()).toBe("20 s");
      }

      const escolha = wrapper.findAll(".tutorial-acoes button").find((botao) => botao.text() === acaoFinal);
      await escolha.trigger("click");
      if (acaoFinal === "Continuar a partida") {
        expect(wrapper.find(".tutorial-popup").exists()).toBe(false);
        expect(wrapper.findAll(".questao-alternativa:enabled")).toHaveLength(2);
        await vi.advanceTimersByTimeAsync(1000);
        expect(wrapper.get(".questao-tempo strong").text()).toBe("19 s");
        const correta = wrapper.findAll(".questao-alternativa").find((botao) => botao.text().includes("Álcool"));
        window.dispatchEvent(new KeyboardEvent("keydown", { key: correta.get(".questao-numero").text() }));
        await flushPromises();
        expect(wrapper.get(".opcao-correta").text()).toContain("Álcool");
      } else {
        await vi.advanceTimersByTimeAsync(2200);
        expect(router.currentRoute.value.path).toBe("/menu");
        expect(wrapper.find(".questao-partida").exists()).toBe(false);
      }
      expect(iniciarPartida).toHaveBeenCalledTimes(registrosAntes);
    } finally {
      wrapper.unmount();
    }
  });

  it("navigates from the introduction to the menu", async () => {
    vi.useFakeTimers();
    sessionStorage.setItem("quimativa.intro-exibida", "1");
    const router = createTestRouter();
    await router.push("/");
    await router.isReady();
    const wrapper = mount(IntroView, { global: { plugins: [router] } });

    await vi.waitFor(() => expect(wrapper.get(".btn-iniciar")).toBeTruthy());
    await wrapper.get(".btn-iniciar").trigger("click");
    await vi.advanceTimersByTimeAsync(2200);

    expect(router.currentRoute.value.path).toBe("/menu");
    wrapper.unmount();
  });

  it.each(["Enter", " "])("starts the introduction transition with %j", async (key) => {
    vi.useFakeTimers();
    const router = createTestRouter();
    await router.push("/");
    const wrapper = mount(IntroView, { global: { plugins: [router] } });
    try {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true }));
      expect(document.documentElement.classList.contains("transicao-entrada")).toBe(true);
      await vi.advanceTimersByTimeAsync(1700);
      expect(router.currentRoute.value.path).toBe("/menu");
      await vi.advanceTimersByTimeAsync(1500);
    } finally {
      wrapper.unmount();
    }
  });

  it("opens the questions popup without changing routes", async () => {
    const router = createTestRouter();
    await router.push("/menu");
    await router.isReady();
    const wrapper = mount(MenuView, { global: { plugins: [router] } });

    await wrapper.findAll(".menu-opcao")[0].trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.path).toBe("/menu");
    expect(document.body.textContent).toContain("Banco de questões");
    expect(document.body.textContent).toContain("Criar pacote");
    document.querySelector('[aria-label="Fechar"]')?.click();
    await flushPromises();
    wrapper.unmount();
  });

  it("opens the settings popup without changing routes", async () => {
    const router = createTestRouter();
    await router.push("/menu");
    await router.isReady();
    const wrapper = mount(MenuView, { global: { plugins: [router] } });

    await wrapper.findAll(".menu-opcao")[2].trigger("click");
    await flushPromises();

    expect(router.currentRoute.value.path).toBe("/menu");
    expect(document.body.textContent).toContain("Configurações");
    expect(document.querySelector('input[aria-valuetext="100 %"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Acessibilidade e partidas");
    expect(document.body.textContent).toContain("Restaurar preferências");
    document.querySelector('[aria-label="Fechar"]')?.click();
    await flushPromises();
    wrapper.unmount();
  });

  it("shows a confirmation popup before closing from the Sair button", async () => {
    window.pywebview = { api: { sair: vi.fn() } };
    const router = createTestRouter();
    await router.push("/menu");
    await router.isReady();
    const wrapper = mount(MenuView, { global: { plugins: [router] } });

    await wrapper.get('[aria-label="Sair"]').trigger("click");
    await flushPromises();

    expect(document.body.textContent).toContain("Deseja fechar o Quimativa?");
    expect(document.body.textContent).toContain("Cancelar");
    expect(document.body.textContent).toContain("Fechar");
    expect(window.pywebview.api.sair).not.toHaveBeenCalled();
    expect(document.querySelector(".popup-painel-confirm")).not.toBeNull();
    expect(
      document.querySelector('.popup-painel-confirm [aria-label="Fechar"]'),
    ).toBeNull();

    const fechar = Array.from(document.querySelectorAll("button")).find(
      (button) => button.textContent?.trim() === "Fechar",
    );
    fechar?.click();
    await new Promise((resolve) => window.setTimeout(resolve, 240));
    expect(window.pywebview.api.sair).toHaveBeenCalledOnce();

    delete window.pywebview;
    wrapper.unmount();
  });

  it("uses the faster transition when entering and leaving a game", async () => {
    const router = createTestRouter();
    await router.push("/menu");
    await router.isReady();
    const menu = mount(MenuView, { global: { plugins: [router] } });
    await flushPromises();

    await menu.get(".partida-rapida").trigger("click");
    expect(
      document.documentElement.classList.contains("transicao-entrada"),
    ).toBe(true);
    document
      .querySelectorAll(".transicao-camada")[3]
      .dispatchEvent(new Event("animationend"));
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/game/quick");
    expect(
      document.documentElement.classList.contains("transicao-revelando"),
    ).toBe(true);
    document
      .querySelectorAll(".transicao-camada")[0]
      .dispatchEvent(new Event("animationend"));
    await flushPromises();
    menu.unmount();

    const game = mount(QuickGameView, { global: { plugins: [router] } });
    await flushPromises();
    await game.get('[aria-label="Voltar ao menu"]').trigger("click");
    expect(
      document.documentElement.classList.contains("transicao-entrada"),
    ).toBe(true);
    document
      .querySelectorAll(".transicao-camada")[3]
      .dispatchEvent(new Event("animationend"));
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/menu");
    expect(
      document.documentElement.classList.contains("transicao-revelando"),
    ).toBe(true);
    document
      .querySelectorAll(".transicao-camada")[0]
      .dispatchEvent(new Event("animationend"));
    await flushPromises();
    expect(
      document.documentElement.classList.contains("transicao-revelando"),
    ).toBe(false);
    game.unmount();
  });

  it("applies presets and sliders, then proceeds to the shared registration with the selected settings", async () => {
    const router = createTestRouter();
    await router.push("/menu");
    const tela = mount(RouterView, {
      global: { plugins: [router], stubs: { FirstTeamDraw: true, MinigameDraw: true, MatchQuestion: true } },
    });
    const concluirTransicao = async () => {
      document.querySelectorAll(".transicao-camada")[3].dispatchEvent(new Event("animationend"));
      await flushPromises();
      document.querySelectorAll(".transicao-camada")[0].dispatchEvent(new Event("animationend"));
      await flushPromises();
    };
    await tela.get(".partida-configurada").trigger("click");
    await concluirTransicao();
    expect(router.currentRoute.value.path).toBe("/game");
    const campo = (rotulo) => tela.findAll("fieldset").find((item) => item.get("legend").text() === rotulo);
    const escolhida = (rotulo) => campo(rotulo).get(".opcao-ativa").text();
    const escolher = (rotulo, valor) => campo(rotulo).findAll("label")
      .find((opcao) => opcao.text() === valor).get("input").setValue(true);
    const predefinir = (nome) => escolher("Predefinições", nome);
    const conferir = (valores) => Object.entries(valores).forEach(([rotulo, valor]) => {
      expect(escolhida(rotulo)).toBe(valor);
    });
    const padrao = {
      "Dificuldade": "Médio", "Tempo por questão": "20 segundos", "Redução por sequência": "Desativada",
      "Vidas iniciais": "3 vidas", "Desafio supremo": "Ativado", "Acertos para desbloquear": "10 acertos",
      "Ordem das equipes": "Sequencial", "Repetição de questões": "Não repetir",
    };
    conferir({ "Predefinições": "Padrão", ...padrao });
    expect(campo("Predefinições").findAll(".opcao").map(({ element }) => element.style.getPropertyValue("--cor-opcao")))
      .toEqual(["var(--cor-azul-petroleo)", "var(--cor-liquido-claro)", "var(--cor-vermelho-escuro)", "var(--cor-principal)"]);
    expect(campo("Dificuldade").get(".opcao-ativa").element.style.getPropertyValue("--cor-opcao")).toBe("");
    expect(tela.findAll(".configuracoes .rotulo-icone, .configuracao-grupo h2 svg")).toHaveLength(7);
    expect(campo("Tempo por questão").get(".rotulo-ajuda").attributes("aria-label")).toBe("Ajuda sobre Tempo por questão");
    vi.mocked(tocarClique).mockClear();
    await predefinir("Iniciante");
    expect(tocarClique).toHaveBeenCalledTimes(1);
    conferir({
      "Dificuldade": "Fácil", "Tempo por questão": "30 segundos", "Redução por sequência": "Desativada",
      "Vidas iniciais": "5 vidas", "Desafio supremo": "Desativado", "Ordem das equipes": "Sequencial",
      "Repetição de questões": "Permitir repetição",
    });
    expect(campo("Acertos para desbloquear")).toBeUndefined();
    await predefinir("Desafiador");
    conferir({
      "Dificuldade": "Difícil", "Tempo por questão": "15 segundos", "Redução por sequência": "Ativada",
      "Vidas iniciais": "1 vida", "Desafio supremo": "Ativado", "Acertos para desbloquear": "5 acertos",
      "Ordem das equipes": "Aleatória", "Repetição de questões": "Não repetir",
    });
    await predefinir("Personalizado");
    conferir({ "Predefinições": "Personalizado", "Dificuldade": "Difícil", "Ordem das equipes": "Aleatória" });
    await predefinir("Padrão");
    conferir(padrao);
    await escolher("Dificuldade", "Fácil");
    expect(escolhida("Predefinições")).toBe("Personalizado");
    await escolher("Tempo por questão", "Personalizado");
    await escolher("Acertos para desbloquear", "Personalizado");
    await predefinir("Padrão");
    conferir(padrao);
    expect(tela.findAll('input[type="range"]')).toHaveLength(0);
    await escolher("Tempo por questão", "Personalizado");
    expect(escolhida("Predefinições")).toBe("Personalizado");
    await escolher("Acertos para desbloquear", "Personalizado");
    const [tempo, acertos] = tela.findAll('input[type="range"]');
    vi.mocked(tocarClique).mockClear();
    for (const [slider, minimo, maximo, unidade] of [[tempo, 10, 60, "segundos"], [acertos, 5, 15, "acertos"]]) {
      expect(slider.attributes()).toMatchObject({ min: String(minimo), max: String(maximo), step: "1" });
      for (const valor of [minimo, maximo]) {
        await slider.setValue(valor);
        expect(slider.attributes("aria-valuetext")).toBe(`${valor} ${unidade}`);
        expect(slider.element.parentElement.textContent).toContain(`${valor} ${unidade}`);
      }
    }
    expect(tocarClique).not.toHaveBeenCalled();
    await escolher("Dificuldade", "Difícil");
    await escolher("Redução por sequência", "Ativada");
    await escolher("Vidas iniciais", "5 vidas");
    await escolher("Ordem das equipes", "Aleatória");
    await escolher("Repetição de questões", "Permitir repetição");
    await tela.get("footer button").trigger("click");
    await concluirTransicao();
    expect(router.currentRoute.value.path).toBe("/game/teams");
    expect(tela.findComponent(QuickGameView).exists()).toBe(true);
    expect(tela.findComponent(FirstTeamDraw).exists()).toBe(false);
    expect(tela.get(".inscricao-comecar").element.disabled).toBe(true);

    await tela.get('[aria-label="Voltar à configuração"]').trigger("click");
    await concluirTransicao();
    expect(tela.findAll('input[type="range"]').map((slider) => slider.element.value)).toEqual(["60", "15"]);
    expect(escolhida("Predefinições")).toBe("Personalizado");
    await tela.get("footer button").trigger("click");
    await concluirTransicao();
    for (const letra of ["A", "B"]) {
      const cartao = tela.get(`[aria-labelledby="equipe-${letra}"]`);
      await cartao.get("input").setValue(`Aluno ${letra}`);
      await cartao.get("form").trigger("submit");
    }

    vi.useFakeTimers();
    try {
      await tela.get(".inscricao-comecar").trigger("click");
      expect(tela.findComponent(FirstTeamDraw).exists()).toBe(false);
      document.querySelector(".popup-acao-confirmar").click();
      await flushPromises();
      const sorteio = tela.getComponent(FirstTeamDraw);
      expect(sorteio.props("equipes").map(({ vidas }) => vidas)).toEqual([5, 5]);
      expect(["A", "B"]).toContain(sorteio.props("primeiraEquipe"));
      sorteio.vm.$emit("concluido");
      await flushPromises();
      listarQuestoes.mockResolvedValueOnce({ items: [{ id: "q-configurada", difficulty: 3 }], total: 1 });
      obterQuestao.mockResolvedValueOnce({ id: "q-configurada" });
      tela.getComponent(MinigameDraw).vm.$emit("selecionado");
      await vi.advanceTimersByTimeAsync(1500);
      expect(listarQuestoes).toHaveBeenLastCalledWith({ minigame_type: expect.any(String), limite: 200, deslocamento: 0 });
      expect(tela.getComponent(MatchQuestion).props("tempo")).toBe(60);
    } finally {
      tela.unmount();
    }
  });

  it("shows contextual help after hovering and repositions it below near the top edge", async () => {
    const router = createTestRouter();
    await router.push("/game");
    const tela = mount(GameView, { attachTo: document.body, global: { plugins: [router] } });
    const retangulo = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
    let topoIcone = 230;
    const geometria = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function () {
      if (this.classList.contains("rotulo-ajuda")) return retangulo(375, topoIcone, 24, 24);
      if (this.classList.contains("dica-configuracao")) return retangulo(0, 0, 280, 60);
      return retangulo(0, 0, 400, 600);
    });
    vi.useFakeTimers();

    const botao = tela.get('[aria-label="Ajuda sobre Ordem das equipes"]');
    const dica = () => document.body.querySelector('[role="tooltip"]');
    try {
      await botao.trigger("pointerenter");
      await vi.advanceTimersByTimeAsync(499);
      expect(dica()).toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(dica().textContent).toContain("ordem fixa");
      expect(dica().style.top).toBe("162px");
      expect(dica().style.left).toBe("112px");
      expect(botao.attributes("aria-describedby")).toBe(dica().id);

      const grupo = tela.findAll("fieldset").find((item) => item.get("legend").text() === "Ordem das equipes");
      await grupo.findAll('input[type="radio"]')[1].setValue(true);
      expect(dica().textContent).toContain("equipes ativas que ainda não jogaram nesta rodada");

      topoIcone = 24;
      const area = tela.get(".configuracoes");
      area.element.scrollTop = 40;
      await area.trigger("scroll");
      expect(area.element.style.getPropertyValue("--rolagem-superior")).toBe("40px");
      expect(dica().style.top).toBe("56px");

      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await flushPromises();
      expect(dica()).toBeNull();
      await botao.trigger("focus");
      expect(dica()).not.toBeNull();
      await botao.trigger("blur");
      expect(dica()).toBeNull();

      const ajudaDificuldade = tela.get('[aria-label="Ajuda sobre Dificuldade"]');
      await ajudaDificuldade.trigger("focus");
      expect(dica().textContent).toContain("25% de questões fáceis, 50% de médias e 25% de difíceis");
      const dificuldades = tela.findAll("fieldset").find((item) => item.get("legend").text() === "Dificuldade");
      await dificuldades.findAll('input[type="radio"]')[2].setValue(true);
      expect(dica().textContent).toContain("15% de questões fáceis, 40% de médias e 45% de difíceis");
    } finally {
      tela.unmount();
      geometria.mockRestore();
    }
  });

  it("redistributes students from removed teams without losing or duplicating anyone", async () => {
    const router = createTestRouter();
    await router.push("/game/quick");
    const game = mount(QuickGameView, { global: { plugins: [router] } });
    const adicionarEquipe = (letra) => game.findAll(".equipe-adicionar")
      .find((button) => button.text().includes(`equipe ${letra}`));
    const alunos = (letra) => game.get(`[aria-labelledby="equipe-${letra}"]`)
      .findAll("li span").map((item) => item.text());
    async function adicionarAluno(letra, nome) {
      const cartao = game.get(`[aria-labelledby="equipe-${letra}"]`);
      await cartao.get("input").setValue(nome);
      await cartao.get("form").trigger("submit");
    }

    expect(adicionarEquipe("D").element.disabled).toBe(true);
    await adicionarEquipe("C").trigger("click");
    await adicionarEquipe("D").trigger("click");
    expect(game.get(".inscricao-comecar").element.disabled).toBe(true);
    await adicionarAluno("A", "Ana");
    await adicionarAluno("C", "Caio");
    await adicionarAluno("C", "Clara");
    await adicionarAluno("D", "Davi");
    await game.get('[aria-label="Remover equipe D"]').trigger("click");
    expect(alunos("B")).toEqual(["Davi"]);
    expect(alunos("C")).toEqual(["Caio", "Clara"]);

    await adicionarEquipe("D").trigger("click");
    await adicionarAluno("D", "Diana");
    await game.get('[aria-label="Remover equipe C"]').trigger("click");
    expect(adicionarEquipe("D").element.disabled).toBe(true);
    expect([...alunos("A"), ...alunos("B")].sort()).toEqual(["Ana", "Caio", "Clara", "Davi", "Diana"]);
    expect(Math.abs(alunos("A").length - alunos("B").length)).toBe(1);
    expect(game.get(".inscricao-comecar").element.disabled).toBe(false);
    game.unmount();
  });

  it.each([[5, false], [10, true], [15, true]])("opens the supreme question after %i correct answers (success: %s)", async (limite, acertou) => {
    vi.useFakeTimers();
    const aleatorio = vi.spyOn(Math, "random").mockReturnValue(0);
    registrarTurno.mockClear();
    const router = createTestRouter();
    await router.push({
      path: "/game/teams",
      state: { configuracaoPartida: { configuracao: { ...PADRAO, acertosDesafio: limite, reduzirTempo: true } } },
    });
    const tela = mount(RouterView, {
      global: { plugins: [router], stubs: { FirstTeamDraw: true, MinigameDraw: true, MatchQuestion: true } },
    });
    listarQuestoes.mockResolvedValue({ items: [{ id: "q1", difficulty: 1 }, { id: "q2", difficulty: 2 }], total: 2 });
    obterQuestao.mockImplementation(async (id) => ({ id }));
    const abrirQuestao = async () => {
      tela.getComponent(MinigameDraw).vm.$emit("selecionado");
      await vi.advanceTimersByTimeAsync(1500);
      return tela.getComponent(MatchQuestion);
    };
    const responder = async (questao, correta) => {
      questao.vm.$emit("resultado", correta, { result: correta ? "correct" : "wrong" });
      questao.vm.$emit("avancar");
      await flushPromises();
    };
    try {
      for (const letra of ["A", "B"]) {
        const cartao = tela.get(`[aria-labelledby="equipe-${letra}"]`);
        await cartao.get("input").setValue(`Aluno ${letra}`);
        await cartao.get("form").trigger("submit");
      }
      await tela.get(".inscricao-comecar").trigger("click");
      document.querySelector(".popup-acao-confirmar").click();
      await flushPromises();
      tela.getComponent(FirstTeamDraw).vm.$emit("concluido");
      await flushPromises();
      let ultimaQuestao;
      for (let acertos = 0; acertos < limite; acertos++) {
        const questao = await abrirQuestao();
        expect(questao.props()).toMatchObject({ equipeAtiva: "A", suprema: false });
        expect(questao.props("tempo")).toBe(Math.max(10, 20 - 2 * acertos));
        ultimaQuestao = questao.props("questao").id;
        questao.vm.$emit("resultado", true, { result: "correct" });
        questao.vm.$emit("resultado", true, { result: "correct" }); // resultado duplicado do componente
        await flushPromises();
        expect(questao.props("anunciarDesafio")).toBe(acertos + 1 === limite);
        questao.vm.$emit("avancar");
        await flushPromises();
        if (acertos + 1 < limite) {
          expect(tela.getComponent(MinigameDraw).props()).toMatchObject({
            equipeAnterior: "A", equipeAtiva: "B", ordemAleatoria: false,
          });
          await responder(await abrirQuestao(), true);
        }
      }

      expect(tela.findComponent(MatchResults).exists()).toBe(false);
      const suprema = tela.getComponent(MatchQuestion);
      expect(suprema.props()).toMatchObject({ equipeAtiva: "A", suprema: true });
      expect(suprema.props("questao").id).not.toBe(ultimaQuestao);
      await responder(suprema, acertou);
      if (acertou) {
        expect(tela.getComponent(MatchResults).props("classificacao")[0].letra).toBe("A");
        expect(iniciarPartida).toHaveBeenLastCalledWith(expect.objectContaining({
          mode: "configured",
          teams: [{ name: "A", members_count: 1 }, { name: "B", members_count: 1 }],
        }));
        const [id, resumo] = finalizarPartida.mock.lastCall;
        expect(id).toBe(iniciarPartida.mock.lastCall[0].id);
        expect(resumo).toEqual({ turn_count: 2 * limite, winner: "A" });
        expect(registrarTurno).toHaveBeenCalledTimes(2 * limite);
        expect(registrarTurno.mock.calls[0][1]).toMatchObject({
          turn_number: 1, round: 1, team: "A", points: 100, time_limit: 20,
        });
        expect(registrarTurno.mock.lastCall[1]).toMatchObject({
          is_supreme: true, points: 100 + 10 * (limite + 1), team: "A",
        });
        abandonarPartida.mockClear();
        tela.unmount();
        expect(abandonarPartida).not.toHaveBeenCalled();
      } else {
        expect(tela.findComponent(MatchResults).exists()).toBe(false);
        await responder(await abrirQuestao(), false);
        const questao = await abrirQuestao();
        expect(questao.props()).toMatchObject({ equipeAtiva: "A", tempo: 20 });
        expect(questao.props("equipes")[0]).toMatchObject({ vidas: 2, sequencia: 0 });
        tela.unmount();
        await flushPromises();
        expect(abandonarPartida).toHaveBeenLastCalledWith(iniciarPartida.mock.lastCall[0].id,
          expect.objectContaining({ winner: null }));
      }
    } finally {
      tela.unmount();
      aleatorio.mockRestore();
      listarQuestoes.mockReset().mockResolvedValue({ items: [], total: 0 });
      obterQuestao.mockReset();
    }
  });

  it("draws the first team and minigame and opens a question from the local bank", async () => {
    const router = createTestRouter();
    await router.push("/game/quick");
    const game = mount(QuickGameView, {
      global: { plugins: [router], stubs: { transition: false } },
    });
    for (const [letra, nome] of [["A", "Ana"], ["B", "Bruno"]]) {
      const cartao = game.get(`[aria-labelledby="equipe-${letra}"]`);
      await cartao.get("input").setValue(nome);
      await cartao.get("form").trigger("submit");
    }
    expect(game.find(".equipe-vidas").exists()).toBe(false);

    await game.get(".inscricao-comecar").trigger("click");
    expect(document.body.textContent).toContain("Deseja começar a partida?");
    document.querySelector(".popup-acao-cancelar").click();
    await flushPromises();
    expect(game.find(".sorteio").exists()).toBe(false);

    await game.get(".inscricao-comecar").trigger("click");
    const sorteio = vi.spyOn(Math, "random").mockReturnValue(0.75);
    try {
      document.querySelector(".popup-acao-confirmar").click();
      await flushPromises();
      expect(game.find(".inscricao").exists()).toBe(true);
      expect(game.find(".roleta-girando").exists()).toBe(false);
    } finally {
      sorteio.mockRestore();
    }

    await vi.waitFor(() => expect(game.find(".roleta-girando").exists()).toBe(true));
    expect(game.findAll(".sorteio-equipe [aria-label='3 vidas'] svg")).toHaveLength(6);
    expect(game.find(".minigame-voltar").exists()).toBe(false);
    expect(game.find(".sorteio-vencedora").exists()).toBe(false);
    const estiloReal = window.getComputedStyle.bind(window);
    let matriz = "matrix(-1, 0, 0, -1, 0, 0)";
    const estilo = vi.spyOn(window, "getComputedStyle").mockImplementation((elemento) =>
      elemento.classList.contains("roleta-ponteiro") ? { transform: matriz } : estiloReal(elemento),
    );
    try {
      await vi.waitFor(() => expect(game.get(".roleta-rotulo-ativo").text()).toBe("Equipe A"));
      expect(game.get(".sorteio-apontada h2").text()).toBe("Equipe A");
      matriz = "matrix(1, 0, 0, 1, 0, 0)";
      await vi.waitFor(() => expect(game.get(".roleta-rotulo-ativo").text()).toBe("Equipe B"));
      expect(game.get(".sorteio-apontada h2").text()).toBe("Equipe B");
      expect(tocar).toHaveBeenLastCalledWith("roleta-equipe");
      await game.get(".roleta-girando").trigger("animationend");
      expect(tocar).toHaveBeenLastCalledWith("equipe-revelada");
    } finally {
      estilo.mockRestore();
    }
    expect(game.get(".sorteio-vencedora h2").text()).toBe("Equipe B");
    expect(game.get(".roleta-rotulo-ativo").text()).toBe("Equipe B");
    expect(game.find(".minigame-voltar").exists()).toBe(false);
    const sorteioMinigame = vi.spyOn(Math, "random").mockReturnValue(0.75);
    try {
      await vi.waitFor(() => expect(game.find(".minigame-faixa-girando").exists()).toBe(true), { timeout: 2500 });
    } finally {
      sorteioMinigame.mockRestore();
    }
    expect(game.get(".minigame-equipe-ativa h2").text()).toBe("Equipe B");
    expect(game.get(".minigame-equipe-ativa [aria-label='3 vidas']").findAll("svg")).toHaveLength(3);
    expect(game.get(".minigame-equipe-ativa .minigame-pontos dd").text()).toBe("0");
    expect(game.get(".minigame-equipe-ativa .minigame-sequencia dd").text()).toBe("0");
    expect(game.find(".minigame-faixa-deslize").exists()).toBe(false);
    expect(game.find(".minigame-voltar").exists()).toBe(false);
    listarQuestoes.mockResolvedValueOnce({ items: [{ id: "q1", difficulty: 2 }], total: 1 });
    obterQuestao.mockResolvedValueOnce({
      id: "q1", minigame_name: "Identificação de função orgânica",
      statement: "Qual é a função?", explanation: "Contém uma carbonila.",
      payload: {
        alternatives: [{ id: "A", label: "Cetona" }, { id: "B", label: "Álcool" }],
        correct_alternative_id: "A",
      },
    });
    const faixa = game.get(".minigame-faixa-girando");
    const largura = faixa.element.children.length * 200;
    let deslocamento = -400;
    const estiloFaixa = vi.spyOn(window, "getComputedStyle").mockImplementation((elemento) =>
      elemento === faixa.element
        ? { width: `${largura}px`, transform: `matrix(1, 0, 0, 1, ${deslocamento}, 0)` }
        : estiloReal(elemento),
    );
    try {
      await faixa.trigger("animationstart");
      deslocamento = -600;
      await vi.waitFor(() => expect(tocar).toHaveBeenLastCalledWith("roleta-minigame"));
      await faixa.trigger("animationend");
      expect(tocar).toHaveBeenLastCalledWith("minigame-revelado");
    } finally {
      estiloFaixa.mockRestore();
    }
    expect(game.find(".minigame-sorteado").exists()).toBe(true);
    expect(game.find(".questao-partida").exists()).toBe(false);
    await vi.waitFor(() => expect(game.find(".questao-alternativa:enabled").exists()).toBe(true), { timeout: 2600 });
    expect(listarQuestoes).toHaveBeenLastCalledWith({ minigame_type: expect.any(String), limite: 200, deslocamento: 0 });
    expect(game.get(".questao-equipe-ativa").text()).toContain("Equipe B");
    expect(game.get(".questao-tempo strong").text()).toBe("20 s");
    const cetona = game.findAll(".questao-alternativa").find((opcao) => opcao.text().includes("Cetona"));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: cetona.get(".questao-numero").text() }));
    await flushPromises();
    expect(game.get(".opcao-correta").text()).toContain("Cetona");
    expect(game.findAll(".questao-equipe")[1].get(".contador-placar .sr-only").text()).toBe("100");
    await vi.waitFor(() => expect(game.findAll(".questao-equipe")[1].get(".contador-valor").text()).toBe("100"), { timeout: 1200 });
    game.unmount();
  });

  it("offers confirmed exit on both draws and the question and records abandonment once", async () => {
    vi.useFakeTimers();
    const router = createTestRouter();
    await router.push("/game/quick");
    const tela = mount(RouterView, {
      attachTo: document.body,
      global: { plugins: [router], stubs: { FirstTeamDraw: true, MinigameDraw: true, MatchQuestion: true } },
    });
    const dialogo = () => document.querySelector('[role="dialog"][aria-label="Deseja sair durante a partida?"]');
    const abandonosAntes = abandonarPartida.mock.calls.length;
    listarQuestoes.mockResolvedValueOnce({ items: [{ id: "q1", difficulty: 2 }], total: 1 });
    obterQuestao.mockResolvedValueOnce({ id: "q1" });
    try {
      for (const letra of ["A", "B"]) {
        const formulario = tela.get(`[data-equipe="${letra}"]`);
        await formulario.get("input").setValue(`Aluno ${letra}`);
        await formulario.trigger("submit");
      }
      await tela.get(".inscricao-comecar").trigger("click");
      document.querySelector(".popup-acao-confirmar").click();
      await flushPromises();
      await tela.get(".partida-sair").trigger("click");
      expect(dialogo().textContent).toContain("registrada como abandonada");
      dialogo().querySelector(".popup-acao-cancelar").click();
      await flushPromises();
      expect(tela.findComponent(FirstTeamDraw).exists()).toBe(true);
      tela.getComponent(FirstTeamDraw).vm.$emit("concluido");
      await flushPromises();
      await tela.get(".partida-sair").trigger("click");
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await flushPromises();
      expect(tela.findComponent(MinigameDraw).exists()).toBe(true);
      tela.getComponent(MinigameDraw).vm.$emit("selecionado");
      await vi.advanceTimersByTimeAsync(1500);

      const questao = tela.getComponent(MatchQuestion);
      await tela.get(".partida-sair").trigger("click");
      expect(questao.props("pausada")).toBe(true);
      dialogo().querySelector(".popup-acao-cancelar").click();
      await flushPromises();
      expect(questao.props("pausada")).toBe(false);
      expect(abandonarPartida).toHaveBeenCalledTimes(abandonosAntes);
      questao.vm.$emit("resultado", true, { result: "correct" });
      await flushPromises();
      await tela.get(".partida-sair").trigger("click");
      dialogo().querySelector(".popup-acao-confirmar").click();
      await vi.advanceTimersByTimeAsync(2200);
      expect(router.currentRoute.value.path).toBe("/menu");
      expect(abandonarPartida).toHaveBeenCalledTimes(abandonosAntes + 1);
      expect(abandonarPartida).toHaveBeenLastCalledWith(expect.any(String), { turn_count: 1, winner: null });
    } finally {
      tela.unmount();
    }
  });

  it("pauses the question clock and ignores number keys while the exit prompt is open", async () => {
    vi.useFakeTimers({ toFake: ["performance", "setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 20, ativo: true,
      questao: {
        statement: "Escolha a alternativa",
        payload: { alternatives: [{ id: "A", label: "Certa" }], correct_alternative_id: "A" },
      },
    } });
    try {
      await vi.advanceTimersByTimeAsync(4000);
      await tela.setProps({ pausada: true });
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
      await vi.advanceTimersByTimeAsync(25000);
      expect(tela.get(".questao-tempo strong").text()).toBe("16 s");
      expect(tela.emitted("resultado")).toBeUndefined();
      await tela.setProps({ pausada: false });
      await vi.advanceTimersByTimeAsync(1000);
      expect(tela.get(".questao-tempo strong").text()).toBe("15 s");
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }));
      expect(tela.emitted("resultado")[0][1].time_spent_ms).toBe(5000);
    } finally {
      tela.unmount();
    }
  });

  it("places the surviving team first when both teams finish at zero", async () => {
    vi.useFakeTimers();
    const router = createTestRouter();
    await router.push({
      path: "/game/teams",
      state: { configuracaoPartida: { configuracao: { ...PADRAO, vidas: 1 } } },
    });
    const tela = mount(RouterView, {
      global: { plugins: [router], stubs: { FirstTeamDraw: true, MinigameDraw: true, MatchQuestion: true } },
    });
    const aleatorio = vi.spyOn(Math, "random").mockReturnValue(0);
    listarQuestoes.mockResolvedValueOnce({ items: [{ id: "q1", difficulty: 2 }], total: 1 });
    obterQuestao.mockResolvedValueOnce({ id: "q1" });
    try {
      for (const letra of ["A", "B"]) {
        const formulario = tela.get(`[data-equipe="${letra}"]`);
        await formulario.get("input").setValue(`Aluno ${letra}`);
        await formulario.trigger("submit");
      }
      await tela.get(".inscricao-comecar").trigger("click");
      document.querySelector(".popup-acao-confirmar").click();
      await flushPromises();
      tela.getComponent(FirstTeamDraw).vm.$emit("concluido");
      await flushPromises();
      tela.getComponent(MinigameDraw).vm.$emit("selecionado");
      await vi.advanceTimersByTimeAsync(1500);
      const questao = tela.getComponent(MatchQuestion);
      expect(questao.props("equipeAtiva")).toBe("A");
      questao.vm.$emit("resultado", false, { result: "wrong" });
      questao.vm.$emit("avancar");
      await flushPromises();
      expect(tela.get(".resultado-posicao-1").text()).toContain("Equipe B");
      expect(tela.get(".resultado-posicao-2").text()).toContain("Equipe A");
    } finally {
      tela.unmount();
      aleatorio.mockRestore();
    }
  });

  it.each([2, 3, 4])("shows %i podiums and the champion's trophy", async (quantidade) => {
    const classificacao = ["C", "A", "B", "D"].slice(0, quantidade).map((letra, indice) => ({
      letra, colocacao: indice + 1, pontos: 400 - indice * 100, alunos: [{ id: letra, nome: `Aluno ${letra}` }],
    }));
    const tela = mount(MatchResults, { props: { classificacao } });
    expect(tela.findAll(".resultado-podio")).toHaveLength(quantidade);
    expect(tela.get(".resultado-posicao-1").text()).toContain("Equipe C");
    expect(tela.findAll(".resultado-taca")).toHaveLength(1);
    await tela.get(".resultado-acoes button:first-child").trigger("click");
    await tela.get(".resultado-menu").trigger("click");
    expect(tela.emitted("repetir")).toHaveLength(1);
    expect(tela.emitted("menu")).toHaveLength(1);
    tela.unmount();
  });

  it.each([2, 3, 4])("só centraliza a última de três alternativas em Encontre a diferença (%i opções)", (quantidade) => {
    const molecules = Array.from({ length: quantidade }, (_, indice) => ({
      id: `M${indice + 1}`,
      asset_id: `asset-${indice + 1}`,
    }));
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 20,
      questao: {
        minigame_type: "find_difference", minigame_name: "Encontre a diferença",
        statement: "Qual molécula é um álcool?",
        payload: { molecules, correct_molecule_id: "M1" },
      },
    } });
    expect(tela.findAll(".questao-alternativa")).toHaveLength(quantidade);
    expect(tela.get(".questao-alternativas").classes().includes("questao-alternativas-tres"))
      .toBe(quantidade === 3);
    tela.unmount();
  });

  it("checks the original answer order after shuffling the displayed cards", async () => {
    const aleatorio = vi.spyOn(Math, "random").mockReturnValue(0);
    const registrarNoTerminal = vi.fn();
    window.pywebview = { api: {
      partidas_diagnostico_terminal_ativo: () => true,
      partidas_registrar_questao_terminal: registrarNoTerminal,
    } };
    const cards = [{ id: "A", content: "Álcool" }, { id: "B", content: "Cetona" }];
    const correctOrder = ["A", "B"];
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 20, ativo: true,
      questao: {
        minigame_name: "Ordem das funções", statement: "Ordene as cartas", difficulty_name: "Difícil",
        payload: { cards, correct_order: correctOrder },
      },
    } });
    try {
      const opcoes = tela.findAll(".questao-alternativa");
      expect(opcoes[0].text()).toContain("Cetona");
      expect(opcoes[1].text()).toContain("Álcool");
      await flushPromises();
      expect(registrarNoTerminal).toHaveBeenCalledTimes(1);
      expect(registrarNoTerminal).toHaveBeenCalledWith(
        "Enunciado: Ordene as cartas\nDificuldade: Difícil\nMinigame: Ordem das funções\nAlternativas:\n1. Cetona\n2. Álcool\nResposta correta: 2 → 1",
      );
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "2" }));
      await opcoes[0].trigger("click");
      expect(tela.emitted("resultado")).toEqual([[true, {
        result: "correct", answer: ["A", "B"], option_order: ["B", "A"], time_spent_ms: expect.any(Number),
      }]]);
      expect(cards.map(({ id }) => id)).toEqual(["A", "B"]);
      expect(correctOrder).toEqual(["A", "B"]);
    } finally {
      tela.unmount();
      aleatorio.mockRestore();
      delete window.pywebview;
    }
  });

  it.each([20, 25])("builds up the ticking from halfway through a %is question", async (tempo) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    const parar = vi.fn();
    vi.mocked(tocar).mockImplementation((efeito) => efeito === "aviso-tempo" ? parar : undefined);
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo, ativo: true,
      questao: {
        minigame_name: "Identificação", statement: "Escolha a alternativa",
        payload: { alternatives: [{ id: "A", content: "Álcool" }], correct_alternative_id: "A" },
      },
    } });
    const avisos = () => vi.mocked(tocar).mock.calls.filter(([efeito]) => efeito === "aviso-tempo");
    try {
      const primeiroAviso = (tempo - Math.floor(tempo / 2)) * 1000;
      await vi.advanceTimersByTimeAsync(primeiroAviso - 100);
      expect(avisos()).toHaveLength(0);

      await vi.advanceTimersByTimeAsync(1100);
      const ganhos = avisos().map(([, ganho]) => ganho);
      expect(ganhos).toHaveLength(2);
      expect(ganhos[0]).toBeGreaterThan(0);
      expect(ganhos[1]).toBeGreaterThan(ganhos[0]);

      await tela.get(".questao-alternativa").trigger("click");
      expect(parar).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(5000);
      expect(avisos()).toHaveLength(2);
      expect(tocar).toHaveBeenLastCalledWith("resposta-acerto");
    } finally {
      tela.unmount();
      vi.mocked(tocar).mockReset();
    }
  });

  it("plays the expiry alarm once when the question timer reaches zero", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    vi.mocked(tocar).mockClear();
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 10, ativo: true,
      questao: {
        statement: "Escolha a alternativa",
        payload: { alternatives: [{ id: "A", content: "Álcool" }], correct_alternative_id: "A" },
      },
    } });
    try {
      await vi.advanceTimersByTimeAsync(12000);
      expect(vi.mocked(tocar).mock.calls.filter(([efeito]) => efeito === "tempo-esgotado")).toHaveLength(1);
      expect(tela.emitted("resultado")[0][1].result).toBe("timeout");
      expect(tela.find(".questao-resultado").exists()).toBe(false);
    } finally {
      tela.unmount();
    }
  });

  it("applies losses without deducting points and ends the feedback automatically", async () => {
    atualizarPreferencia("justificativa", "automatica");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    const equipe = { letra: "A", pontos: 100, sequencia: 1, vidas: 3 };
    const tela = mount(MatchQuestion, { props: {
      equipes: [equipe], equipeAtiva: "A", tempo: 20, ativo: true,
      questao: {
        minigame_name: "Associação de cartas", statement: "Associe as cartas",
        explanation: "Estas duas cartas se correspondem.",
        payload: { cards: [{ id: "A", content: "Álcool" }, { id: "B", content: "Etanol" }], correct_pair: ["A", "B"] },
      },
    } });
    await vi.advanceTimersByTimeAsync(20000);
    expect(tela.emitted("resultado")).toEqual([[false, expect.objectContaining({ result: "timeout" })]]);
    expect(tela.findAll(".opcao-correta")).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(tela.get(".questao-justificativa").text()).toContain("Estas duas cartas");
    expect(tela.find(".justificativa-anel-correndo").exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(560);
    expect(tela.find(".justificativa-anel-correndo").exists()).toBe(true);
    await vi.advanceTimersByTimeAsync(10000);
    expect(tela.find(".justificativa-fechando").exists()).toBe(true);
    expect(tela.emitted("avancar")).toBeUndefined();
    await vi.advanceTimersByTimeAsync(560);
    expect(tela.emitted("avancar")).toHaveLength(1);
    aplicarResultado(equipe, false);
    aplicarResultado(equipe, false);
    expect(equipe).toMatchObject({ pontos: 100, sequencia: 0, vidas: 1 });
    aplicarResultado(equipe, true);
    aplicarResultado(equipe, true);
    expect(equipe).toMatchObject({ pontos: 320, sequencia: 2, vidas: 1 });
    tela.unmount();
    restaurarPreferencias();
  });

  it("waits for the teacher to continue a justification by default", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
    restaurarPreferencias();
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 20, ativo: true,
      questao: {
        minigame_name: "Identificação", statement: "Escolha a alternativa",
        explanation: "Justificativa da questão.",
        payload: {
          alternatives: [{ id: "A", label: "Certa" }, { id: "B", label: "Errada" }],
          correct_alternative_id: "A",
        },
      },
    } });
    try {
      await tela.findAll(".questao-alternativa").find((botao) => botao.text().includes("Errada")).trigger("click");
      await vi.advanceTimersByTimeAsync(30000);
      expect(tela.find(".justificativa-relogio").exists()).toBe(false);
      expect(tela.emitted("avancar")).toBeUndefined();
      const continuar = tela.get(".justificativa-continuar");
      expect(continuar.text()).toBe("Clique na tela para continuar");
      expect(continuar.element.tagName).toBe("SPAN");
      window.dispatchEvent(new MouseEvent("click"));
      await vi.advanceTimersByTimeAsync(560);
      expect(tela.emitted("avancar")).toHaveLength(1);
    } finally {
      tela.unmount();
      restaurarPreferencias();
    }
  });

  it("announces the supreme challenge after the justification and allows 5 seconds to read the rule", async () => {
    vi.useFakeTimers();
    vi.mocked(tocar).mockClear();
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "C", tempo: 20, ativo: true, anunciarDesafio: true,
      questao: {
        minigame_name: "Identificação", statement: "Escolha a alternativa",
        explanation: "Justificativa da questão.",
        payload: { alternatives: [{ id: "A", label: "Certa" }], correct_alternative_id: "A" },
      },
    } });
    try {
      await tela.get(".questao-alternativa").trigger("click");
      await vi.advanceTimersByTimeAsync(3560);
      expect(tela.find(".anuncio-desafio").exists()).toBe(false);
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await vi.advanceTimersByTimeAsync(559);
      expect(tela.find(".anuncio-desafio").exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(tela.get(".anuncio-desafio h2").text()).toContain("DESAFIO SUPREMO");
      expect(tela.get("svg.anuncio-desafio-fogo").attributes("aria-hidden")).toBe("true");
      expect(tela.get(".questao-impacto").exists()).toBe(true);
      expect(tela.find(".anuncio-desafio p").exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(839);
      expect(tocar).not.toHaveBeenCalledWith("abertura-colisao");
      await vi.advanceTimersByTimeAsync(1);
      expect(tocar).toHaveBeenLastCalledWith("abertura-colisao");
      await vi.advanceTimersByTimeAsync(240);
      expect(tela.get(".anuncio-desafio p").text()).toBe("Se a equipe C acertar a próxima questão, vence a partida.");
      await vi.advanceTimersByTimeAsync(4999);
      expect(tela.emitted("avancar")).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(tela.emitted("avancar")).toHaveLength(1);
    } finally {
      tela.unmount();
    }
  });

  it("keeps all six minigames unique per cycle and avoids consecutive matches after eliminations", () => {
    let ciclo = prepararCiclo(null, 4);
    for (let volta = 0; volta < 10; volta++) {
      const proximo = prepararCiclo(ciclo, 4);
      for (let i = 0; i < 4; i++) {
        expect(new Set(Array.from({ length: 6 }, (_, rodada) => minigameDoTurno(ciclo, rodada, i))).size).toBe(6);
        for (let j = i + 1; j < 4; j++) {
          for (let rodada = 0; rodada < 6; rodada++) {
            expect(minigameDoTurno(ciclo, rodada, i)).not.toBe(minigameDoTurno(ciclo, rodada, j));
            const seguinte = rodada === 5 ? proximo : ciclo;
            expect(minigameDoTurno(ciclo, rodada, j)).not.toBe(minigameDoTurno(seguinte, rodada + 1, i));
          }
        }
      }
      ciclo = proximo;
    }
  });

  it.each(["click", " ", "Enter"])("skips the justification with %j and advances once", async (entrada) => {
    atualizarPreferencia("justificativa", "automatica");
    vi.useFakeTimers();
    const tela = mount(MatchQuestion, { props: {
      equipes: [], equipeAtiva: "A", tempo: 20, ativo: true,
      questao: {
        minigame_name: "Identificação", statement: "Escolha a alternativa",
        explanation: "Justificativa da questão.",
        payload: { alternatives: [{ id: "A", label: "Certa" }], correct_alternative_id: "A" },
      },
    } });
    const acionar = () => window.dispatchEvent(entrada === "click"
      ? new MouseEvent("click", { bubbles: true })
      : new KeyboardEvent("keydown", { key: entrada, cancelable: true }));
    try {
      await tela.get(".questao-alternativa").trigger("click");
      acionar();
      await vi.advanceTimersByTimeAsync(3560);
      expect(tela.find(".justificativa-anel-correndo").exists()).toBe(true);
      expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Clique para pular");
      acionar();
      acionar();
      await vi.advanceTimersByTimeAsync(560);
      expect(document.querySelector('[role="tooltip"]')).toBeNull();
      expect(tela.emitted("avancar")).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(10000);
      expect(tela.emitted("avancar")).toHaveLength(1);
    } finally {
      tela.unmount();
      restaurarPreferencias();
    }
  });

  it.each([false, true])("starts the minigame draw only after the team handoff (random: %s)", async (ordemAleatoria) => {
    vi.useFakeTimers();
    const tela = mount(MinigameDraw, {
      props: {
        equipes: ["A", "B", "C"].map((letra) => ({
          letra, alunos: [], pontos: 0, sequencia: 0, vidas: letra === "A" && ordemAleatoria ? 0 : 3,
        })),
        equipeAnterior: "A",
        equipeAtiva: "C",
        minigame: "identification",
        ordemAleatoria,
      },
    });
    const equipe = (letra) => tela.get(`[aria-label="Equipe ${letra}"]`);
    try {
      await tela.setProps({ ativo: true });
      expect(tela.find(".minigame-faixa-girando").exists()).toBe(false);
      await tela.get(".minigame-faixa").trigger("animationend");
      expect(tela.emitted("selecionado")).toBeUndefined();

      if (ordemAleatoria) {
        expect(tela.get("h1").text()).toBe("Sorteio da próxima equipe");
        const destaques = new Set();
        for (const intervalo of [0, 90, 100, 130]) {
          await vi.advanceTimersByTimeAsync(intervalo);
          destaques.add(tela.get(".minigame-equipe-apontada").attributes("aria-label"));
          expect(tela.find(".minigame-faixa-girando").exists()).toBe(false);
        }
        expect([...destaques].sort()).toEqual(["Equipe B", "Equipe C"]);
        await vi.advanceTimersByTimeAsync(180);
        expect(equipe("C").classes()).toContain("minigame-equipe-apontada");
        await vi.advanceTimersByTimeAsync(329);
        expect(equipe("C").classes()).toContain("minigame-equipe-apontada");
        expect(tela.find(".minigame-faixa-girando").exists()).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(tela.find(".minigame-equipe-apontada").exists()).toBe(false);
      } else {
        expect(equipe("A").classes()).toContain("minigame-equipe-saindo");
        await vi.advanceTimersByTimeAsync(280);
        expect(equipe("C").classes()).toContain("minigame-equipe-entrando");
      }
      expect(equipe("C").classes()).toContain("minigame-equipe-ativa");
      expect(tela.find(".minigame-faixa-girando").exists()).toBe(false);
      await vi.advanceTimersByTimeAsync(280);
      expect(tela.find(".minigame-faixa-girando").exists()).toBe(true);
      expect(tela.emitted("selecionado")).toBeUndefined();
    } finally {
      tela.unmount();
    }
  });

  it("keeps the final minigame hidden until the rare slide ends", async () => {
    const aleatorio = vi.spyOn(Math, "random")
      .mockReturnValueOnce(0.75)
      .mockReturnValueOnce(0.01);
    let tela;
    try {
      tela = mount(MinigameDraw, {
        props: {
          equipes: [{ letra: "A", alunos: [], pontos: 120, sequencia: 2, vidas: 3 }],
          equipeAtiva: "A",
          ativo: true,
        },
      });
    } finally {
      aleatorio.mockRestore();
    }

    expect(tela.find(".minigame-faixa-girando.minigame-faixa-deslize").exists()).toBe(true);
    expect(tela.find(".minigame-sorteado").exists()).toBe(false);
    expect(tela.emitted("selecionado")).toBeUndefined();
    await tela.get(".minigame-faixa").trigger("animationend");
    expect(tela.get(".minigame-sorteado").text()).toBe("Qual molécula pertence à função?");
    expect(tela.emitted("selecionado")).toEqual([["function_molecule"]]);
    tela.unmount();
  });
});
