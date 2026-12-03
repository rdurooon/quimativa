<script setup>
import { historicosComFalha } from '../services/historicoPartida';
</script>

<template>
  <aside v-if="historicosComFalha.size" class="aviso-historico" aria-label="Gravação do histórico">
    <p v-for="historico in historicosComFalha" :key="historico.id" role="status">
      {{ historico.estado === 'gravando' ? 'Salvando histórico…' : 'Não foi possível salvar o histórico da partida.' }}
      <button class="popup-acao popup-acao-cancelar" type="button"
        :disabled="historico.estado === 'gravando'" :title="historico.erro" @click="historico.tentar()">
        Tentar novamente
      </button>
    </p>
  </aside>
</template>

<style scoped>
.aviso-historico {
  position: fixed;
  inset: auto 1rem 1rem auto;
  z-index: 5;
  max-width: calc(100% - 2rem);
  padding: .5rem .75rem;
  border-radius: .5rem;
  background: var(--cor-superficie);
  color: var(--cor-texto);
}
.aviso-historico p { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
</style>
