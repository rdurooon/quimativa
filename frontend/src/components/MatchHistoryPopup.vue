<script setup>
import { computed, ref, watch } from "vue";
import { Eye, Trash2, Trophy } from "@lucide/vue";
import PopupTemplate from "./PopupTemplate.vue";
import QuestionPreviewModal from "./QuestionPreviewModal.vue";
import {
  listarPartidas,
  obterPartida,
  obterQuestaoDoTurno,
  removerPartida,
} from "../services/partidas";

const POR_PAGINA = 50;

const props = defineProps({
  open: { type: Boolean, default: false },
});

const emit = defineEmits(["close"]);

const partidas = ref([]);
const total = ref(0);
const carregando = ref(false);
const erro = ref("");

const detalhes = ref(null);
const vendoDetalhes = ref(false);
const erroDetalhes = ref("");
let pedidoDetalhes = 0;
let pedidoLista = 0;

const turnoAberto = ref(null);
const vendoQuestao = ref(false);
const questaoDoTurno = ref(null);
const erroQuestao = ref("");
const questoesDosTurnos = new Map();
let pedidoQuestao = 0;

const partidaParaRemover = ref(null);
const removendo = ref(false);
const erroRemocao = ref("");

const respostaDoTurno = computed(() =>
  [turnoAberto.value?.answer ?? []].flat(),
);

const formatoData = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "long",
  timeStyle: "short",
});
// O backend envia UTC sem fuso.
const dataDaPartida = (partida) =>
  formatoData.format(new Date(`${partida.started_at}Z`));

function duracao(segundos) {
  const minutos = Math.floor(segundos / 60);
  return minutos ? `${minutos} min ${segundos % 60} s` : `${segundos} s`;
}

function vencedores({ winners }) {
  if (winners.length === 1) return `Equipe ${winners[0]} venceu`;
  return `Empate entre as equipes ${winners.join(", ")}`;
}

async function carregar({ continuar = false } = {}) {
  const pedido = ++pedidoLista;
  carregando.value = true;
  erro.value = "";
  try {
    const resultado = await listarPartidas({
      limite: POR_PAGINA,
      deslocamento: continuar ? partidas.value.length : 0,
    });
    if (pedido !== pedidoLista) return;
    partidas.value = continuar
      ? [...partidas.value, ...resultado.items]
      : resultado.items;
    total.value = resultado.total;
  } catch (falha) {
    if (pedido === pedidoLista) erro.value = falha.message;
  } finally {
    if (pedido === pedidoLista) carregando.value = false;
  }
}

async function abrirDetalhes(partida) {
  const pedido = ++pedidoDetalhes;
  erroDetalhes.value = "";
  try {
    const completa = await obterPartida(partida.id);
    if (pedido !== pedidoDetalhes || !props.open) return;
    pedidoQuestao++;
    vendoQuestao.value = false;
    questoesDosTurnos.clear();
    detalhes.value = completa;
    vendoDetalhes.value = true;
    erroQuestao.value = "";
  } catch (falha) {
    if (pedido === pedidoDetalhes) erroDetalhes.value = falha.message;
  }
}

async function abrirQuestao(turno) {
  const pedido = ++pedidoQuestao;
  const numero = turno.turn_number;
  erroQuestao.value = "";
  let consulta = questoesDosTurnos.get(numero);
  try {
    if (!consulta) {
      consulta = obterQuestaoDoTurno(detalhes.value.id, numero);
      questoesDosTurnos.set(numero, consulta);
    }
    const questao = await consulta;
    if (pedido !== pedidoQuestao || !vendoDetalhes.value) return;
    questaoDoTurno.value = { ...questao, minigame_name: turno.minigame_name };
    turnoAberto.value = turno;
    vendoQuestao.value = true;
  } catch (falha) {
    if (questoesDosTurnos.get(numero) === consulta) questoesDosTurnos.delete(numero);
    if (pedido === pedidoQuestao) erroQuestao.value = falha.message;
  }
}

function fecharDetalhes() {
  pedidoDetalhes++;
  pedidoQuestao++;
  vendoDetalhes.value = false;
  vendoQuestao.value = false;
  questoesDosTurnos.clear();
}

function pedirRemocao(partida) {
  pedidoDetalhes++;
  erroRemocao.value = "";
  partidaParaRemover.value = partida;
}

function cancelarRemocao() {
  if (!removendo.value) partidaParaRemover.value = null;
}

