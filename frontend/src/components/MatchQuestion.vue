<script setup>
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { Flame, UsersRound } from '@lucide/vue';
import TeamLives from './TeamLives.vue';
import AnimatedScore from './AnimatedScore.vue';
import MatchFit from './MatchFit.vue';
import MatchQuestionTutorial from './MatchQuestionTutorial.vue';
import { embaralhar } from '../services/partidaRapida';
import { tocar } from '../services/audio';
import { callDesktop } from '../services/desktop';
import { preferencias, reduzirMovimento } from '../services/preferencias';
import { gabaritoDaQuestao, opcoesDaQuestao } from '../utils/questao';
import { destacarRegiao } from '../utils/svgDestaque';

const props = defineProps({
  questao: { type: Object, required: true },
  equipes: { type: Array, required: true },
  equipeAtiva: { type: String, required: true },
  tempo: { type: Number, required: true },
  suprema: { type: Boolean, default: false },
  anunciarDesafio: { type: Boolean, default: false },
  ativo: { type: Boolean, default: false },
  tutorial: Boolean,
  pausada: Boolean,
});
const emit = defineEmits(['resultado', 'avancar', 'continuar-treino', 'finalizar-tutorial']);
const logo = new URL('../../assets/quimativa-logo.png', import.meta.url).href;
const segundos = ref(props.tempo);
const justificativaSegundos = ref(10);
const marcadas = ref([]);
const erro = ref(null);
const resultado = ref(null);
const justificativa = ref(false);
const justificativaAtiva = ref(false);
const fechandoJustificativa = ref(false);
const anuncioDesafio = ref(false);
const textoDesafio = ref(false);
const cursor = ref(null);
const areaDica = ref(null);
const dica = ref(null);
const desafio = ref(null);
const alternativas = ref(null);
const relogio = ref(null);
const placar = ref(null);
const questaoAtiva = computed(() => props.ativo && !props.tutorial);
const respostaAtiva = computed(() => questaoAtiva.value && !props.pausada);
const movimentoReduzido = reduzirMovimento();
const justificativaManual = preferencias.justificativa === 'manual';
const duracaoSanfona = movimentoReduzido ? 0 : 380;
const duracaoTexto = movimentoReduzido ? 0 : 180;
const duracaoQueda = movimentoReduzido ? 0 : 460;
const duracaoImpacto = movimentoReduzido ? 0 : 240;
const inicioImpacto = duracaoSanfona + duracaoQueda;
let limite;
let pausadoEm;
let cronometro;
let espera;
let pararAviso;

const sonsResultado = {
  acerto: 'resposta-acerto',
  erro: 'resposta-erro',
  tempo: 'tempo-esgotado',
};
const resultadosHistorico = { acerto: 'correct', erro: 'wrong', tempo: 'timeout' };

const payload = props.questao.payload;
const opcoes = embaralhar(opcoesDaQuestao(payload));
const ordenacao = Boolean(payload.correct_order);
const gabarito = gabaritoDaQuestao(payload);
const imagem = (id) => props.questao.assets?.[id]?.data_uri;
const estrutura = computed(() => destacarRegiao(imagem(payload.molecule_asset_id), payload.highlight?.region_id, preferencias.altoContraste));

async function registrarQuestaoNoTerminal() {
  if (!await callDesktop('partidas_diagnostico_terminal_ativo')) return;
  const { questao } = props;
  const nomeAsset = (id) => id && (questao.assets?.[id]?.name ?? id);
  const alternativas = opcoes.map((opcao, indice) => {
    const partes = [opcao.label || opcao.content, opcao.supplementary_text, nomeAsset(opcao.asset_id)].filter(Boolean);
    return `${indice + 1}. ${partes.join(' · ') || opcao.id}`;
  });
  const resposta = gabarito.map((id) => opcoes.findIndex((opcao) => opcao.id === id) + 1);
  const texto = [
    `Enunciado: ${questao.statement}`,
    `Dificuldade: ${questao.difficulty_name ?? questao.difficulty ?? 'desconhecida'}`,
    `Minigame: ${questao.minigame_name}`,
    payload.molecule_asset_id && `Estrutura: ${nomeAsset(payload.molecule_asset_id)}`,
    'Alternativas:',
    ...alternativas,
    `Resposta correta: ${resposta.join(ordenacao ? ' → ' : ' + ')}`,
  ].filter(Boolean).join('\n');
  await callDesktop('partidas_registrar_questao_terminal', texto);
}

