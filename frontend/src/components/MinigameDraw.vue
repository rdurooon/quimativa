<script setup>
import { reduzirMovimento } from '../services/preferencias';
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { CircleHelp, Flame, FlaskConical, GitCompareArrows, Heart, Layers, ListOrdered, ScanSearch, Trophy, UsersRound } from '@lucide/vue';
import TeamLives from './TeamLives.vue';
import TeamRoster from './TeamRoster.vue';
import TutorialSpotlight from './TutorialSpotlight.vue';
import { MINIGAMES } from '../services/partidaRapida';
import { tocar, tocarClique } from '../services/audio';
import { sortearEmEtapas } from '../services/sorteioEmEtapas';

const props = defineProps({
  equipes: { type: Array, required: true },
  equipeAtiva: { type: String, required: true },
  equipeAnterior: { type: String, default: null },
  ordemAleatoria: Boolean,
  minigame: { type: String, default: null },
  ativo: { type: Boolean, default: false },
  tutorial: Boolean,
});
const emit = defineEmits(['selecionado', 'voltar', 'tutorial-concluido', 'sair-tutorial']);

const logo = new URL('../../assets/quimativa-logo.png', import.meta.url).href;
const icones = [FlaskConical, GitCompareArrows, Layers, ScanSearch, CircleHelp, ListOrdered];
const minigames = MINIGAMES.map(([id, nome], indice) => ({ id, nome, icone: icones[indice] }));
const instrucoes = {
  identification: 'Identifique a função orgânica presente na molécula.',
  find_difference: 'Encontre a molécula que foge ao padrão das demais.',
  card_association: 'Selecione as duas cartas que formam o par pedido.',
  molecular_analysis: 'Analise a estrutura da molécula e escolha a afirmação correta.',
  function_molecule: 'Escolha a molécula que apresenta a função indicada.',
  function_order: 'Coloque as moléculas na ordem pedida pelo enunciado.',
};
const cartoes = ref(null);
const roleta = ref(null);
const etapaTutorial = ref('equipes');
const passosTutorial = {
  equipes: { titulo: 'Cartões das equipes', progresso: 76, acao: 'Ver o placar' },
  placar: { titulo: 'Pontuação e sequência', progresso: 80, acao: 'Conhecer os minigames' },
  minigames: { titulo: 'Sorteio de minigames', progresso: 84, acao: 'Sortear minigame' },
};
const passoTutorial = computed(() => passosTutorial[etapaTutorial.value]);
const alvoTutorial = computed(() => {
  if (etapaTutorial.value === 'equipes') return cartoes.value;
  if (etapaTutorial.value === 'placar') return cartoes.value?.querySelector('.minigame-equipe-ativa .minigame-placar');
  return roleta.value;
});
const temTroca = Boolean(props.equipeAnterior && props.equipeAnterior !== props.equipeAtiva);
const faseTroca = ref(temTroca ? 'aguardando' : '');
const destaqueTemporario = ref(props.equipeAnterior);
const equipeConfirmada = computed(() => {
  if (faseTroca.value === 'sorteio') return null;
  return ['aguardando', 'saida'].includes(faseTroca.value) ? props.equipeAnterior : props.equipeAtiva;
});
const sorteioAtivo = computed(() => props.ativo && !props.tutorial && !faseTroca.value);
const duracaoFade = 280;
const intervalosEquipe = [90, 100, 130, 180, 330];

watch(() => props.ativo, (ativo, _, limpar) => {
  if (!ativo || !faseTroca.value) return;
  if (reduzirMovimento()) {
    faseTroca.value = '';
    return;
  }

  let espera;
  let pararSorteio;
  const concluir = () => { faseTroca.value = ''; };
  limpar(() => {
    window.clearTimeout(espera);
    pararSorteio?.();
  });
  if (!props.ordemAleatoria) {
    faseTroca.value = 'saida';
    espera = window.setTimeout(() => {
      faseTroca.value = 'entrada';
      espera = window.setTimeout(concluir, duracaoFade);
    }, duracaoFade);
    return;
  }

  faseTroca.value = 'sorteio';
  const ativas = props.equipes.filter(({ vidas }) => vidas > 0);
  pararSorteio = sortearEmEtapas(intervalosEquipe.length, (passo) => {
    let proximoDestaque = props.equipeAtiva;
    if (passo < intervalosEquipe.length - 1) {
      const candidatas = ativas.filter(({ letra }) => letra !== destaqueTemporario.value);
      proximoDestaque = candidatas[Math.floor(Math.random() * candidatas.length)]?.letra ?? proximoDestaque;
    }
    if (destaqueTemporario.value !== proximoDestaque) tocar('roleta-equipe');
    destaqueTemporario.value = proximoDestaque;
  }, () => {
    faseTroca.value = 'revelada';
    tocar('equipe-revelada');
    espera = window.setTimeout(concluir, duracaoFade);
  }, intervalosEquipe);
}, { immediate: true });

