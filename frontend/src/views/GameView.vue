<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import { Gauge, Heart, LayoutTemplate, ListOrdered, Repeat2, SlidersHorizontal, Sparkles, Timer } from '@lucide/vue';
import { useRouter } from 'vue-router';
import ControleDeslizante from '../components/ControleDeslizante.vue';
import MatchSetupHeader from '../components/MatchSetupHeader.vue';
import OpcoesSegmentadas from '../components/OpcoesSegmentadas.vue';
import TeamLives from '../components/TeamLives.vue';
import { tocarClique } from '../services/audio';
import { DIFICULDADES, DISTRIBUICOES_DIFICULDADE, PADRAO, PERSONALIZADO, PREDEFINICOES } from '../services/configuracaoPartida';
import { GAME_TRANSITION, initializeTransition } from '../services/transition';

const router = useRouter();
const rascunho = router.options.history.state.configuracaoPartida;
const configuracao = ref({ ...(rascunho?.configuracao ?? PADRAO) });
const predefinicao = ref(rascunho?.predefinicao ?? 'padrao');
const tempoPersonalizado = ref(rascunho?.tempoPersonalizado ?? false);
const acertosPersonalizados = ref(rascunho?.acertosPersonalizados ?? false);
const navegando = ref(false);
const erroNavegacao = ref('');
let transicao;

const predefinicoes = [
  { value: 'padrao', name: 'Padrão', cor: 'var(--cor-azul-petroleo)' },
  { value: 'iniciante', name: 'Iniciante', cor: 'var(--cor-liquido-claro)', corTexto: 'var(--cor-texto)' },
  { value: 'desafiador', name: 'Desafiador', cor: 'var(--cor-vermelho-escuro)' },
  { value: PERSONALIZADO, name: 'Personalizado', cor: 'var(--cor-principal)' },
];
const personalizar = { value: PERSONALIZADO, name: 'Personalizado' };
const tempos = [15, 20, 30].map((value) => ({ value, name: `${value} segundos` })).concat(personalizar);
const acertos = [5, 10, 15].map((value) => ({ value, name: `${value} acertos` })).concat(personalizar);
const vidas = [1, 3, 5].map((value) => ({ value, name: `${value} ${value === 1 ? 'vida' : 'vidas'}` }));
const ativacao = [
  { value: true, name: 'Ativada' },
  { value: false, name: 'Desativada' },
];
const desafio = [
  { value: true, name: 'Ativado' },
  { value: false, name: 'Desativado' },
];
const ordens = [
  { value: false, name: 'Sequencial' },
  { value: true, name: 'Aleatória' },
];
const repeticoes = [
  { value: false, name: 'Não repetir' },
  { value: true, name: 'Permitir repetição' },
];

const ajudaPredefinicao = {
  padrao: 'Aplica as mesmas regras da partida rápida, com dificuldade Média, 20 segundos por questão e 3 vidas por equipe.',
  iniciante: 'Aplica dificuldade Fácil, 30 segundos e 5 vidas. Permite repetir questões e desativa o Desafio supremo.',
  desafiador: 'Aplica dificuldade Difícil, 15 segundos com redução por sequência e 1 vida. A ordem das equipes é aleatória e o Desafio supremo exige 5 acertos seguidos.',
  [PERSONALIZADO]: 'Mantém os ajustes escolhidos manualmente. Ao selecionar outra predefinição, todos os valores passam a seguir as regras dela.',
};

