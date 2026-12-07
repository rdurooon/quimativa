<script setup>
import { computed, ref } from 'vue';
import { BookOpen, ClipboardList, FlaskConical, History, Keyboard, Timer, Trophy } from '@lucide/vue';
import TutorialSpotlight from './TutorialSpotlight.vue';
import { tocarClique } from '../services/audio';

const props = defineProps({ alvos: { type: Array, required: true } });
const emit = defineEmits(['continuar', 'finalizar']);
const etapas = [
  { titulo: 'A questão', acao: 'Ver como responder', progresso: 87, icone: FlaskConical,
    texto: 'Observe a imagem da molécula, leia o enunciado e compare as alternativas.' },
  { titulo: 'Alternativas', acao: 'Ver o cronômetro', progresso: 90, icone: Keyboard,
    texto: 'Clique em uma alternativa ou pressione o número que aparece nela, de 1 a 4.' },
  { titulo: 'Cronômetro', acao: 'Ver o placar', progresso: 93, icone: Timer,
    texto: 'A barra mostra o tempo restante. Ela começa a correr quando você voltar à partida. Se o tempo acabar, a equipe perde uma vida.' },
  { titulo: 'Equipe e placar', acao: 'Ver últimos detalhes', progresso: 96, icone: ClipboardList,
    texto: 'O selo Respondendo mostra de quem é a vez. O placar acompanha os pontos, as vidas e a sequência de acertos de cada equipe.' },
  { titulo: 'Tutorial concluído', acao: 'Continuar a partida', progresso: 100 },
];
const indice = ref(0);
const ultimaEtapa = computed(() => indice.value === etapas.length - 1);
const etapa = computed(() => etapas[indice.value]);

function avancar() {
  void tocarClique();
  if (ultimaEtapa.value) emit('continuar');
  else indice.value++;
}
</script>

<template>
  <TutorialSpotlight
    :alvo="alvos[indice] ?? null"
    :titulo="etapa.titulo"
    :progresso="etapa.progresso"
    :acao="etapa.acao"
    :acao-fechar="ultimaEtapa ? 'Finalizar tutorial' : 'Sair do tutorial'"
    focar-popup
    @avancar="avancar"
    @fechar="emit('finalizar')"
  >
    <div v-if="!ultimaEtapa" class="questao-dica">
      <component :is="etapa.icone" aria-hidden="true" />
      <p>{{ etapa.texto }}</p>
    </div>
    <div v-else class="questao-dicas-finais">
      <p class="questao-dica"><BookOpen aria-hidden="true" /><span>Depois de responder, veja a resposta correta e confira a justificativa.</span></p>
      <p class="questao-dica"><Trophy aria-hidden="true" /><span>O primeiro acerto da sequência vale 100 pontos. Os acertos seguintes rendem bônus.</span></p>
      <p class="questao-dica"><History aria-hidden="true" /><span>Esta partida de treino fica fora do histórico.</span></p>
      <p><strong>Quer continuar a partida ou finalizar o tutorial e voltar ao menu?</strong></p>
    </div>
  </TutorialSpotlight>
</template>

<style scoped>
.questao-dicas-finais { display: grid; gap: 8px; }
.questao-dicas-finais p { margin: 0; }
.questao-dica { display: flex; align-items: flex-start; gap: 8px; }
.questao-dica svg { width: 1.2em; height: 1.2em; flex: none; color: var(--cor-principal-escura); }
</style>
