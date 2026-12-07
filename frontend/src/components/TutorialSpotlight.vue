<script setup>
import { nextTick, onUpdated, ref, watchEffect } from 'vue';

const props = defineProps({
  alvo: { type: Object, default: null },
  titulo: { type: String, required: true },
  progresso: { type: Number, required: true },
  acao: { type: String, default: '' },
  acaoFechar: { type: String, default: 'Sair do tutorial' },
  focarPopup: Boolean,
  largo: Boolean,
});
const emit = defineEmits(['avancar', 'fechar']);
const camada = ref(null);
const popup = ref(null);
const conteudo = ref(null);
const sombra = ref(null);
let atualizarPosicao;
onUpdated(() => atualizarPosicao?.());

function limitar(valor, minimo, maximo) {
  return Math.max(minimo, Math.min(valor, maximo));
}

watchEffect((limpar) => {
  const area = camada.value;
  const caixa = popup.value;
  const corpo = conteudo.value;
  const recorte = sombra.value;
  const alvo = props.alvo;
  const largo = props.largo;
  if (!area || !caixa || !corpo || !recorte) return;

  function posicionar() {
    const tela = area.getBoundingClientRect();
    if (!alvo || !tela.width || !tela.height) {
      recorte.removeAttribute('style');
      caixa.removeAttribute('style');
      return;
    }
    const escalaX = tela.width / area.clientWidth || 1;
    const escalaY = tela.height / area.clientHeight || 1;
    const retangulo = alvo.getBoundingClientRect();
    const largura = area.clientWidth;
    const altura = area.clientHeight;
    const margem = 12;
    const distancia = 18;
    const esquerda = limitar((retangulo.left - tela.left) / escalaX - 4, 0, largura);
    const direita = limitar((retangulo.right - tela.left) / escalaX + 4, 0, largura);
    const topo = limitar((retangulo.top - tela.top) / escalaY - 4, 0, altura);
    const base = limitar((retangulo.bottom - tela.top) / escalaY + 4, 0, altura);
    const raio = Math.max(12, Number.parseFloat(getComputedStyle(alvo).borderRadius) || 0);
    Object.assign(recorte.style, {
      left: `${esquerda}px`, top: `${topo}px`,
      width: `${direita - esquerda}px`, height: `${base - topo}px`,
      borderRadius: `${raio}px`,
    });

    const rolagemPopup = caixa.scrollTop;
    const rolagemConteudo = corpo.scrollTop;
    caixa.style.maxWidth = '';
    caixa.style.maxHeight = '';
    const larguraIdeal = caixa.offsetWidth;
    const alturaIdeal = Math.max(caixa.offsetHeight, caixa.scrollHeight)
      + (largo ? corpo.scrollHeight - corpo.clientHeight : 0);
    const vertical = [
      { lado: 'baixo', largura: largura - 2 * margem, altura: altura - base - distancia - margem },
      { lado: 'cima', largura: largura - 2 * margem, altura: topo - distancia - margem },
    ];
    const espaco = largo ? vertical : [
      { lado: 'direita', largura: largura - direita - distancia - margem, altura: altura - 2 * margem },
      { lado: 'esquerda', largura: esquerda - distancia - margem, altura: altura - 2 * margem },
      ...vertical,
    ];
    const posicao = espaco.find((opcao) => opcao.largura >= larguraIdeal && opcao.altura >= alturaIdeal)
      ?? espaco.reduce((melhor, opcao) => (
        Math.max(0, opcao.largura) * Math.max(0, opcao.altura) >
        Math.max(0, melhor.largura) * Math.max(0, melhor.altura) ? opcao : melhor
      ));

    caixa.style.maxWidth = `${posicao.largura}px`;
    // Em telas baixas, mantenha as ações acessíveis e deixe apenas o conteúdo rolar.
    caixa.style.maxHeight = `${largo && alturaIdeal > posicao.altura ? altura - 2 * margem : posicao.altura}px`;
    const w = caixa.offsetWidth;
    const h = caixa.offsetHeight;
    const x = posicao.lado === 'direita' ? direita + distancia
      : posicao.lado === 'esquerda' ? esquerda - distancia - w : (esquerda + direita - w) / 2;
    const y = posicao.lado === 'baixo' ? base + distancia
      : posicao.lado === 'cima' ? topo - distancia - h : (topo + base - h) / 2;
    caixa.style.left = `${limitar(x, margem, largura - w - margem)}px`;
    caixa.style.top = `${limitar(y, margem, altura - h - margem)}px`;
    if (caixa.scrollTop !== rolagemPopup) caixa.scrollTop = rolagemPopup;
    if (corpo.scrollTop !== rolagemConteudo) corpo.scrollTop = rolagemConteudo;
  }

  atualizarPosicao = posicionar;
  posicionar();
  const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(posicionar);
  observador?.observe(area);
  if (alvo) observador?.observe(alvo);
  const transicoes = new Set();
  let quadro = null;

  // Transformações visuais mudam o retângulo do alvo sem disparar o ResizeObserver.
  function acompanharTransicoes() {
    posicionar();
    quadro = transicoes.size ? window.requestAnimationFrame(acompanharTransicoes) : null;
  }

  function agendarPosicao() {
    if (quadro === null) quadro = window.requestAnimationFrame(acompanharTransicoes);
  }

  function mudouTransicao(evento) {
    if (evento.target !== alvo || evento.pseudoElement) return;
    if (!['transform', 'scale', 'translate', 'rotate'].includes(evento.propertyName)) return;
    if (evento.type === 'transitionrun') transicoes.add(evento.propertyName);
    else transicoes.delete(evento.propertyName);
    agendarPosicao();
  }

  const eventosTransicao = ['transitionrun', 'transitionend', 'transitioncancel'];
  const eventosInteracao = ['pointerenter', 'pointerleave', 'pointerdown', 'pointerup', 'pointercancel', 'focusin', 'focusout'];
  for (const evento of eventosTransicao) alvo?.addEventListener(evento, mudouTransicao);
  for (const evento of eventosInteracao) alvo?.addEventListener(evento, agendarPosicao);
  window.addEventListener('resize', posicionar);
  function acompanharRolagem(evento) {
    const origem = evento.target;
    if (origem === window || origem === document || (origem instanceof Element && origem.contains(alvo))) {
      posicionar();
    }
  }
  window.addEventListener('scroll', acompanharRolagem, true);
  function fecharPeloTeclado(evento) {
    if (evento.key === 'Escape' && !evento.defaultPrevented) emit('fechar');
  }
  window.addEventListener('keydown', fecharPeloTeclado);
  limpar(() => {
    atualizarPosicao = undefined;
    observador?.disconnect();
    for (const evento of eventosTransicao) alvo?.removeEventListener(evento, mudouTransicao);
    for (const evento of eventosInteracao) alvo?.removeEventListener(evento, agendarPosicao);
    if (quadro !== null) window.cancelAnimationFrame(quadro);
    window.removeEventListener('resize', posicionar);
    window.removeEventListener('scroll', acompanharRolagem, true);
    window.removeEventListener('keydown', fecharPeloTeclado);
  });
}, { flush: 'post' });