function finalizar(tipo) {
  if (resultado.value) return;
  window.clearInterval(cronometro);
  pararAviso?.();
  pararAviso = undefined;
  resultado.value = tipo;
  tocar(sonsResultado[tipo]);
  emit('resultado', tipo === 'acerto', {
    result: resultadosHistorico[tipo],
    answer: [...marcadas.value],
    option_order: opcoes.map(({ id }) => id),
    time_spent_ms: Math.round(Math.min(props.tempo * 1000, performance.now() - limite + props.tempo * 1000)),
  });
  espera = window.setTimeout(() => {
    justificativa.value = true;
    espera = window.setTimeout(() => {
      justificativaAtiva.value = true;
      if (justificativaManual) return;
      const fim = performance.now() + 10000;
      cronometro = window.setInterval(() => {
        justificativaSegundos.value = Math.max(0, Math.ceil((fim - performance.now()) / 1000));
        if (justificativaSegundos.value === 0) encerrarJustificativa();
      }, 100);
    }, duracaoSanfona + duracaoTexto);
  }, 3000);
}

function encerrarJustificativa() {
  if (!justificativaAtiva.value || props.pausada) return;
  justificativaAtiva.value = false;
  window.clearInterval(cronometro);
  fechandoJustificativa.value = true;
  espera = window.setTimeout(() => {
    if (!props.anunciarDesafio) {
      emit('avancar');
      return;
    }
    justificativa.value = false;
    anuncioDesafio.value = true;
    espera = window.setTimeout(() => {
      tocar('abertura-colisao');
      espera = window.setTimeout(() => {
        textoDesafio.value = true;
        espera = window.setTimeout(() => emit('avancar'), 5000);
      }, duracaoImpacto);
    }, inicioImpacto);
  }, duracaoTexto + duracaoSanfona);
}

function acompanharCursor(evento) {
  if (evento.pointerType === 'touch') return;
  cursor.value = { x: evento.clientX, y: evento.clientY };
}

function posicionarDica() {
  if (!dica.value || !cursor.value) return;
  const area = areaDica.value.getBoundingClientRect();
  if (!area.width || !area.height) return;

  // O retângulo e o cursor estão no mesmo sistema de coordenadas, inclusive com zoom.
  const caixa = dica.value.getBoundingClientRect();
  const margem = 6;
  const centro = Math.max(caixa.width / 2 + margem,
    Math.min(cursor.value.x - area.left, area.width - caixa.width / 2 - margem));
  const topo = Math.min(cursor.value.y - area.top + 20, area.height - caixa.height - margem);
  dica.value.style.left = `${centro / area.width * 100}%`;
  dica.value.style.top = `${topo / area.height * 100}%`;
}

watch([cursor, justificativaAtiva], posicionarDica, { flush: 'post' });

function responder(id) {
  if (!respostaAtiva.value || resultado.value || marcadas.value.includes(id)) return;
  if (performance.now() >= limite) {
    segundos.value = 0;
    finalizar('tempo');
    return;
  }
  const posicao = marcadas.value.length;
  marcadas.value.push(id);
  const correta = ordenacao ? gabarito[posicao] === id : gabarito.includes(id);
  if (!correta) {
    erro.value = id;
    finalizar('erro');
  } else if (marcadas.value.length === gabarito.length) {
    finalizar('acerto');
  } else {
    tocar('selecao-parcial');
  }
}

function teclado(evento) {
  if (props.tutorial || props.pausada || evento.repeat || evento.altKey || evento.ctrlKey || evento.metaKey) return;
  if (justificativaAtiva.value && (evento.key === ' ' || evento.key === 'Enter')) {
    evento.preventDefault();
    encerrarJustificativa();
    return;
  }
  if (!/^[1-4]$/.test(evento.key)) return;
  const opcao = opcoes[Number(evento.key) - 1];
  if (opcao) {
    evento.preventDefault();
    responder(opcao.id);
  }
}