function avancarTutorial() {
  void tocarClique();
  if (etapaTutorial.value === 'equipes') etapaTutorial.value = 'placar';
  else if (etapaTutorial.value === 'placar') etapaTutorial.value = 'minigames';
  else emit('tutorial-concluido');
}

const quantidade = minigames.length;
const indiceFinal = 4 * quantidade + (props.minigame
  ? minigames.findIndex(({ id }) => id === props.minigame)
  : Math.floor(Math.random() * quantidade));
const simularDeslize = Math.random() < 0.18;
const faixa = Array.from({ length: indiceFinal + 4 }, (_, indice) => minigames[indice % quantidade]);
const escolhido = faixa[indiceFinal];
const concluido = ref(false);
const movimentoReduzido = ref(false);
const etapa = ref(null);
const faixaAnimada = ref(null);
let quadro;
let indiceApontado;
let pararEtapas;

watch(sorteioAtivo, (ativo) => {
  pararAcompanhamento();
  pararEtapas?.();
  if (!ativo || concluido.value) return;
  movimentoReduzido.value = reduzirMovimento();
  if (movimentoReduzido.value) {
    pararEtapas = sortearEmEtapas(indiceFinal, (indice) => {
      if (etapa.value !== null) tocar('roleta-minigame');
      etapa.value = indice;
    }, concluirSorteio);
  }
}, { immediate: true });

function acompanharFaixa() {
  if (!sorteioAtivo.value || concluido.value || !faixaAnimada.value) return;

  const { width, transform } = window.getComputedStyle(faixaAnimada.value);
  const largura = Number.parseFloat(width);
  if (largura > 0 && transform.startsWith('matrix(')) {
    const deslocamento = Number(transform.slice(7, -1).split(',')[4]);
    // A translação avança exatamente um passo por item na faixa.
    const indice = Math.round(-deslocamento * faixa.length / largura);
    if (indiceApontado !== undefined && indice !== indiceApontado) tocar('roleta-minigame');
    indiceApontado = indice;
  }
  quadro = window.requestAnimationFrame(acompanharFaixa);
}

function iniciarAcompanhamento() {
  window.cancelAnimationFrame(quadro);
  indiceApontado = 2;
  acompanharFaixa();
}

function pararAcompanhamento() {
  window.cancelAnimationFrame(quadro);
}

function concluirSorteio() {
  if (!sorteioAtivo.value || concluido.value) return;
  pararAcompanhamento();
  concluido.value = true;
  tocar('minigame-revelado');
  emit('selecionado', escolhido.id);
}

onBeforeUnmount(() => {
  pararAcompanhamento();
  pararEtapas?.();
});
</script>

