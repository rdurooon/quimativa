<template>
  <section class="encaixe-partida" tabindex="0">
    <div class="encaixe-conteudo">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.encaixe-partida {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  overflow-wrap: anywhere;
  padding: 5px;
}
.encaixe-conteudo {
  flex: none;
  margin-block: auto;
  min-width: 0;
}
</style>