watch(respostaAtiva, (ativo) => {
  if (resultado.value) return;
  if (!ativo) {
    window.clearInterval(cronometro);
    if (limite !== undefined) pausadoEm = performance.now();
    pararAviso?.();
    pararAviso = undefined;
    return;
  }
  const agora = performance.now();
  if (limite === undefined) {
    limite = agora + props.tempo * 1000;
    if (window.pywebview?.api) void registrarQuestaoNoTerminal().catch(() => {});
    tocar('pergunta-pronta');
  } else if (pausadoEm !== undefined) {
    limite += agora - pausadoEm;
    pausadoEm = undefined;
  }
  const inicioAviso = Math.floor(props.tempo / 2);
  cronometro = window.setInterval(() => {
    const restante = Math.max(0, Math.ceil((limite - performance.now()) / 1000));
    if (restante === segundos.value) return;
    segundos.value = restante;
    if (restante === 0) finalizar('tempo');
    else if (respostaAtiva.value && restante <= inicioAviso) {
      const progresso = (inicioAviso - restante) / Math.max(1, inicioAviso - 1);
      const ganho = 0.18 + 0.82 * progresso ** 1.5;
      pararAviso?.();
      pararAviso = tocar('aviso-tempo', ganho);
    }
  }, 100);
}, { immediate: true });

onMounted(() => {
  window.addEventListener('keydown', teclado);
  window.addEventListener('click', encerrarJustificativa);
  window.addEventListener('pointermove', acompanharCursor);
  window.addEventListener('resize', posicionarDica);
});
onBeforeUnmount(() => {
  pararAviso?.();
  window.removeEventListener('keydown', teclado);
  window.removeEventListener('click', encerrarJustificativa);
  window.removeEventListener('pointermove', acompanharCursor);
  window.removeEventListener('resize', posicionarDica);
  window.clearInterval(cronometro);
  window.clearTimeout(espera);
});
</script>