const ajuda = computed(() => {
  const regras = configuracao.value;
  const [faceis, medias, dificeis] = DISTRIBUICOES_DIFICULDADE[regras.dificuldade];
  const vidasIniciais = regras.vidas === 1 ? '1 vida' : `${regras.vidas} vidas`;
  const tempo = `Cada equipe começa com ${regras.tempo} segundos por questão.`;
  const acertos = `A equipe precisa de ${regras.acertosDesafio} acertos seguidos para desbloquear a questão especial.`;
  return {
    predefinicao: ajudaPredefinicao[predefinicao.value],
    dificuldade: `Ao longo da partida, o sorteio busca ${faceis}% de questões fáceis, ${medias}% de médias e ${dificeis}% de difíceis para cada equipe. A distribuição se ajusta aos níveis disponíveis no minigame.`,
    tempo: tempoPersonalizado.value ? `${tempo} Use o controle para escolher entre 10 e 60 segundos.` : tempo,
    reducao: regras.reduzirTempo
      ? 'O tempo diminui a cada acerto seguido da equipe, até a metade do tempo inicial, arredondada para cima. Errar ou deixar o tempo acabar restaura o tempo inicial.'
      : `Todas as questões têm ${regras.tempo} segundos, mesmo após acertos seguidos.`,
    vidas: `Cada equipe começa com ${vidasIniciais}. Erros e tempo esgotado custam uma vida. Ao chegar a zero, a equipe é eliminada e conserva seus pontos.`,
    desafio: regras.desafioSupremo
      ? `Após ${regras.acertosDesafio} acertos seguidos, a equipe recebe uma questão especial. Se acertá-la, vence a partida.`
      : 'A partida segue com as questões regulares, sem uma questão especial por sequência de acertos.',
    acertos: acertosPersonalizados.value ? `${acertos} Use o controle para escolher entre 5 e 15 acertos.` : acertos,
    ordem: regras.ordemAleatoria
      ? 'A cada turno, o jogo sorteia entre as equipes ativas que ainda não jogaram nesta rodada. A última equipe da rodada anterior entra no sorteio a partir do segundo turno da nova rodada.'
      : 'A primeira equipe é sorteada. Depois, o jogo segue a ordem fixa das equipes e pula as eliminadas.',
    repeticao: regras.repetirQuestoes
      ? 'Uma equipe pode receber uma questão que já respondeu nesta partida, mesmo quando há questões inéditas disponíveis.'
      : 'Cada equipe recebe questões que ainda não respondeu sempre que houver opções inéditas. Quando elas acabam, o jogo permite repetir.',
  };
});

onMounted(() => {
  transicao = initializeTransition(GAME_TRANSITION);
});

function selecionarPredefinicao(valor) {
  void tocarClique();
  predefinicao.value = valor;
  if (valor === PERSONALIZADO) return;
  configuracao.value = { ...PREDEFINICOES[valor] };
  tempoPersonalizado.value = false;
  acertosPersonalizados.value = false;
}

function atualizar(campo, valor) {
  configuracao.value[campo] = valor;
  predefinicao.value = PERSONALIZADO;
}

function atualizarOpcao(campo, valor) {
  void tocarClique();
  atualizar(campo, valor);
}

function selecionarValor(campo, modo, valor) {
  modo.value = valor === PERSONALIZADO;
  atualizarOpcao(campo, modo.value ? configuracao.value[campo] : valor);
}

function atualizarDegrade(evento) {
  const area = evento.currentTarget;
  area.style.setProperty('--rolagem-superior', `${Math.max(0, area.scrollTop)}px`);
}

async function navegar(path) {
  if (navegando.value) return;
  navegando.value = true;
  erroNavegacao.value = '';
  void tocarClique();
  try {
    await transicao?.cover();
    const destino = { path };
    if (path === '/game/teams') {
      destino.state = {
        configuracaoPartida: {
          configuracao: { ...configuracao.value },
          predefinicao: predefinicao.value,
          tempoPersonalizado: tempoPersonalizado.value,
          acertosPersonalizados: acertosPersonalizados.value,
        },
      };
      await router.replace({ path: '/game', state: destino.state, force: true });
    }
    await router.push(destino);
    await nextTick();
  } catch (erro) {
    console.error(erro);
    erroNavegacao.value = 'Não foi possível avançar. Tente novamente.';
  } finally {
    await transicao?.reveal();
    navegando.value = false;
  }
}

const selecionarTempo = (valor) => selecionarValor('tempo', tempoPersonalizado, valor);
const selecionarAcertos = (valor) => selecionarValor('acertosDesafio', acertosPersonalizados, valor);
</script>