watchEffect(async () => {
  const alvo = props.alvo;
  const caixa = popup.value;
  const focarPopup = props.focarPopup;
  if (!caixa) return;
  await nextTick();
  if (!caixa.isConnected) return;
  if (focarPopup) {
    alvo?.scrollIntoView?.({ block: 'nearest' });
    caixa.focus({ preventScroll: true });
  } else {
    (alvo?.querySelector('input') ?? alvo ?? caixa).focus({ preventScroll: false });
  }
}, { flush: 'post' });
</script>

<template>
  <div ref="camada" class="tutorial-camada">
    <div ref="sombra" class="tutorial-sombra" :class="{ 'tutorial-sombra-total': !alvo }" aria-hidden="true"></div>
    <section
      ref="popup"
      class="tutorial-popup"
      :class="{ 'tutorial-popup-ancorado': alvo, 'tutorial-popup-largo': largo }"
      :role="alvo ? 'region' : 'dialog'"
      :aria-modal="alvo ? undefined : true"
      aria-labelledby="tutorial-etapa-titulo"
      aria-describedby="tutorial-etapa-texto"
      tabindex="-1"
    >
      <h2 id="tutorial-etapa-titulo">{{ titulo }}</h2>
      <div id="tutorial-etapa-texto" ref="conteudo" class="tutorial-conteudo" :tabindex="largo ? 0 : undefined"><slot /></div>
      <progress :value="progresso" max="100" aria-label="Progresso do tutorial"></progress>
      <div class="tutorial-acoes">
        <button type="button" class="tutorial-sair" @click="emit('fechar')">{{ acaoFechar }}</button>
        <button v-if="acao" type="button" class="btn" @click="emit('avancar')">{{ acao }}</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tutorial-camada { position: fixed; z-index: 4; inset: 0; display: grid; place-items: center; isolation: isolate; pointer-events: none; }
.tutorial-sombra { position: absolute; box-shadow: 0 0 0 100vmax rgb(12 18 17 / 72%); }
.tutorial-sombra-total { inset: 0; background: rgb(12 18 17 / 72%); }
.tutorial-popup {
  position: relative;
  z-index: 1;
  display: grid;
  gap: 10px;
  width: min(440px, calc(100% - 24px));
  max-height: calc(100% - 24px);
  overflow: auto;
  padding: 16px;
  border: 2px solid var(--cor-principal);
  border-radius: 16px;
  background: var(--cor-superficie);
  color: var(--cor-texto);
  font-size: calc(1rem * var(--escala-legibilidade));
  line-height: 1.45;
  overflow-wrap: anywhere;
  pointer-events: auto;
}
.tutorial-popup[role="region"] { width: min(320px, calc(100% - 24px)); }
.tutorial-popup.tutorial-popup-largo {
  width: min(780px, calc(100% - 24px));
  grid-template-rows: auto minmax(0, 1fr) auto auto;
  overflow: hidden;
}
.tutorial-popup-largo .tutorial-conteudo { overflow-y: auto; overscroll-behavior: contain; }
.tutorial-popup-ancorado { position: absolute; }
.tutorial-popup h2 { color: var(--cor-principal-escura); font-size: 1.2em; }
.tutorial-popup :deep(p + p) { margin-top: 8px; }
.tutorial-popup progress { width: 100%; height: 10px; accent-color: var(--cor-principal); }
.tutorial-acoes { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.tutorial-acoes .btn, .tutorial-sair { padding: 6px 10px; font: inherit; }
.tutorial-sair { background: transparent; border: 0; color: var(--cor-principal-escura); text-decoration: underline; cursor: pointer; }
</style>