<template>
  <main
    class="questao-partida"
    :class="{ 'questao-impacto': anuncioDesafio }"
    :style="anuncioDesafio ? { '--impacto': `${duracaoImpacto}ms`, '--inicio-impacto': `${inicioImpacto}ms` } : undefined"
  >
    <svg class="questao-filtro-svg" aria-hidden="true">
      <filter id="questao-molecula-branca" color-interpolation-filters="sRGB">
        <feColorMatrix type="matrix" values="0 0 0 0 1   0 0 0 0 1   0 0 0 0 1   -.2126 -.7152 -.0722 0 1" />
        <feComposite in2="SourceAlpha" operator="in" />
      </filter>
    </svg>
    <img class="questao-marca" :src="logo" alt="" />
    <header class="questao-cabecalho">
      <h1>{{ suprema ? 'Desafio supremo' : questao.minigame_name }}</h1>
      <div ref="relogio" class="questao-tempo" :class="{ 'tempo-curto': segundos <= tempo / 2, 'tempo-critico': segundos <= 5 }">
        <strong>{{ segundos }} s</strong>
        <div class="questao-barra" role="progressbar" aria-label="Tempo restante" :aria-valuemax="tempo" :aria-valuenow="segundos">
          <div
            class="questao-preenchimento"
            :class="{ 'questao-tempo-correndo': questaoAtiva || resultado, 'questao-tempo-pausado': resultado || pausada }"
            :style="{ '--tempo': `${tempo}s`, '--proporcao': segundos / tempo }"
          ></div>
        </div>
      </div>
    </header>

    <MatchFit class="questao-placar-area" aria-label="Placar da partida" :tabindex="tutorial ? -1 : 0">
    <aside ref="placar" class="questao-placar" aria-label="Placar">
      <div class="questao-turno">
        <h2>Respondendo</h2>
        <p class="questao-equipe-ativa"><UsersRound aria-hidden="true" /> Equipe {{ equipeAtiva }}</p>
      </div>
      <div class="questao-pontuacao">
        <h2>Pontuação</h2>
        <div
          v-for="equipe in equipes"
          :key="equipe.letra"
          class="questao-equipe"
          :class="{
            'questao-equipe-atual': equipe.vidas > 0 && equipe.letra === equipeAtiva,
            'questao-equipe-eliminada': equipe.vidas === 0,
          }"
        >
          <div class="questao-equipe-pontos">
            <b>Equipe {{ equipe.letra }}</b>
            <strong><AnimatedScore :valor="equipe.pontos" /></strong>
          </div>
          <div class="questao-equipe-detalhes">
            <TeamLives :vidas="equipe.vidas" />
            <span v-if="equipe.vidas === 0" class="questao-status-eliminada">Eliminada</span>
            <span v-else>Sequência: <AnimatedScore :valor="equipe.sequencia" /></span>
          </div>
        </div>
      </div>
    </aside>
    </MatchFit>

    <MatchFit
      class="questao-desafio-area"
      aria-label="Pergunta e respostas"
      :tabindex="tutorial ? -1 : 0"
    >
    <section ref="desafio" class="questao-desafio" aria-label="Questão">
      <div class="questao-enunciado">
        <img v-if="estrutura" class="questao-molecula" :class="{ 'questao-molecula-destacada': payload.highlight?.region_id }" :src="estrutura" alt="Estrutura molecular da questão" />
        <h2>{{ questao.statement }}</h2>
      </div>
      <div
        ref="alternativas"
        class="questao-alternativas"
        :class="{
          'questao-cartas': !estrutura,
          'questao-alternativas-tres': questao.minigame_type === 'find_difference' && opcoes.length === 3,
        }"
      >
        <button
          v-for="(opcao, indice) in opcoes"
          :key="opcao.id"
          type="button"
          class="questao-alternativa"
          :disabled="!respostaAtiva || !!resultado || marcadas.includes(opcao.id)"
          :class="{
            'opcao-correta': resultado && gabarito.includes(opcao.id),
            'opcao-errada': erro === opcao.id,
            'opcao-marcada': !resultado && marcadas.includes(opcao.id),
          }"
          @click="responder(opcao.id)"
        >
          <span class="questao-marcadores">
            <span class="questao-numero">{{ indice + 1 }}</span>
            <strong v-if="ordenacao && (resultado || marcadas.includes(opcao.id))" class="questao-ordem">
              {{ (resultado ? gabarito : marcadas).indexOf(opcao.id) + 1 }}º
            </strong>
          </span>
          <span class="questao-alternativa-conteudo">
            <span v-if="imagem(opcao.asset_id)" class="questao-alternativa-imagem">
              <img :src="imagem(opcao.asset_id)" :alt="opcao.supplementary_text ? '' : `Estrutura da opção ${indice + 1}`" />
            </span>
            <span v-if="opcao.label || opcao.content || opcao.supplementary_text" class="questao-alternativa-texto">
              <span v-if="opcao.label || opcao.content">{{ opcao.label || opcao.content }}</span>
              <small v-if="opcao.supplementary_text">{{ opcao.supplementary_text }}</small>
            </span>
          </span>
          <span v-if="resultado === 'acerto' && gabarito.includes(opcao.id)" class="questao-confetes" aria-hidden="true">
            <i v-for="pedaco in 16" :key="pedaco" :style="{ '--peca': pedaco, '--atraso': `${pedaco % 4 * 45}ms` }"></i>
          </span>
        </button>
      </div>
    </section>
    </MatchFit>

    <MatchQuestionTutorial
      v-if="tutorial && ativo"
      :alvos="[desafio, alternativas, relogio, placar]"
      @continuar="emit('continuar-treino')"
      @finalizar="emit('finalizar-tutorial')"
    />

    <section
      v-if="justificativa"
      class="questao-justificativa"
      :class="{ 'justificativa-fechando': fechandoJustificativa }"
      :style="{ '--sanfona': `${duracaoSanfona}ms`, '--texto': `${duracaoTexto}ms` }"
      aria-labelledby="turno-justificativa"
      role="status"
    >
      <MatchFit class="justificativa-conteudo" aria-label="Justificativa da resposta">
        <h2 id="turno-justificativa">Justificativa</h2>
        <p>{{ questao.explanation || 'Esta questão não tem justificativa cadastrada.' }}</p>
        <span v-if="justificativaManual" class="justificativa-continuar">
          Clique na tela para continuar
        </span>
        <div v-else class="justificativa-relogio">
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <circle class="justificativa-anel-base" cx="40" cy="40" r="35" />
            <circle
              class="justificativa-anel"
              :class="{ 'justificativa-anel-correndo': justificativaAtiva }"
              cx="40" cy="40" r="35" pathLength="100"
              :style="{ '--restante': (10 - justificativaSegundos) * -10 }"
            />
          </svg>
          <strong>{{ justificativaSegundos }} s</strong>
        </div>
      </MatchFit>
    </section>
    <section
      v-if="anuncioDesafio"
      class="questao-justificativa anuncio-desafio"
      :style="{ '--sanfona': `${duracaoSanfona}ms`, '--queda': `${duracaoQueda}ms`, '--texto': `${duracaoTexto}ms` }"
      aria-labelledby="titulo-desafio-supremo"
      role="status"
    >
      <h2 id="titulo-desafio-supremo"><Flame class="anuncio-desafio-fogo" aria-hidden="true" /> DESAFIO SUPREMO</h2>
      <p v-if="textoDesafio">Se a equipe {{ equipeAtiva }} acertar a próxima questão, vence a partida.</p>
    </section>
    <Teleport to="body">
      <div v-if="justificativaAtiva && !justificativaManual" ref="areaDica" class="justificativa-dica-area">
        <span ref="dica" class="justificativa-dica" role="tooltip">Clique para pular</span>
      </div>
    </Teleport>
  </main>