async function confirmarRemocao() {
  removendo.value = true;
  erroRemocao.value = "";
  try {
    await removerPartida(partidaParaRemover.value.id);
    partidaParaRemover.value = null;
    await carregar();
  } catch (falha) {
    erroRemocao.value = falha.message;
  } finally {
    removendo.value = false;
  }
}

watch(
  () => props.open,
  (aberto) => {
    if (aberto) {
      erroDetalhes.value = "";
      carregar();
    } else {
      pedidoLista++;
      fecharDetalhes();
      partidaParaRemover.value = null;
    }
  },
  { immediate: true },
);
</script>

<template>
  <PopupTemplate
    :open="open"
    title="Histórico de partidas"
    content-class="popup-conteudo-rolavel"
    @close="emit('close')"
  >
    <div class="popup-rolagem">
      <p v-if="erroDetalhes" class="historico-erro" role="alert">
        Não foi possível abrir a partida. {{ erroDetalhes }}
      </p>
      <article
        v-for="partida in partidas"
        :key="partida.id"
        class="historico-partida"
        :aria-label="`Partida de ${dataDaPartida(partida)}`"
      >
        <div class="historico-info">
          <h2>{{ dataDaPartida(partida) }}</h2>
          <p class="historico-detalhes">
            <span>{{ partida.mode_name }}</span>
            <span>{{ partida.status_name }}</span>
            <span v-if="partida.duration_seconds !== null">
              {{ duracao(partida.duration_seconds) }}
            </span>
          </p>
          <p v-if="partida.winners.length" class="historico-vencedora">
            <Trophy aria-hidden="true" /> {{ vencedores(partida) }}
          </p>
          <ul class="historico-placar">
            <li v-for="equipe in partida.teams" :key="equipe.id">
              Equipe {{ equipe.name }}: <b>{{ equipe.points }}</b>
            </li>
          </ul>
        </div>
        <div class="historico-acoes">
          <button
            class="historico-botao historico-ver"
            type="button"
            @click="abrirDetalhes(partida)"
          >
            <Eye aria-hidden="true" /> Ver detalhes
          </button>
          <button
            v-if="partida.status !== 'in_progress'"
            class="historico-botao historico-remover"
            type="button"
            @click="pedirRemocao(partida)"
          >
            <Trash2 aria-hidden="true" /> Remover
          </button>
        </div>
      </article>

      <div v-if="erro" class="historico-aviso" role="alert">
        <p>Não foi possível carregar o histórico. {{ erro }}</p>
        <button
          class="popup-acao popup-acao-cancelar"
          type="button"
          @click="carregar()"
        >
          Tentar novamente
        </button>
      </div>
      <p v-else-if="carregando" class="historico-aviso" role="status">
        Carregando...
      </p>
      <p v-else-if="!partidas.length" class="historico-aviso">
        Nenhuma partida registrada ainda.
      </p>
      <button
        v-else-if="partidas.length < total"
        class="popup-acao popup-acao-cancelar historico-mais"
        type="button"
        @click="carregar({ continuar: true })"
      >
        Carregar mais partidas
      </button>
    </div>
  </PopupTemplate>

  <PopupTemplate
    :open="vendoDetalhes"
    title="Detalhes da partida"
    content-class="popup-conteudo-rolavel"
    @close="fecharDetalhes"
  >
    <div v-if="detalhes" class="popup-rolagem" tabindex="0">
      <p>{{ dataDaPartida(detalhes) }} · {{ detalhes.status_name }}</p>
      <p v-if="erroQuestao" class="historico-erro" role="alert">
        Não foi possível abrir a questão. {{ erroQuestao }}
      </p>
      <table class="historico-tabela">
        <caption>Equipes</caption>
        <thead>
          <tr>
            <th scope="col">Colocação</th>
            <th scope="col">Equipe</th>
            <th scope="col">Pontos</th>
            <th scope="col">Vidas</th>
            <th scope="col">Melhor sequência</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="equipe in detalhes.teams" :key="equipe.id">
            <td>{{ equipe.placement ? `${equipe.placement}º` : "—" }}</td>
            <td>{{ equipe.name }}</td>
            <td>{{ equipe.points }}</td>
            <td>{{ equipe.eliminated ? "Eliminada" : (equipe.lives ?? "—") }}</td>
            <td>{{ equipe.best_streak }}</td>
          </tr>
        </tbody>
      </table>

      <table v-if="detalhes.turns.length" class="historico-tabela">
        <caption>Turnos</caption>
        <thead>
          <tr>
            <th scope="col">Rodada</th>
            <th scope="col">Equipe</th>
            <th scope="col">Minigame</th>
            <th scope="col">Resultado</th>
            <th scope="col">Pontos</th>
            <th scope="col">Questão</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="turno in detalhes.turns" :key="turno.turn_number">
            <td>{{ turno.round }}</td>
            <td>{{ turno.team }}</td>
            <td>{{ turno.minigame_name }}</td>
            <td :class="`historico-${turno.result}`">{{ turno.result_name }}</td>
            <td>{{ turno.points }}</td>
            <td>
              <button
                v-if="turno.question"
                class="historico-questao"
                type="button"
                :aria-label="`Ver a questão do turno ${turno.turn_number}`"
                @click="abrirQuestao(turno)"
              >
                <Eye aria-hidden="true" /> Ver
              </button>
              <template v-else>—</template>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="historico-aviso">Nenhum turno registrado.</p>
    </div>
  </PopupTemplate>

  <QuestionPreviewModal
    :open="vendoQuestao"
    :questao="questaoDoTurno"
    :resposta="respostaDoTurno"
    @close="vendoQuestao = false"
  />

  <PopupTemplate
    :open="partidaParaRemover !== null"
    title="Remover esta partida do histórico?"
    description="A remoção é definitiva."
    :show-close="false"
    size="confirm"
    @close="cancelarRemocao"
  >
    <p v-if="erroRemocao" class="historico-erro" role="alert">
      {{ erroRemocao }}
    </p>
    <div class="popup-acoes">
      <button
        class="popup-acao popup-acao-cancelar"
        type="button"
        :disabled="removendo"
        @click="cancelarRemocao"
      >
        Cancelar
      </button>
      <button
        class="popup-acao historico-confirmar"
        type="button"
        :disabled="removendo"
        @click="confirmarRemocao"
      >
        {{ removendo ? "Removendo..." : "Remover" }}
      </button>
    </div>
  </PopupTemplate>
