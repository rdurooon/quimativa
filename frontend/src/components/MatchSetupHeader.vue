<script setup>
import { ArrowLeft } from '@lucide/vue';

const logo = new URL('../../assets/quimativa-logo.png', import.meta.url).href;
defineProps({
  titulo: { type: String, required: true },
  icone: { type: [Object, Function], required: true },
  voltarPara: { type: String, required: true },
});
defineEmits(['voltar']);
</script>

<template>
  <header class="inscricao-cabecalho">
    <img :src="logo" class="inscricao-logo" alt="" />
    <h1><component :is="icone" aria-hidden="true" /> {{ titulo }}</h1>
    <button class="inscricao-voltar" type="button" :aria-label="voltarPara" @click="$emit('voltar')">
      <ArrowLeft aria-hidden="true" /> Voltar
    </button>
  </header>
</template>

<style scoped>
.inscricao-cabecalho {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
}
.inscricao-logo { width: clamp(50px, 6cqw, 74px); opacity: .25; }
.inscricao-cabecalho h1 {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: calc(clamp(1.25rem, 2.45cqw, 2rem) * var(--escala-legibilidade));
}
.inscricao-cabecalho h1 svg { width: 1.45em; height: 1.45em; }
.inscricao-voltar {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px clamp(10px, 2.5cqw, 34px);
  border: 2px solid var(--cor-principal);
  border-radius: 999px;
  background: var(--cor-superficie);
  color: inherit;
  font: 700 calc(1rem * var(--escala-legibilidade)) var(--fonte);
  cursor: pointer;
}
.inscricao-voltar:hover { background: var(--cor-fundo); }
.inscricao-voltar svg { width: 1.1em; height: 1.1em; }

@container partida (max-width: 440px) {
  .inscricao-cabecalho { grid-template-columns: 1fr auto; }
  .inscricao-logo { display: none; }
  .inscricao-cabecalho h1 svg { display: none; }
}
</style>
