<script setup>
import { onBeforeUnmount, ref, useId, watchEffect } from 'vue';
import { CircleHelp } from '@lucide/vue';

const props = defineProps({
  rotulo: { type: String, required: true },
  texto: { type: String, required: true },
});

const id = useId();
const ancora = ref(null);
const area = ref(null);
const dica = ref(null);
const aberta = ref(false);
let espera;

function abrir(tempo = 0) {
  window.clearTimeout(espera);
  if (tempo && !aberta.value) {
    espera = window.setTimeout(() => { aberta.value = true; }, tempo);
  } else {
    aberta.value = true;
  }
}

function fechar() {
  window.clearTimeout(espera);
  aberta.value = false;
}

function aguardarSaida() {
  window.clearTimeout(espera);
  if (document.activeElement === ancora.value) return;
  if (aberta.value) espera = window.setTimeout(fechar, 160);
}

function posicionar() {
  const botao = ancora.value;
  const janela = area.value;
  const caixa = dica.value;
  if (!botao || !janela || !caixa) return;
  const origem = botao.getBoundingClientRect();
  const limites = janela.getBoundingClientRect();
  const rolagem = botao.closest('.configuracoes')?.getBoundingClientRect() ?? limites;
  if (origem.bottom <= rolagem.top || origem.top >= rolagem.bottom) {
    fechar();
    return;
  }

  // As medidas do DOM incluem o zoom aplicado pelo modo de tela cheia.
  const escala = janela.offsetWidth ? limites.width / janela.offsetWidth : 1;
  const margem = 8 * escala;
  const espacoAcima = origem.top - limites.top - 2 * margem;
  caixa.style.maxHeight = '';
  const tamanho = caixa.getBoundingClientRect();
  const acima = tamanho.height <= espacoAcima;
  const espacoAbaixo = limites.bottom - origem.bottom - 2 * margem;
  const esquerda = Math.max(limites.left + margem, Math.min(
    (origem.left + origem.right - tamanho.width) / 2,
    limites.right - tamanho.width - margem,
  ));
  const topo = acima ? origem.top - tamanho.height - margem : origem.bottom + margem;

  caixa.style.left = `${(esquerda - limites.left) / escala}px`;
  caixa.style.top = `${(topo - limites.top) / escala}px`;
  caixa.style.maxHeight = `${Math.max(0, acima ? espacoAcima : espacoAbaixo) / escala}px`;
  caixa.style.visibility = 'visible';
}

function aoPressionar(evento) {
  if (evento.key === 'Escape') fechar();
}

function aoClicarFora(evento) {
  if (!ancora.value.contains(evento.target) && !dica.value.contains(evento.target)) fechar();
}

watchEffect((limpar) => {
  // A leitura do texto também reposiciona a caixa quando a opção muda.
  if (!aberta.value || !props.texto || !dica.value) return;
  posicionar();
  window.addEventListener('scroll', posicionar, { capture: true, passive: true });
  window.addEventListener('resize', posicionar);
  window.addEventListener('keydown', aoPressionar);
  window.addEventListener('pointerdown', aoClicarFora);
  limpar(() => {
    window.removeEventListener('scroll', posicionar, true);
    window.removeEventListener('resize', posicionar);
    window.removeEventListener('keydown', aoPressionar);
    window.removeEventListener('pointerdown', aoClicarFora);
  });
}, { flush: 'post' });

onBeforeUnmount(fechar);
</script>

<template>
  <button
    ref="ancora"
    class="rotulo-ajuda"
    type="button"
    :aria-label="`Ajuda sobre ${rotulo}`"
    :aria-describedby="aberta ? id : undefined"
    @pointerenter="$event.pointerType !== 'touch' && abrir(500)"
    @pointerleave="aguardarSaida"
    @focus="abrir()"
    @blur="fechar"
    @click="abrir()"
  >
    <CircleHelp aria-hidden="true" />
  </button>

  <Teleport to="body">
    <div v-if="aberta" ref="area" class="dica-area">
      <span
        :id="id"
        ref="dica"
        class="dica-configuracao"
        role="tooltip"
        @pointerenter="abrir()"
        @pointerleave="aguardarSaida"
      >{{ texto }}</span>
    </div>
  </Teleport>
</template>

<style scoped>
.rotulo-ajuda {
  display: grid;
  place-items: center;
  flex: none;
  width: 24px;
  height: 24px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: help;
}
.rotulo-ajuda:hover { color: var(--cor-principal-escura); }
.rotulo-ajuda svg { width: .85em; height: .85em; }
.dica-area {
  position: fixed;
  inset: 0;
  z-index: 19;
  pointer-events: none;
}
.dica-configuracao {
  position: absolute;
  visibility: hidden;
  width: max-content;
  max-width: min(320px, calc(100% - 16px));
  padding: 8px 12px;
  overflow: auto;
  border: 1px solid var(--cor-linha);
  border-radius: 12px;
  background: var(--cor-superficie);
  box-shadow: 0 3px 10px rgba(30, 42, 37, .14);
  color: var(--cor-texto);
  font: 500 .9rem/1.45 var(--fonte);
  pointer-events: auto;
}
</style>
