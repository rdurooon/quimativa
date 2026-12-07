<script setup>
import { nextTick, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import { History, Maximize, Minimize, SlidersHorizontal, Zap } from "@lucide/vue";
import { callDesktop } from "../services/desktop";
import { aguardarSalvamentoPreferencias } from "../services/preferencias";
import { tocarClique } from "../services/audio";
import { alternarTelaCheia, alterandoTelaCheia, erroTelaCheia, telaCheia } from "../services/fullscreen";
import { GAME_TRANSITION, initializeTransition } from "../services/transition";
import PopupTemplate from "../components/PopupTemplate.vue";
import MatchHistoryPopup from "../components/MatchHistoryPopup.vue";
import QuestionBankPopup from "../components/QuestionBankPopup.vue";
import SettingsPopup from "../components/SettingsPopup.vue";
import MenuTutorial from "../components/MenuTutorial.vue";
import TutorialSpotlight from "../components/TutorialSpotlight.vue";
import "../../css/menu.css";

const router = useRouter();
const logoUrl = new URL("../../assets/quimativa-logo.png", import.meta.url)
  .href;
let transition;
let navegando = false;
const popupAtivo = ref("");
const erroNavegacao = ref("");
const etapaTutorial = ref("");
const menu = ref(null);
const botaoTutorial = ref(null);
const botaoPartidaRapida = ref(null);
let rolagemAntesDoTutorial = 0;
const itensTutorial = {
  questions: { titulo: "Banco de questões", descricao: "Consulte e crie questões de química orgânica." },
  history: { titulo: "Histórico de partidas", descricao: "Reveja placares e respostas de partidas anteriores." },
  settings: { titulo: "Configurações", descricao: "Ajuste áudio, exibição e acessibilidade." },
  quick: { titulo: "Iniciar partida rápida", descricao: "Inscreva as equipes e use as regras padrão." },
  game: { titulo: "Configurar partida", descricao: "Defina dificuldade, tempo e vidas." },
};

function abrirTutorial() {
  void tocarClique();
  rolagemAntesDoTutorial = menu.value.scrollTop;
  etapaTutorial.value = "introducao";
}

async function avancarTutorial() {
  if (!etapaTutorial.value) return;
  void tocarClique();
  if (etapaTutorial.value === "introducao") {
    etapaTutorial.value = "menu";
    return;
  }
  etapaTutorial.value = "partida";
}

function abrirPartidaRapida() {
  return navigate(etapaTutorial.value === "partida"
    ? { path: "/game/quick", query: { tutorial: "1" } }
    : "/game/quick");
}

async function fecharTutorial() {
  etapaTutorial.value = "";
  await nextTick();
  if (menu.value) menu.value.scrollTop = rolagemAntesDoTutorial;
  botaoTutorial.value?.focus({ preventScroll: true });
}

async function confirmarSaida() {
  await aguardarSalvamentoPreferencias();
  callDesktop("sair").catch(() => window.close());
}

function pedirSaida() {
  void tocarClique();
  popupAtivo.value = "exit";
}

async function navigate(path) {
  if (navegando) return;
  navegando = true;
  erroNavegacao.value = "";
  void tocarClique();
  try {
    await transition?.cover();
    await router.push(path);
    await nextTick();
  } catch (erro) {
    console.error(erro);
    erroNavegacao.value = "Não foi possível abrir a partida. Tente novamente.";
  } finally {
    await transition?.reveal();
    navegando = false;
  }
}

function abrirPopup(nome) {
  void tocarClique();
  popupAtivo.value = nome;
}

function fecharPopup() {
  popupAtivo.value = "";
}

onMounted(() => {
  transition = initializeTransition(GAME_TRANSITION);
});
</script>

<template>
  <main ref="menu" class="menu" :class="{ 'menu-tutorial-aberto': etapaTutorial, 'menu-em-tutorial': etapaTutorial === 'menu' }">
    <header class="menu-cabecalho" :inert="etapaTutorial ? true : null">
      <div class="menu-marca">
        <img :src="logoUrl" alt="" />
        <span>QUIMATIVA</span>
      </div>
      <div class="menu-acoes-janela">
        <button
          class="btn btn-sair btn-tela-cheia"
          type="button"
          title="F11"
          :disabled="alterandoTelaCheia"
          @click="tocarClique(); alternarTelaCheia()"
        >
          <component :is="telaCheia ? Minimize : Maximize" aria-hidden="true" />
          {{ telaCheia ? 'Sair da tela cheia' : 'Tela cheia' }}
        </button>
        <button class="btn btn-sair" type="button" aria-label="Sair" @click="pedirSaida">Sair</button>
      </div>
    </header>
    <p v-if="erroTelaCheia" class="menu-erro-janela" role="alert">{{ erroTelaCheia }}</p>
    <p v-if="erroNavegacao" class="menu-erro-janela" role="alert">{{ erroNavegacao }}</p>

    <div class="menu-conteudo" :inert="etapaTutorial && etapaTutorial !== 'partida' ? true : null">
      <aside class="menu-lateral" aria-label="Opções do menu" :inert="etapaTutorial === 'partida'">
        <div class="menu-opcoes">
          <button
            class="menu-opcao"
            type="button"
            @click="abrirPopup('questions')"
          >
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <ellipse cx="24" cy="10" rx="15" ry="6" />
              <path
                d="M9 10v14c0 3 7 6 15 6s15-3 15-6V10M9 24v14c0 3 7 6 15 6s15-3 15-6V24"
              />
            </svg>
            <span class="menu-rotulo">{{ itensTutorial.questions.titulo }}</span>
            <span v-if="etapaTutorial === 'menu'" class="menu-tutorial-texto">
              <strong>{{ itensTutorial.questions.titulo }}</strong>
              <small class="menu-tutorial-descricao">{{ itensTutorial.questions.descricao }}</small>
            </span>
          </button>
          <button class="menu-opcao" type="button" @click="abrirPopup('history')">
            <History aria-hidden="true" />
            <span class="menu-rotulo">{{ itensTutorial.history.titulo }}</span>
            <span v-if="etapaTutorial === 'menu'" class="menu-tutorial-texto">
              <strong>{{ itensTutorial.history.titulo }}</strong>
              <small class="menu-tutorial-descricao">{{ itensTutorial.history.descricao }}</small>
            </span>
          </button>
          <button
            class="menu-opcao"
            type="button"
            @click="abrirPopup('settings')"
          >
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path
                d="m20 5 8 0 2 6 5 3 6-2 4 7-5 4v6l5 4-4 7-6-2-5 3-2 6h-8l-2-6-5-3-6 2-4-7 5-4v-6l-5-4 4-7 6 2 5-3z"
              />
              <circle cx="24" cy="26" r="7" />
            </svg>
            <span class="menu-rotulo">{{ itensTutorial.settings.titulo }}</span>
            <span v-if="etapaTutorial === 'menu'" class="menu-tutorial-texto">
              <strong>{{ itensTutorial.settings.titulo }}</strong>
              <small class="menu-tutorial-descricao">{{ itensTutorial.settings.descricao }}</small>
            </span>
          </button>
        </div>
        <button ref="botaoTutorial" class="menu-tutorial" type="button" @click="abrirTutorial">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="m8 11 11-5 10 5 11-5v31l-11 5-10-5-11 5Z" />
            <path d="M19 6v31M29 11v31M13 28l5-5 4 3 7-9 5 4" />
            <path d="m34 17 4 4m0-4-4 4" />
          </svg>
          <span>Tutorial</span>
        </button>
      </aside>

      <section class="menu-partidas" aria-label="Partidas">
        <button
          ref="botaoPartidaRapida"
          class="cartao-partida partida-rapida"
          type="button"
          :aria-describedby="etapaTutorial === 'partida' ? 'tutorial-etapa-texto' : undefined"
          @click="abrirPartidaRapida"
        >
          <span class="cartao-icone"><Zap aria-hidden="true" /></span>
          <span class="cartao-titulo">{{ itensTutorial.quick.titulo }}</span>
          <span class="cartao-descricao">
            <span class="cartao-resumo">Jogue com as regras padrão.</span>
            <span v-if="etapaTutorial === 'menu'" class="cartao-tutorial-texto">{{ itensTutorial.quick.descricao }}</span>
          </span>
        </button>
        <button
          class="cartao-partida partida-configurada"
          type="button"
          :inert="etapaTutorial === 'partida'"
          @click="navigate('/game')"
        >
          <span class="cartao-icone"><SlidersHorizontal aria-hidden="true" /></span>
          <span class="cartao-titulo">{{ itensTutorial.game.titulo }}</span>
          <span class="cartao-descricao">
            <span class="cartao-resumo">Personalize as regras antes de jogar.</span>
            <span v-if="etapaTutorial === 'menu'" class="cartao-tutorial-texto">{{ itensTutorial.game.descricao }}</span>
          </span>
        </button>
      </section>
    </div>

    <MenuTutorial
      :etapa="etapaTutorial === 'partida' ? '' : etapaTutorial"
      :progresso="etapaTutorial === 'menu' ? 15 : 0"
      :logo="logoUrl"
      :itens="itensTutorial"
      @avancar="avancarTutorial"
      @fechar="fecharTutorial"
      @rolar="menu.scrollTop += $event"
    />
    <TutorialSpotlight
      v-if="etapaTutorial === 'partida'"
      :alvo="botaoPartidaRapida"
      titulo="Iniciar partida rápida"
      :progresso="30"
      @fechar="fecharTutorial"
    >
      <p>Clique em Iniciar partida rápida para fazer uma partida de treino com as regras padrão.</p>
    </TutorialSpotlight>

    <QuestionBankPopup
      :open="popupAtivo === 'questions'"
      @close="fecharPopup"
    />
    <MatchHistoryPopup
      :open="popupAtivo === 'history'"
      @close="fecharPopup"
    />
    <SettingsPopup
      :open="popupAtivo === 'settings'"
      @close="fecharPopup"
    />
    <PopupTemplate
      :open="popupAtivo === 'exit'"
      title="Deseja fechar o Quimativa?"
      :show-close="false"
      size="confirm"
      @close="fecharPopup"
    >
      <div class="popup-acoes">
        <button
          class="popup-acao popup-acao-cancelar"
          type="button"
          @click="fecharPopup"
        >
          Cancelar
        </button>
        <button
          class="popup-acao popup-acao-confirmar"
          type="button"
          @click="confirmarSaida"
        >
          Fechar
        </button>
      </div>
    </PopupTemplate>
  </main>
</template>