</template>

<style scoped>
.questao-partida {
  position: relative;
  display: grid;
  grid-template-columns: minmax(220px, 25%) minmax(0, 1fr);
  grid-template-rows: auto minmax(0, 1fr);
  gap: clamp(8px, 1.5cqh, 16px) clamp(12px, 2cqw, 28px);
  height: 100%;
  padding: clamp(12px, 2cqw, 26px);
  color: var(--cor-principal-escura);
}
.questao-marca { position: absolute; top: 12px; left: 24px; width: min(5cqw, 6cqh, 64px); opacity: .25; }
.questao-filtro-svg { position: absolute; width: 0; height: 0; overflow: hidden; pointer-events: none; }
.questao-cabecalho { grid-column: 2; text-align: center; }
.questao-cabecalho h1 { font-size: calc(clamp(1.25rem, 2.55cqw, 2rem) * var(--escala-legibilidade)); }
.questao-tempo { display: grid; text-align: right; color: var(--cor-principal-escura); font-size: calc(1.2rem * var(--escala-legibilidade)); }
.questao-barra { width: 100%; height: 18px; border: 2px solid var(--cor-controle); border-radius: 12px; overflow: hidden; background: white; }
.questao-preenchimento {
  height: 100%;
  background: var(--cor-principal);
  transform: scaleX(var(--proporcao));
  transform-origin: left;
  transition: background-color 240ms ease;
}
.questao-tempo-correndo { animation: esvaziar-barra var(--tempo) linear both; }
.questao-tempo-pausado { animation-play-state: paused; }
.tempo-curto .questao-preenchimento { background: var(--cor-aviso); }
.tempo-critico .questao-preenchimento { background: var(--cor-erro); }
@keyframes esvaziar-barra {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
.questao-placar-area { grid-column: 1; grid-row: 1 / -1; margin-top: clamp(32px, 5cqh, 56px); }
.questao-placar { display: grid; gap: 8px; line-height: 1.15; }
.questao-placar h2 { font-size: calc(clamp(1rem, 1.55cqw, 1.28rem) * var(--escala-legibilidade)); }
.questao-turno { padding: 8px 12px; border-radius: 16px; background: var(--cor-turno); color: white; }
.questao-equipe-ativa { display: flex; align-items: center; gap: 8px; margin-top: 3px; font-size: calc(clamp(1.2rem, 2.1cqw, 1.85rem) * var(--escala-legibilidade)); font-weight: 700; }
.questao-equipe-ativa svg { width: 1.15em; height: 1.15em; flex-shrink: 0; }
.questao-pontuacao { display: grid; gap: 6px; }
.questao-equipe { display: grid; gap: 2px; padding: 5px 8px; border: 1px solid var(--cor-linha); border-radius: 12px; background: var(--cor-superficie); }
.questao-equipe-atual { border-color: var(--cor-principal); background: var(--cor-estado-suave); }
.questao-equipe-eliminada { border-color: #8a908d; background: #ebedec; color: #3c4340; }
.questao-status-eliminada {
  border-radius: 999px;
  padding: 2px 8px;
  background: #59615d;
  color: white;
}
.questao-equipe-eliminada :deep(.equipe-vidas) { color: #59615d; }
.questao-equipe-pontos,
.questao-equipe-detalhes { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 2px 8px; }
.questao-equipe-pontos b { font-size: calc(clamp(1rem, 1.65cqw, 1.45rem) * var(--escala-legibilidade)); }
.questao-equipe-pontos strong { font-size: calc(clamp(1.35rem, 2.4cqw, 2rem) * var(--escala-legibilidade)); line-height: 1; }
.questao-equipe-detalhes { min-height: 23px; font-size: calc(clamp(.95rem, 1.4cqw, 1.12rem) * var(--escala-legibilidade)); font-weight: 700; }
.questao-desafio-area { grid-column: 2; grid-row: 2; }
.questao-desafio { text-align: center; display: flex; min-width: 0; align-items: center; flex-direction: column; gap: clamp(10px, 2cqh, 20px); overflow-wrap: anywhere; }
.questao-enunciado { display: grid; justify-items: center; align-items: center; gap: clamp(8px, 1.7cqh, 16px); width: 100%; }
.questao-desafio h2 { font-size: calc(clamp(1.15rem, 2.4cqw, 1.95rem) * var(--escala-legibilidade)); line-height: 1.2; color: var(--cor-texto); }
.questao-molecula { width: min(78%, 520px); height: clamp(85px, 25cqh, 210px); object-fit: contain; }
.questao-alternativas {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: clamp(6px, 1.3cqh, 12px);
  width: 100%;
}
.questao-alternativas-tres { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.questao-alternativas-tres > .questao-alternativa { grid-column: span 2; }
.questao-alternativas-tres > .questao-alternativa:last-child { grid-column: 2 / span 2; }
.questao-alternativa {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: clamp(6px, 1cqw, 14px);
  min-height: clamp(60px, 9cqh, 90px);
  padding: 6px clamp(6px, 1cqw, 14px);
  border: 3px solid var(--cor-principal); border-radius: 20px; background: var(--cor-superficie);
  color: var(--cor-texto); font: 700 calc(clamp(1rem, 2.15cqw, 1.9rem) * var(--escala-legibilidade))/1.18 var(--fonte); cursor: pointer;
}
.questao-marcadores { display: grid; justify-items: center; gap: 4px; }
.questao-alternativa-conteudo {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-self: stretch;
  gap: 4px;
  min-width: 0;
}
.questao-alternativa-texto { display: grid; gap: 4px; }
.questao-alternativa-imagem {
  position: relative;
  flex: none;
  height: clamp(72px, 16cqh, 138px);
}
.questao-alternativa-imagem:has(+ .questao-alternativa-texto) { height: clamp(58px, 13cqh, 110px); }
.questao-alternativa-imagem + .questao-alternativa-texto { font-size: .92em; }
.questao-alternativa-imagem img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.questao-alternativa:disabled { opacity: 1; cursor: default; }
.questao-alternativa:hover:not(:disabled), .opcao-marcada { background: var(--cor-estado-suave); }
.questao-cartas .questao-alternativa { font-size: calc(clamp(1rem, 2cqw, 1.65rem) * var(--escala-legibilidade)); }
.questao-numero, .questao-ordem {
  display: grid;
  place-items: center;
  border-radius: 50%;
  width: 1.65em;
  aspect-ratio: 1;
  background: var(--cor-estado-suave);
  color: var(--cor-estado-texto);
  font-size: calc(clamp(1.1rem, 1.85cqw, 1.6rem) * var(--escala-legibilidade));
  line-height: 1;
}
.questao-ordem { font-size: .75em; }
.opcao-correta { background: var(--cor-acerto); color: white; }
.opcao-errada { border-color: var(--cor-erro); background: var(--cor-erro); color: white; }
:root[data-contraste="alto"] .opcao-correta { border: 3px double white; }
:root[data-contraste="alto"] .opcao-errada { border: 3px dashed white; }
.opcao-correta img, .opcao-errada img { filter: url(#questao-molecula-branca); }
:root[data-contraste="alto"] .questao-molecula:not(.questao-molecula-destacada),
:root[data-contraste="alto"] .questao-alternativa:not(.opcao-correta, .opcao-errada) img {
  filter: grayscale(1) contrast(1.55);
}
.opcao-correta .questao-numero, .opcao-correta .questao-ordem,
.opcao-errada .questao-numero, .opcao-errada .questao-ordem { background: #fff3; color: white; }
.questao-confetes { position: absolute; inset: 0; pointer-events: none; }
.questao-confetes i {
  position: absolute; left: calc(var(--peca) * 5.8%); top: -13px; width: 7px; height: 10px;
  background: var(--cor-ambar); animation: confete 1300ms ease-out both;
  animation-delay: var(--atraso);
}
.questao-confetes i:nth-child(3n) { background: var(--cor-decoracao); }
.questao-confetes i:nth-child(3n + 1) { background: var(--cor-realce); }
@keyframes confete {
  from { transform: translateY(-15px) rotate(0); }
  to { opacity: 0; transform: translateY(135px) rotate(270deg); }
}
.questao-justificativa {
  position: absolute; inset: 50% 0 auto; transform: translateY(-50%); z-index: 1;
  padding: clamp(12px, 2.5cqh, 28px) clamp(14px, 5cqw, 72px);
  height: min(86cqh, 680px);
  border-block: 5px solid var(--cor-principal-escura);
  background: var(--cor-explicacao); color: white; text-align: center;
  animation: abrir-sanfona var(--sanfona) cubic-bezier(.2, .75, .3, 1) both;
}
.justificativa-conteudo {
  height: 100%;
  animation: revelar-texto var(--texto) ease-out var(--sanfona) both;
}
.justificativa-dica-area {
  position: fixed;
  inset: 0;
  z-index: 20;
  pointer-events: none;
}
.justificativa-dica {
  position: absolute;
  top: 92%;
  left: 50%;
  transform: translateX(-50%);
  padding: 3px 6px;
  border-radius: 4px;
  background: var(--cor-explicacao);
  color: var(--cor-texto-claro);
  font: 500 .75rem/1.3 var(--fonte);
  white-space: nowrap;
}
.justificativa-conteudo :deep(.encaixe-conteudo) { display: grid; justify-items: center; gap: clamp(8px, 1.5cqh, 16px); }
.questao-justificativa.justificativa-fechando {
  animation: fechar-sanfona var(--sanfona) ease-in var(--texto) both;
}
.justificativa-fechando .justificativa-conteudo { animation: ocultar-texto var(--texto) ease-in both; }
@keyframes abrir-sanfona { from { clip-path: inset(50% 0); } to { clip-path: inset(0); } }
@keyframes fechar-sanfona { from { clip-path: inset(0); } to { clip-path: inset(50% 0); } }
@keyframes revelar-texto { from { opacity: 0; } to { opacity: 1; } }
@keyframes ocultar-texto { from { opacity: 1; } to { opacity: 0; } }
.questao-justificativa h2 { font-size: calc(clamp(1.6rem, 4cqw, 3rem) * var(--escala-legibilidade)); line-height: 1.12; }
.questao-justificativa p { max-width: 1100px; font-size: calc(clamp(1.1rem, 2.3cqw, 1.8rem) * var(--escala-legibilidade)); line-height: 1.25; overflow-wrap: anywhere; }
.anuncio-desafio {
  display: grid;
  grid-template-rows: auto minmax(2.8em, auto);
  place-content: center;
  justify-items: center;
  gap: 16px;
}
.anuncio-desafio h2 {
  display: flex;
  align-items: center;
  gap: .25em;
  line-height: 1.12;
  animation: cair-titulo var(--queda) cubic-bezier(.65, 0, .95, .75) var(--sanfona) both;
}
.anuncio-desafio-fogo {
  flex-shrink: 0;
  width: 1em;
  height: 1em;
  fill: var(--cor-ambar);
  stroke: #ffe1a1;
  transform-origin: center bottom;
  animation: oscilar-fogo 800ms ease-in-out infinite alternate;
}
.anuncio-desafio p { animation: revelar-texto var(--texto) ease-out both; }
.questao-impacto { animation: impacto-desafio var(--impacto) ease-out var(--inicio-impacto); }
@keyframes cair-titulo {
  from { opacity: 0; transform: translateY(-30cqh); }
  25% { opacity: 1; }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes impacto-desafio {
  0%, 100% { transform: translate(0); }
  20% { transform: translate(-4px, 3px); }
  45% { transform: translate(3px, -2px); }
  70% { transform: translate(-2px, 1px); }
}
@keyframes oscilar-fogo {
  from { transform: rotate(-8deg) scale(.92, 1.05); }
  to { transform: rotate(8deg) scale(1.06, .94); }
}
.justificativa-relogio { position: relative; width: calc(82px * var(--escala-legibilidade)); aspect-ratio: 1; display: grid; place-items: center; }
.justificativa-relogio svg { position: absolute; inset: 0; width: 100%; transform: rotate(-90deg); fill: none; stroke-width: 5; }
.justificativa-relogio strong { font-size: calc(1.5rem * var(--escala-legibilidade)); font-variant-numeric: tabular-nums; }
.justificativa-anel-base { stroke: #ffffff38; }
.justificativa-anel { stroke: white; stroke-dasharray: 100 100; stroke-dashoffset: var(--restante); }
.justificativa-anel-correndo { animation: esvaziar-anel 10s linear both; }
@keyframes esvaziar-anel { from { stroke-dashoffset: 0; } to { stroke-dashoffset: -100; } }
.justificativa-continuar {
  font: 700 calc(1.05rem * var(--escala-legibilidade))/1.3 var(--fonte);
  animation: realcar-continuacao 2.4s ease-in-out infinite;
}
:root[data-movimento="reduzido"] .justificativa-continuar { animation: none; }
@keyframes realcar-continuacao { 50% { opacity: .68; } }
@container partida (max-height: 780px) {
  .questao-desafio:has(.questao-alternativa-imagem) .questao-molecula { height: clamp(72px, 16cqh, 115px); }
}
@container partida (max-width: 780px) {
  .questao-partida { grid-template-columns: minmax(160px, 30%) minmax(0, 1fr); }
}
@container partida (max-width: 480px) {
  .questao-partida {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    gap: 8px;
  }
  .questao-cabecalho { grid-column: 1 / -1; }
  .questao-placar-area { grid-row: 2; margin-top: 0; }
  .questao-desafio-area { grid-column: 1; grid-row: 3; }
  .questao-pontuacao { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .questao-pontuacao h2 { grid-column: 1 / -1; }
  .questao-turno { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; }
  .questao-alternativa { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(min-content, 1fr); gap: 4px; }
  .questao-marcadores { grid-auto-flow: column; justify-content: center; align-items: center; }
  .questao-marca { display: none; }
}
:root[data-movimento="reduzido"] .questao-tempo-correndo,
:root[data-movimento="reduzido"] .justificativa-anel-correndo,
:root[data-movimento="reduzido"] .questao-justificativa,
:root[data-movimento="reduzido"] .justificativa-conteudo { animation: none; }

:root[data-movimento="reduzido"] .questao-impacto,
:root[data-movimento="reduzido"] .anuncio-desafio h2,
:root[data-movimento="reduzido"] .anuncio-desafio p,
:root[data-movimento="reduzido"] .anuncio-desafio-fogo { animation: none; }

:root[data-movimento="reduzido"] .questao-confetes { display: none; }
</style>
