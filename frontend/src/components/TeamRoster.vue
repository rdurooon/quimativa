<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useSlots, watch } from 'vue';

const props = defineProps({
  alunos: { type: Array, required: true },
  equipe: { type: String, required: true },
});
const editavel = Boolean(useSlots().default);
const area = ref(null);
const lista = ref(null);
const faixa = ref(null);
const modo = ref('');
let observador;
const segmentador = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' });

const alunosNaFaixa = computed(() => {
  const alunos = [...props.alunos];
  const sorteio = crypto.getRandomValues(new Uint32Array(alunos.length));
  for (let indice = alunos.length - 1; indice > 0; indice--) {
    const outro = Math.floor(sorteio[indice] / 2 ** 32 * (indice + 1));
    [alunos[indice], alunos[outro]] = [alunos[outro], alunos[indice]];
  }
  return alunos;
});

function alinharFaixa(largura) {
  const grupos = [...faixa.value.children];
  const intervalo = document.createRange();
  const letras = [...grupos[0].children].map((nome) => {
    const texto = nome.firstChild;
    if (!texto?.length) return { inicio: 0, fim: 0 };
    const segmentos = segmentador.segment(texto.data);
    const primeira = segmentos.containing(0);
    const ultima = segmentos.containing(texto.length - 1);
    const escala = nome.currentCSSZoom || 1;
    intervalo.setStart(texto, 0);
    intervalo.setEnd(texto, primeira.segment.length);
    const inicio = intervalo.getBoundingClientRect().width / escala;
    intervalo.setStart(texto, ultima.index);
    intervalo.setEnd(texto, texto.length);
    return { inicio, fim: intervalo.getBoundingClientRect().width / escala };
  });

  // Sobrepõe metade da última letra à metade da primeira na outra linha.
  for (const grupo of grupos) {
    [...grupo.children].forEach((nome, indice) => {
      if (!indice) return;
      const margem = -(letras[indice - 1].fim + letras[indice].inicio) / 2;
      nome.style.marginInlineStart = `${margem}px`;
    });
  }
  faixa.value.style.setProperty('--largura-lista', `${largura}px`);
  faixa.value.style.setProperty('--duracao-faixa', `${grupos[0].offsetWidth / 42}s`);
}

function ajustarLista() {
  const altura = area.value.clientHeight;
  const largura = area.value.clientWidth;
  if (!altura || !largura) return;

  const itens = [...lista.value.children];
  let cabe = false;
  let colunasParaRolagem = 1;
  opcoes: for (const densidade of ['normal', 'compacta', 'reduzida']) {
    lista.value.dataset.densidade = densidade;
    for (let colunas = 1; colunas <= Math.min(3, Math.max(1, props.alunos.length)); colunas++) {
      lista.value.style.setProperty('--colunas', colunas);
      if (itens.some((item) => item.scrollWidth > item.clientWidth)) continue;
      colunasParaRolagem = Math.max(colunasParaRolagem, colunas);
      if (lista.value.offsetHeight <= altura) {
        cabe = true;
        break opcoes;
      }
    }
  }

  if (!cabe) lista.value.style.setProperty('--colunas', colunasParaRolagem);
  modo.value = cabe ? '' : (editavel ? 'rolagem' : 'faixa');
  if (faixa.value && !cabe) alinharFaixa(largura);
}

watch(() => props.alunos.map(({ nome }) => nome), ajustarLista, { flush: 'post' });
onMounted(() => {
  ajustarLista();
  if (typeof ResizeObserver === 'undefined') return;
  observador = new ResizeObserver(ajustarLista);
  observador.observe(area.value);
  observador.observe(lista.value);
  if (faixa.value) observador.observe(faixa.value);
});
onBeforeUnmount(() => observador?.disconnect());
</script>

<template>
  <div
    ref="area"
    class="lista-equipe"
    :class="[modo, { 'lista-equipe-editavel': editavel }]"
    :tabindex="modo ? 0 : undefined"
  >
    <ul ref="lista" class="lista-equipe-grade" :aria-label="`Alunos da equipe ${equipe}`">
      <li v-for="(aluno, indice) in alunos" :key="aluno.id">
        <span class="lista-equipe-nome">{{ aluno.nome }}</span>
        <slot :aluno="aluno" :posicao="indice" />
      </li>
    </ul>
    <div v-if="!editavel" ref="faixa" class="lista-equipe-faixa" aria-hidden="true">
      <div v-for="copia in 2" :key="copia" class="lista-equipe-faixa-grupo">
        <span v-for="aluno in alunosNaFaixa" :key="aluno.id">{{ aluno.nome }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.lista-equipe {
  position: relative;
  width: 100%;
  min-width: 0;
  min-height: 0;
  flex: 1 1 0;
  overflow: hidden;
  line-height: 1.3;
}
.lista-equipe-grade {
  display: grid;
  grid-template-columns: repeat(var(--colunas, 1), minmax(0, 1fr));
  gap: .2em .65em;
  list-style: none;
  margin: 0;
  padding: 0;
  text-align: left;
}
.lista-equipe-grade[data-densidade="compacta"] {
  gap: .12em .5em;
  line-height: 1.2;
}
.lista-equipe-grade[data-densidade="reduzida"] {
  gap: .06em .4em;
  line-height: 1.15;
}
.lista-equipe-grade li { display: flex; align-items: center; justify-content: space-between; gap: 4px; }
.lista-equipe-nome { min-width: min-content; overflow-wrap: normal; }
.lista-equipe-editavel { overflow: auto; scrollbar-gutter: stable; }
.rolagem { overflow: auto; }
.lista-equipe-faixa {
  display: flex;
  position: absolute;
  top: 50%;
  left: 0;
  width: max-content;
  visibility: hidden;
}
.lista-equipe-faixa-grupo {
  display: flex;
  align-items: flex-end;
  height: 2.25em;
  min-width: var(--largura-lista, 0px);
  padding-right: 1em;
  white-space: nowrap;
}
.lista-equipe-faixa-grupo > span { flex: none; }
.lista-equipe-faixa-grupo > :nth-child(even) { align-self: flex-start; }
.faixa .lista-equipe-grade { position: absolute; inset: 0 0 auto; clip-path: inset(50%); }
.faixa .lista-equipe-faixa {
  visibility: visible;
  animation: desfilar var(--duracao-faixa) linear infinite;
}
.faixa:hover .lista-equipe-faixa,
.faixa:focus-within .lista-equipe-faixa { animation-play-state: paused; }
@keyframes desfilar {
  from { transform: translate(0, -50%); }
  to { transform: translate(-50%, -50%); }
}
:root[data-movimento="reduzido"] .faixa { overflow: auto; }

:root[data-movimento="reduzido"] .faixa .lista-equipe-grade { position: static; clip-path: none; }

:root[data-movimento="reduzido"] .faixa .lista-equipe-faixa { visibility: hidden; animation: none; }
</style>