<template>
  <main class="minigame-sorteio">
    <img :src="logo" class="minigame-logo" alt="" />
    <section ref="cartoes" class="minigame-equipes" :style="{ '--equipes': equipes.length, '--fade-equipe': `${duracaoFade}ms` }" aria-label="Equipes da partida">
      <article
        v-for="equipe in equipes"
        :key="equipe.letra"
        class="minigame-equipe"
        :class="{
          'minigame-equipe-ativa': equipe.vidas > 0 && equipe.letra === equipeConfirmada,
          'minigame-equipe-eliminada': equipe.vidas === 0,
          'minigame-equipe-saindo': faseTroca === 'saida' && equipe.letra === equipeAnterior,
          'minigame-equipe-entrando': faseTroca === 'entrada' && equipe.letra === equipeAtiva,
          'minigame-equipe-apontada': faseTroca === 'sorteio' && equipe.letra === destaqueTemporario,
        }"
        :aria-label="`Equipe ${equipe.letra}`"
      >
        <UsersRound class="minigame-equipe-icone" aria-hidden="true" />
        <h2>Equipe {{ equipe.letra }}</h2>
        <div class="minigame-equipe-status">
          <TeamLives :vidas="equipe.vidas" />
          <span v-if="equipe.vidas === 0" class="minigame-turno">Eliminada</span>
          <span v-else-if="equipe.letra === equipeConfirmada" class="minigame-turno">Equipe da vez</span>
          <span v-else class="minigame-turno minigame-turno-reserva" aria-hidden="true">Equipe da vez</span>
        </div>
        <p class="minigame-alunos">Alunos</p>
        <TeamRoster class="minigame-alunos-lista" :alunos="equipe.alunos" :equipe="equipe.letra" />
        <dl class="minigame-placar">
          <div class="minigame-pontos">
            <dt><Trophy aria-hidden="true" /> Pontuação</dt>
            <dd>{{ equipe.pontos }}</dd>
          </div>
          <div class="minigame-sequencia">
            <dt><Flame aria-hidden="true" /> Sequência</dt>
            <dd>{{ equipe.sequencia }}</dd>
          </div>
        </dl>
      </article>
    </section>

    <h1>{{ faseTroca ? (ordemAleatoria ? 'Sorteio da próxima equipe' : 'Troca de equipe')
      : tutorial ? 'Sorteio de minigames' : concluido ? 'Minigame selecionado' : 'Selecionando minigame…' }}</h1>
    <p class="sr-only" role="status">{{ equipeConfirmada === equipeAtiva ? `Equipe ${equipeAtiva} vai responder` : '' }}</p>

    <div ref="roleta" class="minigame-roleta" :class="{ 'minigame-roleta-concluida': concluido }">
      <div class="minigame-janela" aria-hidden="true">
        <div
          ref="faixaAnimada"
          class="minigame-faixa"
          :class="{
            'minigame-faixa-girando': sorteioAtivo && !concluido && !movimentoReduzido,
            'minigame-faixa-deslize': simularDeslize,
            'minigame-faixa-parada': concluido,
          }"
          :style="{
            width: `calc(${faixa.length} * var(--passo))`,
            '--inicio': `${-200 / faixa.length}%`,
            '--quase': `${-100 * (indiceFinal - 1) / faixa.length}%`,
            '--fim': `${-100 * indiceFinal / faixa.length}%`,
            transform: concluido ? 'translateX(var(--fim))' : etapa !== null ? `translateX(${-100 * etapa / faixa.length}%)` : undefined,
          }"
          @animationstart.self="iniciarAcompanhamento"
          @animationend.self="concluirSorteio"
          @animationcancel.self="pararAcompanhamento"
        >
          <div
            v-for="(minigame, indice) in faixa"
            :key="indice"
            class="minigame-item"
            :class="{ 'minigame-sorteado': concluido ? indice === indiceFinal : indice === etapa }"
          >
            <component :is="minigame.icone" aria-hidden="true" />
            <span>{{ minigame.nome }}</span>
          </div>
        </div>
      </div>
      <div class="minigame-marcador" aria-hidden="true"></div>
      <p class="sr-only" role="status">{{ concluido ? escolhido.nome : '' }}</p>
    </div>

    <footer v-if="concluido && !minigame" class="minigame-rodape">
      <button class="minigame-voltar" type="button" @click="$emit('voltar')">
        Voltar à inscrição
      </button>
    </footer>

    <TutorialSpotlight
      v-if="tutorial && ativo"
      :alvo="alvoTutorial"
      :titulo="passoTutorial.titulo"
      :progresso="passoTutorial.progresso"
      :acao="passoTutorial.acao"
      :largo="etapaTutorial === 'minigames'"
      focar-popup
      @avancar="avancarTutorial"
      @fechar="emit('sair-tutorial')"
    >
      <ul v-if="etapaTutorial === 'equipes'" class="minigame-tutorial-lista">
        <li><UsersRound aria-hidden="true" /><p>Veja os alunos de cada equipe e o selo <strong>Equipe da vez</strong>.</p></li>
        <li><Heart aria-hidden="true" /><p>Os corações mostram as vidas restantes.</p></li>
      </ul>
      <ul v-else-if="etapaTutorial === 'placar'" class="minigame-tutorial-lista">
        <li><Trophy aria-hidden="true" /><p><strong>Pontuação.</strong> Aumenta a cada acerto.</p></li>
        <li><Flame aria-hidden="true" /><p><strong>Sequência.</strong> Conta os acertos seguidos e zera quando a equipe erra ou fica sem tempo.</p></li>
      </ul>
      <template v-else>
        <p>O item que parar no marcador será o minigame da vez.</p>
        <ul class="minigame-tutorial-lista minigame-tutorial-catalogo">
          <li v-for="jogo in minigames" :key="jogo.id">
            <component :is="jogo.icone" aria-hidden="true" />
            <p><strong>{{ jogo.nome }}</strong><br />{{ instrucoes[jogo.id] }}</p>
          </li>
        </ul>
      </template>
    </TutorialSpotlight>
  </main>
