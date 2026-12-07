<script setup>
import { nextTick, ref, watch } from 'vue';

const props = defineProps({
  etapa: { type: String, default: '' },
  logo: { type: String, required: true },
  itens: { type: Object, required: true },
  progresso: { type: Number, required: true },
});
const emit = defineEmits(['avancar', 'fechar', 'rolar']);
const cena = ref(null);
const dica = ref(null);
let cursor;
let area;
let largura;
let altura;
let escalaX;
let escalaY;

function rolar(distancia) {
  if (props.etapa === 'menu') emit('rolar', distancia);
}

function posicionarDica(evento) {
  if (evento?.pointerType === 'touch') return;
  if (evento) cursor = { x: evento.clientX, y: evento.clientY };
  if (!cursor || !dica.value || !area?.width || !area.height) return;
  const margem = 8;
  const esquerda = Math.max(margem,
    Math.min(cursor.x - area.left - largura / 2, area.width - largura - margem));
  const abaixo = cursor.y - area.top + 12;
  const topo = Math.max(margem, Math.min(
    abaixo + altura <= area.height - margem ? abaixo : cursor.y - area.top - altura - 12,
    area.height - altura - margem,
  ));
  dica.value.style.transform = `translate3d(${esquerda / escalaX}px, ${topo / escalaY}px, 0)`;
  dica.value.classList.add('tutorial-segue-cursor');
}

watch([cena, dica], ([elementoCena, caixa], _, limpar) => {
  if (!elementoCena || !caixa) return;
  function medir() {
    area = elementoCena.getBoundingClientRect();
    // O zoom do app afeta as coordenadas do ponteiro e o deslocamento CSS.
    escalaX = area.width / elementoCena.clientWidth || 1;
    escalaY = area.height / elementoCena.clientHeight || 1;
    ({ width: largura, height: altura } = caixa.getBoundingClientRect());
    posicionarDica();
  }
  medir();
  if (typeof ResizeObserver === 'undefined') return;
  const observador = new ResizeObserver(medir);
  observador.observe(elementoCena);
  observador.observe(caixa);
  limpar(() => observador.disconnect());
}, { flush: 'post' });

function avancarPeloTeclado(evento) {
  if (!evento.repeat) emit('avancar');
}

watch(() => props.etapa, async (etapa) => {
  if (!etapa) {
    cursor = undefined;
    return;
  }
  await nextTick();
  cena.value?.focus({ preventScroll: true });
  posicionarDica();
});
</script>

<template>
  <Transition name="tutorial-fade">
    <div v-if="etapa" class="tutorial-fundo" aria-hidden="true"></div>
  </Transition>
  <Transition name="tutorial-fade">
    <section
      v-if="etapa"
      ref="cena"
      class="tutorial-cena"
      role="dialog"
      aria-modal="true"
      :aria-label="etapa === 'introducao' ? 'Antes de jogar' : 'Opções do menu'"
      :aria-describedby="etapa === 'introducao' ? 'tutorial-resumo tutorial-dica' : 'tutorial-dica'"
      tabindex="-1"
      @click="emit('avancar')"
      @pointermove="posicionarDica"
      @keydown.enter.space.prevent="avancarPeloTeclado"
      @keydown.esc.stop.prevent="emit('fechar')"
      @keydown.tab.prevent
      @wheel.prevent="rolar($event.deltaY)"
      @keydown.page-down.prevent="rolar(240)"
      @keydown.page-up.prevent="rolar(-240)"
    >
      <Transition name="tutorial-fade">
        <div v-if="etapa === 'introducao'" class="tutorial-apresentacao">
          <img :src="logo" alt="" />
          <h1>QUIMATIVA</h1>
          <p id="tutorial-resumo">Um jogo educativo de química orgânica. Em equipes, vocês respondem a perguntas e jogam minigames para praticar a identificação de funções orgânicas.</p>
        </div>
      </Transition>

      <div v-if="etapa === 'menu'" class="sr-only">
        <h1>Opções do menu</h1>
        <dl>
          <template v-for="item in itens" :key="item.titulo">
            <dt>{{ item.titulo }}</dt>
            <dd>{{ item.descricao }}</dd>
          </template>
        </dl>
      </div>

      <div ref="dica" class="tutorial-indicador">
        <span id="tutorial-dica" class="tutorial-dica" role="tooltip">
          {{ etapa === 'introducao' ? 'Clique para continuar' : 'Continuar para a partida rápida' }}
        </span>
        <div class="tutorial-progresso">
          <div
            class="tutorial-trilho"
            role="progressbar"
            aria-label="Progresso do tutorial"
            :aria-valuenow="progresso"
          >
            <div class="tutorial-preenchimento" :style="{ transform: `scaleX(${progresso / 100})` }"></div>
          </div>
        </div>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.tutorial-fundo {
  position: fixed;
  z-index: 1;
  inset: 0;
  background: rgb(12 18 17 / 55%);
  pointer-events: none;
}
.tutorial-cena {
  position: fixed;
  z-index: 3;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  font-size: calc(1rem * var(--escala-legibilidade));
  cursor: pointer;
}
.tutorial-cena:focus { outline: none; box-shadow: none; }
.tutorial-apresentacao {
  display: grid;
  justify-items: center;
  gap: 12px;
  width: min(100%, 500px);
  padding: clamp(20px, 4cqh, 36px);
  border: 2px solid var(--cor-principal);
  border-radius: 24px;
  background: var(--cor-superficie);
  text-align: center;
}
.tutorial-apresentacao img { width: min(32cqw, 96px, 18cqh); }
.tutorial-apresentacao h1 { color: var(--cor-principal); font-size: 1.75em; }
.tutorial-apresentacao p { line-height: 1.55; }
.tutorial-indicador {
  position: absolute;
  left: 50%;
  bottom: 18px;
  width: max-content;
  max-width: calc(100% - 16px);
  transform: translateX(-50%);
  padding: 6px 10px 8px;
  border-radius: 6px;
  background: var(--cor-explicacao);
  color: var(--cor-texto-claro);
  font: 500 .8em/1.4 var(--fonte);
  text-align: center;
  pointer-events: none;
}
.tutorial-segue-cursor {
  top: 0;
  left: 0;
  bottom: auto;
}
.tutorial-progresso {
  margin-top: 5px;
}
.tutorial-trilho {
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: #fff;
}
.tutorial-preenchimento {
  height: 100%;
  border-radius: inherit;
  background: #008e15;
  transform-origin: left;
  transition: transform 240ms ease-out;
}
:global(:root[data-movimento="reduzido"]) .tutorial-preenchimento {
  transition: none;
}
.tutorial-fade-enter-active,
.tutorial-fade-leave-active { transition: opacity 220ms ease; }
.tutorial-fade-enter-from,
.tutorial-fade-leave-to { opacity: 0; }
.tutorial-cena.tutorial-fade-leave-active { pointer-events: none; }
</style>
