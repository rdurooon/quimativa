<script setup>
import { useId } from 'vue';
import DicaConfiguracao from './DicaConfiguracao.vue';

const modelo = defineModel();
const grupo = useId();
defineProps({
  rotulo: { type: String, required: true },
  opcoes: { type: Array, required: true },
  icone: { type: [Object, Function], default: null },
  ajuda: { type: String, default: '' },
});
</script>

<template>
  <fieldset class="campo-opcoes" :aria-labelledby="`${grupo}-rotulo`">
    <legend class="campo-rotulo">
      <span class="rotulo-conteudo">
        <component :is="icone" v-if="icone" class="rotulo-icone" aria-hidden="true" />
        <span :id="`${grupo}-rotulo`">{{ rotulo }}</span>
        <DicaConfiguracao v-if="ajuda" :rotulo="rotulo" :texto="ajuda" />
      </span>
    </legend>
    <div class="opcoes">
      <label
        v-for="item in opcoes"
        :key="item.value"
        class="opcao"
        :class="{ 'opcao-ativa': modelo === item.value }"
        :style="{ '--cor-opcao': item.cor, '--cor-texto-opcao': item.corTexto }"
      >
        <input v-model="modelo" class="sr-only" type="radio" :name="grupo" :value="item.value" />
        <slot :item="item">{{ item.name }}</slot>
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.campo-opcoes {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.campo-rotulo {
  float: left;
  padding: 0;
  color: var(--cor-texto-secundario);
  font-size: 1.25rem;
  font-weight: 800;
}
.rotulo-conteudo {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.rotulo-icone { flex: none; width: 1em; height: 1em; color: var(--cor-principal-escura); }
.opcoes {
  display: flex;
  max-width: 100%;
  overflow-x: auto;
  border: 3px solid #9ba5a0;
  border-radius: 16px;
}
.opcao {
  position: relative;
  display: grid;
  place-items: center;
  flex: 1 0 auto;
  min-width: var(--largura-opcao, 136px);
  padding: 8px 16px;
  color: var(--cor-texto-secundario);
  font-size: 1.2rem;
  font-weight: 800;
  text-align: center;
  cursor: pointer;
  background-color: transparent;
  transition: background-color 320ms var(--easing-suave), color 320ms var(--easing-suave);
}
.opcao + .opcao { border-left: 3px solid #9ba5a0; }
.opcao-ativa {
  color: var(--cor-texto-opcao, var(--cor-texto-claro));
  background-color: var(--cor-opcao, var(--cor-principal));
}
.opcao:has(input:focus-visible) {
  box-shadow: inset 0 0 0 2px var(--cor-superficie), inset 0 0 0 4px var(--cor-principal-escura);
}

@media (prefers-reduced-motion: reduce) {
  .opcao { transition: none; }
}
</style>
