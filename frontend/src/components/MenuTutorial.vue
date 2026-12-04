<script setup>
import { nextTick, ref, watch } from 'vue';

const props = defineProps({
  etapa: { type: String, default: '' },
  logo: { type: String, required: true },
  itens: { type: Object, required: true },
});
const emit = defineEmits(['avancar', 'fechar', 'rolar']);
const cena = ref(null);
const dica = ref(null);
let cursor;

function rolar(distancia) {
  if (props.etapa === 'menu') emit('rolar', distancia);
}

function posicionarDica(evento) {
  if (evento?.pointerType === 'touch') return;
  if (evento) cursor = { x: evento.clientX, y: evento.clientY };
  if (!cursor || !cena.value || !dica.value) return;
  const area = cena.value.getBoundingClientRect();
  if (!area.width || !area.height) return;
  const caixa = dica.value.getBoundingClientRect();
  const margem = 8;
  const centro = Math.max(caixa.width / 2 + margem,
    Math.min(cursor.x - area.left, area.width - caixa.width / 2 - margem));
  const topo = Math.max(margem, Math.min(cursor.y - area.top + 20, area.height - caixa.height - margem));
  dica.value.style.left = `${centro / area.width * 100}%`;
  dica.value.style.top = `${topo / area.height * 100}%`;
  dica.value.style.bottom = 'auto';
}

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

      <span id="tutorial-dica" ref="dica" class="tutorial-dica" role="tooltip">
        {{ etapa === 'introducao' ? 'Clique para continuar' : 'Finalizar tutorial' }}
      </span>
    </section>
  </Transition>
</template>

<style scoped>
.tutorial-cena {
  position: fixed;
  z-index: 1;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgb(12 18 17 / 55%);
  font-size: calc(1rem * var(--escala-legibilidade));
  cursor: pointer;
}
.tutorial-cena:focus { outline: none; box-shadow: none; }
.tutorial-cena:has(.tutorial-apresentacao) { z-index: 3; }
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
.tutorial-dica {
  position: absolute;
  left: 50%;
  bottom: 18px;
  height: max-content;
  transform: translateX(-50%);
  padding: 4px 8px;
  border-radius: 4px;
  background: var(--cor-explicacao);
  color: var(--cor-texto-claro);
  font: 500 .8em/1.4 var(--fonte);
  white-space: nowrap;
  pointer-events: none;
}
.tutorial-fade-enter-active,
.tutorial-fade-leave-active { transition: opacity 220ms ease; }
.tutorial-fade-enter-from,
.tutorial-fade-leave-to { opacity: 0; }
.tutorial-cena.tutorial-fade-leave-active { pointer-events: none; }
</style>
