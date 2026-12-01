<script setup>
const valor = defineModel({ type: Number, required: true });
defineProps({
  rotulo: { type: String, required: true },
  unidade: { type: String, required: true },
  minimo: { type: Number, required: true },
  maximo: { type: Number, required: true },
});
</script>

<template>
  <label class="controle-deslizante">
    <span class="sr-only">{{ rotulo }}</span>
    <input
      v-model.number="valor"
      type="range"
      :min="minimo"
      :max="maximo"
      step="1"
      :aria-valuetext="`${valor} ${unidade}`"
    />
    <span class="valor" aria-hidden="true">{{ valor }} {{ unidade }}</span>
  </label>
</template>

<style scoped>
.controle-deslizante {
  display: flex;
  align-items: center;
  gap: 16px;
  width: min(100%, 460px);
}
input {
  flex: 1;
  min-width: 0;
  accent-color: var(--cor-principal);
  cursor: pointer;
}
.valor {
  min-width: 7ch;
  color: var(--cor-principal-escura);
  font-weight: 700;
}
</style>