</template>

<style scoped>
.historico-partida {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 18px;
  padding: 16px 20px;
  border: 2px solid #c4ccc7;
  border-left: 8px solid var(--cor-principal);
  border-radius: 16px;
}

.historico-info,
.historico-acoes {
  display: grid;
  gap: 8px;
}

.historico-info h2 {
  color: var(--cor-texto);
  font-size: 1.2rem;
}

.historico-detalhes,
.historico-placar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
  margin: 0;
  padding: 0;
  color: var(--cor-texto-secundario);
  list-style: none;
}

.historico-vencedora {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--cor-principal) !important;
  font-weight: 800;
}

.historico-botao,
.historico-questao {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 18px;
  border: 3px solid var(--cor-principal);
  border-radius: 999px;
  color: var(--cor-principal);
  background: var(--cor-superficie);
  font: 800 1rem var(--fonte);
  cursor: pointer;
}

.historico-questao {
  min-height: 36px;
  border-width: 2px;
}

.historico-ver:hover,
.historico-ver:focus-visible,
.historico-questao:hover,
.historico-questao:focus-visible {
  background: color-mix(in srgb, var(--cor-principal) 8%, transparent);
}

.historico-remover {
  border-color: #d11a1a;
  color: #d11a1a;
}

.historico-remover:hover,
.historico-remover:focus-visible {
  background: rgba(209, 26, 26, 0.08);
}

.historico-confirmar {
  border-color: #d11a1a;
  color: var(--cor-texto-claro);
  background: #d11a1a;
}

.popup-acao:disabled {
  opacity: 0.6;
  cursor: wait;
}

.historico-tabela {
  width: 100%;
  border-collapse: collapse;
  color: var(--cor-texto);
}

.historico-tabela caption {
  padding: 8px 0;
  color: var(--cor-principal);
  font-size: 1.2rem;
  font-weight: 800;
  text-align: left;
}

.historico-tabela th,
.historico-tabela td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--cor-linha);
  text-align: left;
}

.historico-correct {
  color: var(--cor-principal);
  font-weight: 800;
}

.historico-wrong,
.historico-timeout,
.historico-erro {
  color: #d11a1a !important;
  font-weight: 800;
}

.historico-aviso {
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 12px;
  text-align: center;
}

.historico-mais {
  justify-self: center;
  padding: 0 22px;
}
</style>
