<script setup>
import { reduzirMovimento } from '../services/preferencias';
import { onBeforeUnmount, ref, watch } from 'vue';
import { CircleHelp, Flame, FlaskConical, GitCompareArrows, Layers, ListOrdered, ScanSearch, Trophy, UsersRound } from '@lucide/vue';
import TeamLives from './TeamLives.vue';
import TeamRoster from './TeamRoster.vue';
import { MINIGAMES } from '../services/partidaRapida';
import { tocar } from '../services/audio';
import { sortearEmEtapas } from '../services/sorteioEmEtapas';

const props = defineProps({
  equipes: { type: Array, required: true },
  equipeAtiva: { type: String, required: true },
  minigame: { type: String, default: null },
  ativo: { type: Boolean, default: false },
});
const emit = defineEmits(['selecionado', 'voltar']);

const logo = new URL('../../assets/quimativa-logo.png', import.meta.url).href;
const icones = [FlaskConical, GitCompareArrows, Layers, ScanSearch, CircleHelp, ListOrdered];
const minigames = MINIGAMES.map(([id, nome], indice) => ({ id, nome, icone: icones[indice] }));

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

watch(() => props.ativo, (ativo) => {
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
  if (!props.ativo || concluido.value || !faixaAnimada.value) return;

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
  if (!props.ativo || concluido.value) return;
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
    <section class="minigame-equipes" :style="{ '--equipes': equipes.length }" aria-label="Equipes da partida">
      <article
        v-for="equipe in equipes"
        :key="equipe.letra"
        class="minigame-equipe"
        :class="{
          'minigame-equipe-ativa': equipe.vidas > 0 && equipe.letra === equipeAtiva,
          'minigame-equipe-eliminada': equipe.vidas === 0,
        }"
        :aria-label="`Equipe ${equipe.letra}`"
      >
        <UsersRound class="minigame-equipe-icone" aria-hidden="true" />
        <h2>Equipe {{ equipe.letra }}</h2>
        <div class="minigame-equipe-status">
          <TeamLives :vidas="equipe.vidas" />
          <span v-if="equipe.vidas === 0" class="minigame-turno">Eliminada</span>
          <span v-else-if="equipe.letra === equipeAtiva" class="minigame-turno">Equipe da vez</span>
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

    <h1>{{ concluido ? 'Minigame selecionado' : 'Selecionando minigame…' }}</h1>

    <div class="minigame-roleta" :class="{ 'minigame-roleta-concluida': concluido }">
      <div class="minigame-janela" aria-hidden="true">
        <div
          ref="faixaAnimada"
          class="minigame-faixa"
          :class="{
            'minigame-faixa-girando': ativo && !concluido && !movimentoReduzido,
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
.minigame-equipe-ativa {
  background: linear-gradient(var(--cor-estado-suave), var(--cor-superficie) 55%);
  box-shadow: 0 0 0 3px var(--cor-realce), 0 0 16px color-mix(in srgb, var(--cor-principal) 32%, transparent);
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
:root[data-contraste="alto"] .minigame-equipe-ativa { outline: 3px solid var(--cor-principal); outline-offset: 3px; box-shadow: none; }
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