</template>

<style scoped>
.minigame-sorteio {
  position: relative;
  display: grid;
  grid-template-rows: minmax(min-content, 1fr) auto auto;
  justify-items: center;
  height: 100%;
  overflow-y: auto;
  gap: clamp(8px, 1.6cqh, 18px);
  padding: clamp(12px, 2.5cqh, 30px) clamp(14px, 3cqw, 40px) clamp(12px, 2.5cqh, 30px);
  color: var(--cor-principal-escura);
  background: radial-gradient(ellipse at 50% 90%, var(--cor-estado-suave), transparent 65%);
}
.minigame-logo {
  position: absolute;
  top: clamp(18px, 4cqh, 46px);
  left: clamp(14px, 3cqw, 40px);
  width: clamp(42px, 6cqw, 74px);
  opacity: .25;
}
.minigame-equipes {
  display: grid;
  grid-template-columns: repeat(var(--equipes), minmax(0, 1fr));
  gap: clamp(10px, 1.4cqw, 18px);
  width: min(calc(var(--equipes) * 260px), 100% - 100px);
  margin: 0 auto;
  align-self: center;
  min-height: min(53cqh, 390px);
}
.minigame-equipe {
  position: relative;
  isolation: isolate;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  min-height: 0;
  min-width: 0;
  overflow-wrap: anywhere;
  container-type: inline-size;
  font-size: calc(.9rem * var(--escala-legibilidade));
  padding: clamp(8px, 1.5cqh, 18px) clamp(8px, 1.2cqw, 16px);
  border: 3px solid var(--cor-principal);
  border-radius: 24px;
  background: var(--cor-superficie);
}
.minigame-equipe::before {
  position: absolute;
  z-index: -1;
  inset: 0;
  border-radius: inherit;
  content: '';
  pointer-events: none;
  opacity: 0;
}
.minigame-equipe-ativa::before,
.minigame-equipe-saindo::before {
  opacity: 1;
  background: linear-gradient(var(--cor-estado-suave), transparent 55%);
  box-shadow: 0 0 0 3px var(--cor-realce), 0 0 16px color-mix(in srgb, var(--cor-principal) 32%, transparent);
}
.minigame-equipe-apontada::before {
  opacity: 1;
  background: var(--cor-estado-suave);
  box-shadow: 0 0 0 3px var(--cor-realce);
}
.minigame-equipe-saindo::before,
.minigame-equipe-saindo .minigame-turno:not(.minigame-turno-reserva) {
  animation: destaque-equipe-sair var(--fade-equipe) ease-out both;
}
.minigame-equipe-entrando::before,
.minigame-equipe-entrando .minigame-turno {
  animation: destaque-equipe-sair var(--fade-equipe) ease-out reverse both;
}
@keyframes destaque-equipe-sair {
  from { opacity: 1; }
  to { opacity: 0; }
}
.minigame-turno {
  border-radius: 999px;
  padding: 3px 11px;
  background: var(--cor-principal-escura);
  color: var(--cor-texto-claro);
  font-size: calc(clamp(.7rem, 1.15cqw, .9rem) * var(--escala-legibilidade));
  font-weight: 700;
  line-height: 1.15;
  text-align: center;
}
.minigame-turno-reserva { visibility: hidden; }
.minigame-equipe-icone {
  width: clamp(38px, 7cqh, 72px);
  height: clamp(38px, 7cqh, 72px);
  max-width: 100%;
  flex-shrink: 0;
  color: var(--cor-principal);
}
.minigame-equipe h2 { font-size: calc(clamp(1rem, 2cqw, 1.5rem) * var(--escala-legibilidade)); }
.minigame-alunos { font-size: calc(1rem * var(--escala-legibilidade)); font-weight: 700; }
.minigame-equipe-status {
  display: grid;
  justify-items: center;
  gap: 3px 8px;
  grid-template-rows: calc(clamp(17px, 1.8cqw, 24px) * var(--escala-legibilidade)) auto;
  width: 100%;
}
.minigame-equipe-status :deep(.equipe-vidas) { align-self: center; flex-wrap: nowrap; }
.minigame-equipe-status :deep(.equipe-vidas svg) { min-width: 0; }
.minigame-equipe-eliminada {
  border-color: #8a908d;
  background: #ebedec;
  color: #3c4340;
}
.minigame-equipe-eliminada .minigame-equipe-icone,
.minigame-equipe-eliminada .minigame-alunos-lista { color: #4f5753; }
.minigame-equipe-eliminada .minigame-turno { background: #59615d; color: white; }
.minigame-equipe-eliminada .minigame-placar > div { background: #dce0de; color: inherit; }
.minigame-alunos-lista {
  flex: 1 0 auto;
  min-height: 2.6em;
  height: clamp(2.6em, 9cqh, 74px);
  color: var(--cor-texto-secundario);
  font-size: calc(1rem * var(--escala-legibilidade));
}
.minigame-placar {
  width: 100%;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  margin-top: 6px;
  text-align: center;
}
.minigame-placar > div {
  min-width: 0;
  padding: 7px 2px;
  border-radius: 12px;
}
.minigame-pontos { background: var(--cor-estado-suave); color: var(--cor-estado-texto); }
.minigame-sequencia { background: var(--cor-sequencia-fundo); color: var(--cor-sequencia-texto); }
.minigame-placar dt {
  display: grid;
  justify-items: center;
  gap: 3px;
  font-size: 1em;
  font-weight: 700;
  line-height: 1.15;
}
.minigame-placar dt svg { width: 1.25em; height: 1.25em; }
.minigame-placar dd {
  margin: 0;
  font-size: calc(clamp(1.45rem, 3.4cqw, 2.65rem) * var(--escala-legibilidade));
  line-height: 1.2;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.minigame-sorteio h1 {
  font-size: calc(clamp(1.4rem, 3.3cqw, 2.35rem) * var(--escala-legibilidade));
  text-align: center;
}

.minigame-roleta {
  --largura-item: clamp(150px, 22cqw, 265px);
  --distancia: 14px;
  --passo: calc(var(--largura-item) + var(--distancia));
  position: relative;
  width: min(100%, 1080px);
  height: calc(clamp(100px, 16cqh, 124px) * var(--escala-legibilidade));
}
.minigame-janela {
  position: absolute;
  inset: 0;
  overflow: hidden;
  mask-image: linear-gradient(to right, transparent, #000 28%, #000 72%, transparent);
}
.minigame-faixa {
  position: absolute;
  left: calc(50% - var(--largura-item) / 2);
  height: 100%;
  display: flex;
  align-items: stretch;
  gap: var(--distancia);
  transform: translateX(var(--inicio));
}
.minigame-faixa-girando { animation: sortear-minigame 5s cubic-bezier(.12, .65, .16, 1) both; }
.minigame-faixa-girando.minigame-faixa-deslize { animation-name: deslizar-minigame; }
@keyframes sortear-minigame {
  from { transform: translateX(var(--inicio)); }
  to { transform: translateX(var(--fim)); }
}
@keyframes deslizar-minigame {
  0% { transform: translateX(var(--inicio)); }
  81%, 87% { transform: translateX(var(--quase)); }
  100% { transform: translateX(var(--fim)); }
}
.minigame-item {
  flex: 0 0 var(--largura-item);
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border: 1px solid var(--cor-linha);
  border-radius: 20px;
  background: var(--cor-superficie);
  padding: 10px 14px;
  text-align: center;
  font-size: calc(clamp(1rem, 1.75cqw, 1.4rem) * var(--escala-legibilidade));
  line-height: 1.15;
  font-weight: 700;
  color: var(--cor-principal);
}
.minigame-item span { max-width: 100%; overflow-wrap: anywhere; text-wrap: balance; }
.minigame-item svg { flex-shrink: 0; width: 1.25em; height: 1.25em; }
.minigame-faixa .minigame-sorteado { background: var(--cor-estado-suave); color: var(--cor-principal-escura); }
.minigame-marcador {
  position: absolute;
  inset: 0;
  width: var(--largura-item);
  margin-inline: auto;
  border: 4px solid var(--cor-principal);
  border-radius: 22px;
  pointer-events: none;
}
.minigame-marcador::before {
  position: absolute;
  top: -3px;
  left: 50%;
  width: 17px;
  height: 10px;
  background: var(--cor-principal-escura);
  clip-path: polygon(0 0, 100% 0, 50% 100%);
  transform: translateX(-50%);
  content: '';
}
.minigame-roleta-concluida .minigame-marcador { box-shadow: 0 0 13px color-mix(in srgb, var(--cor-principal) 32%, transparent); }
.minigame-rodape { min-height: 34px; }
.minigame-tutorial-lista { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.minigame-tutorial-lista li { display: flex; align-items: flex-start; gap: 8px; }
.minigame-tutorial-lista svg { width: 1.2em; height: 1.2em; flex: none; color: var(--cor-principal-escura); }
.minigame-tutorial-catalogo {
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}
.minigame-tutorial-catalogo li {
  display: grid;
  align-content: start;
  gap: 4px;
  padding: 8px;
  border-radius: 10px;
  background: var(--cor-fundo);
  font-size: .9em;
  line-height: 1.3;
}
.minigame-voltar {
  padding: 5px 16px;
  border: 2px solid var(--cor-principal);
  border-radius: 999px;
  background: var(--cor-superficie);
  color: inherit;
  font: 700 calc(.9rem * var(--escala-legibilidade)) var(--fonte);
  cursor: pointer;
}
.minigame-voltar:hover { background: var(--cor-estado-suave); }

:root[data-contraste="alto"] .minigame-sorteio { background: var(--cor-fundo); }
:root[data-contraste="alto"] .minigame-equipe-ativa::before,
:root[data-contraste="alto"] .minigame-equipe-saindo::before,
:root[data-contraste="alto"] .minigame-equipe-apontada::before { outline: 3px solid var(--cor-principal); outline-offset: 3px; box-shadow: none; }
:root[data-contraste="alto"] .minigame-item { border-color: var(--cor-controle); }
:root[data-contraste="alto"] .minigame-janela { mask-image: none; }
:root[data-contraste="alto"] .minigame-placar > div { border: 1px solid var(--cor-controle); }

@container partida (max-width: 740px) {
  .minigame-logo { display: none; }
  .minigame-equipes { width: 100%; }
}
/* Empilha os indicadores quando a largura do cartão é pequena para a fonte usada. */
@container (max-width: 13em) {
  .minigame-placar { grid-template-columns: minmax(0, 1fr); }
  .minigame-placar > div {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px;
    padding: 4px 6px;
  }
  .minigame-placar dt {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    overflow-wrap: anywhere;
    text-align: left;
  }
  .minigame-placar dd { font-size: calc(1.25rem * var(--escala-legibilidade)); }
}
@container partida (max-width: 530px) {
  .minigame-equipes { grid-template-columns: repeat(2, minmax(0, 1fr)); min-height: 0; }
  .minigame-equipe { display: grid; grid-template-columns: auto minmax(0, 1fr); align-content: start; padding: 6px; gap: 2px 6px; }
  .minigame-equipe h2 { align-self: center; }
  .minigame-equipe > :nth-child(n + 3) { grid-column: 1 / -1; }
  .minigame-equipe-icone { width: calc(32px * var(--escala-legibilidade)); height: calc(32px * var(--escala-legibilidade)); }
  .minigame-alunos-lista { min-height: 2.25em; height: 2.6em; }
  .minigame-placar dd { font-size: calc(1.15rem * var(--escala-legibilidade)); }
  .minigame-item { padding-inline: 8px; }
}
@container partida (max-height: 650px) {
  .minigame-sorteio { gap: 6px; padding-block: 10px; }
  .minigame-equipe { padding-block: 6px; }
  .minigame-equipe-icone { width: 38px; height: 38px; }
  .minigame-alunos-lista { min-height: 2.25em; height: clamp(2.25em, 6cqh, 2.6em); }
  .minigame-roleta { height: calc(clamp(90px, 15cqh, 108px) * var(--escala-legibilidade)); }
}
</style>