<template>
  <main class="configurar-partida">
    <MatchSetupHeader titulo="Configurar partida" :icone="SlidersHorizontal" voltar-para="Voltar ao menu" @voltar="navegar('/menu')" />

    <div class="configuracoes" @scroll.passive="atualizarDegrade">
      <OpcoesSegmentadas :model-value="predefinicao" rotulo="Predefinições" :icone="LayoutTemplate" :ajuda="ajuda.predefinicao" :opcoes="predefinicoes" @update:model-value="selecionarPredefinicao" />
      <OpcoesSegmentadas :model-value="configuracao.dificuldade" rotulo="Dificuldade" :icone="Gauge" :ajuda="ajuda.dificuldade" :opcoes="DIFICULDADES" @update:model-value="atualizarOpcao('dificuldade', $event)" />

      <section class="configuracao-grupo" aria-labelledby="cronometro">
        <h2 id="cronometro"><Timer aria-hidden="true" /> Cronômetro</h2>
        <OpcoesSegmentadas :model-value="tempoPersonalizado ? PERSONALIZADO : configuracao.tempo" rotulo="Tempo por questão" :ajuda="ajuda.tempo" :opcoes="tempos" @update:model-value="selecionarTempo" />
        <ControleDeslizante v-if="tempoPersonalizado" :model-value="configuracao.tempo" rotulo="Tempo personalizado" unidade="segundos" :minimo="10" :maximo="60" @update:model-value="atualizar('tempo', $event)" />
        <OpcoesSegmentadas :model-value="configuracao.reduzirTempo" rotulo="Redução por sequência" :ajuda="ajuda.reducao" :opcoes="ativacao" @update:model-value="atualizarOpcao('reduzirTempo', $event)" />
      </section>

      <OpcoesSegmentadas :model-value="configuracao.vidas" rotulo="Vidas iniciais" :icone="Heart" :ajuda="ajuda.vidas" :opcoes="vidas" @update:model-value="atualizarOpcao('vidas', $event)">
        <template #default="{ item }">
          <span class="sr-only">{{ item.name }}</span>
          <TeamLives estaticas :vidas="item.value" aria-hidden="true" />
        </template>
      </OpcoesSegmentadas>

      <section class="configuracao-grupo" aria-labelledby="regras-especiais">
        <h2 id="regras-especiais"><Sparkles aria-hidden="true" /> Regras especiais</h2>
        <OpcoesSegmentadas :model-value="configuracao.desafioSupremo" rotulo="Desafio supremo" :ajuda="ajuda.desafio" :opcoes="desafio" @update:model-value="atualizarOpcao('desafioSupremo', $event)" />
        <template v-if="configuracao.desafioSupremo">
          <OpcoesSegmentadas :model-value="acertosPersonalizados ? PERSONALIZADO : configuracao.acertosDesafio" rotulo="Acertos para desbloquear" :ajuda="ajuda.acertos" :opcoes="acertos" @update:model-value="selecionarAcertos" />
          <ControleDeslizante v-if="acertosPersonalizados" :model-value="configuracao.acertosDesafio" rotulo="Acertos personalizados" unidade="acertos" :minimo="5" :maximo="15" @update:model-value="atualizar('acertosDesafio', $event)" />
        </template>
      </section>

      <OpcoesSegmentadas :model-value="configuracao.ordemAleatoria" rotulo="Ordem das equipes" :icone="ListOrdered" :ajuda="ajuda.ordem" :opcoes="ordens" @update:model-value="atualizarOpcao('ordemAleatoria', $event)" />
      <OpcoesSegmentadas :model-value="configuracao.repetirQuestoes" rotulo="Repetição de questões" :icone="Repeat2" :ajuda="ajuda.repeticao" :opcoes="repeticoes" @update:model-value="atualizarOpcao('repetirQuestoes', $event)" />
    </div>

    <footer>
      <p v-if="erroNavegacao" class="configuracao-erro" role="alert">{{ erroNavegacao }}</p>
      <button class="btn" type="button" :disabled="navegando" @click="navegar('/game/teams')">Prosseguir</button>
    </footer>
  </main>
</template>

<style scoped>
.configurar-partida {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  gap: clamp(14px, 2.7vh, 24px);
  height: 100%;
  padding: clamp(14px, 2.3vw, 32px);
  container: partida / inline-size;
  color: var(--cor-principal-escura);
}
.configuracoes {
  --altura-degrade: 24px;
  display: grid;
  align-content: start;
  gap: 24px;
  width: min(100%, 880px);
  margin-inline: auto;
  padding: 4px 8px calc(var(--altura-degrade) + 4px);
  overflow-y: auto;
  scroll-padding-block: var(--altura-degrade);
  mask-image: linear-gradient(
    to bottom,
    transparent,
    #000 min(var(--rolagem-superior, 0px), var(--altura-degrade)),
    #000 calc(100% - var(--altura-degrade)),
    transparent
  );
}
.configuracao-grupo {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.configuracao-grupo h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: calc(1.25rem * var(--escala-legibilidade));
}
.configuracao-grupo h2 svg { width: 1.15em; height: 1.15em; flex: none; }
.configuracoes :deep(.opcao) { font-size: calc(1.2rem * var(--escala-legibilidade)); }
.configuracoes :deep(.campo-rotulo) {
  float: none;
  margin-bottom: 6px;
}
.configuracoes :deep(.equipe-vidas) { color: inherit; }
footer { text-align: center; }
.configuracao-erro { color: var(--cor-vermelho-escuro); margin-bottom: 8px; }
footer .btn {
  width: min(100%, 460px);
  border-radius: 18px;
  font-size: clamp(1.45rem, 3.4cqw, 2.7rem);
  text-transform: uppercase;
}
@container partida (max-width: 650px) {
  .configuracoes { --largura-opcao: 0; }
  .configuracoes :deep(.opcao) { padding-inline: 8px; font-size: calc(1rem * var(--escala-legibilidade)); }
}
</style>
