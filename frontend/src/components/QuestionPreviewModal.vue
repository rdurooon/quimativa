<script setup>
import { computed } from "vue";
import PopupTemplate from "./PopupTemplate.vue";
import { DIFICULDADES } from "../services/configuracaoPartida";
import { preferencias } from "../services/preferencias";
import { destacarRegiao } from "../utils/svgDestaque";
import { gabaritoDaQuestao, opcoesDaQuestao } from "../utils/questao";

const props = defineProps({
  open: { type: Boolean, default: false },
  // Questão com payload e assets ({ id: { data_uri } }).
  questao: { type: Object, default: null },
  // Opções escolhidas pela equipe; null fora do histórico.
  resposta: { type: Array, default: null },
});

defineEmits(["close"]);

const payload = computed(() => props.questao?.payload ?? {});
const imagem = (id) => props.questao?.assets?.[id]?.data_uri;
const estrutura = computed(() =>
  destacarRegiao(
    imagem(payload.value.molecule_asset_id),
    payload.value.highlight?.region_id,
    preferencias.altoContraste,
  ),
);
const dificuldade = computed(
  () =>
    props.questao?.difficulty_name ??
    DIFICULDADES.find(({ value }) => value === props.questao?.difficulty)?.name,
);

const opcoes = computed(() => {
  const gabarito = gabaritoDaQuestao(payload.value);
  const ordenacao = Boolean(payload.value.correct_order);
  return opcoesDaQuestao(payload.value, props.questao?.option_order).map((opcao) => {
    const certa = gabarito.indexOf(opcao.id);
    const escolhida = props.resposta?.indexOf(opcao.id) ?? -1;
    return {
      ...opcao,
      correta: certa !== -1,
      rotuloCorreta: ordenacao ? `${certa + 1}º` : "Correta",
      escolhida: escolhida !== -1,
      rotuloEscolha: ordenacao
        ? `Equipe marcou: ${escolhida + 1}º`
        : "Resposta da equipe",
      errou: escolhida !== -1 && (ordenacao ? escolhida !== certa : certa === -1),
    };
  });
});
</script>

<template>
  <PopupTemplate
    :open="open"
    title="Pré-visualização da questão"
    content-class="popup-conteudo-rolavel"
    @close="$emit('close')"
  >
    <div v-if="questao" class="popup-rolagem" tabindex="0">
      <p class="previa-detalhes">
        <span class="previa-minigame">{{ questao.minigame_name }}</span>
        <span>Dificuldade: {{ dificuldade }}</span>
      </p>
      <h2 class="previa-enunciado">{{ questao.statement }}</h2>
      <img
        v-if="estrutura"
        class="previa-molecula"
        :class="{ 'previa-molecula-destacada': payload.highlight?.region_id }"
        :src="estrutura"
        alt="Estrutura molecular da questão"
      />
      <p v-else-if="payload.molecule_asset_id" class="previa-sem-imagem">
        Imagem indisponível
      </p>

      <ul
        class="previa-opcoes"
        :class="{ 'previa-opcoes-tres': questao.minigame_type === 'find_difference' && opcoes.length === 3 }"
      >
        <li
          v-for="(opcao, indice) in opcoes"
          :key="opcao.id"
          class="previa-opcao"
          :class="{
            'previa-opcao-correta': opcao.correta,
            'previa-opcao-errada': opcao.errou,
          }"
        >
          <img
            v-if="imagem(opcao.asset_id)"
            :src="imagem(opcao.asset_id)"
            :alt="`Estrutura da opção ${indice + 1}`"
          />
          <span v-else-if="opcao.asset_id" class="previa-sem-imagem">
            Imagem indisponível
          </span>
          <span v-if="opcao.label || opcao.content">
            {{ opcao.label || opcao.content }}
          </span>
          <small v-if="opcao.supplementary_text">
            {{ opcao.supplementary_text }}
          </small>
          <strong v-if="opcao.correta" class="previa-selo">
            {{ opcao.rotuloCorreta }}
          </strong>
          <strong
            v-if="opcao.escolhida"
            class="previa-selo previa-selo-equipe"
          >
            {{ opcao.rotuloEscolha }}
          </strong>
        </li>
      </ul>

      <section v-if="questao.explanation" class="previa-justificativa">
        <h3>Justificativa</h3>
        <p>{{ questao.explanation }}</p>
      </section>
    </div>
  </PopupTemplate>
</template>

<style scoped>
.previa-detalhes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  font-weight: 700;
}

.previa-minigame {
  padding: 2px 12px;
  border-radius: 999px;
  color: var(--cor-texto-claro);
  background: var(--cor-azul-petroleo);
}

.previa-enunciado {
  color: var(--cor-texto);
  font-size: 1.35rem;
  overflow-wrap: anywhere;
}

.previa-molecula {
  width: 100%;
  height: 200px;
  object-fit: contain;
}

.previa-opcoes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.previa-opcoes-tres {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}

.previa-opcoes-tres > .previa-opcao {
  grid-column: span 2;
}

.previa-opcoes-tres > .previa-opcao:last-child {
  grid-column: 2 / span 2;
}

.previa-opcao {
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 8px;
  min-height: 72px;
  padding: 14px;
  border: 3px solid var(--cor-linha);
  border-radius: 16px;
  color: var(--cor-texto);
  font-weight: 700;
  text-align: center;
  overflow-wrap: anywhere;
}

.previa-opcao img {
  width: 100%;
  height: 130px;
  object-fit: contain;
}

.previa-opcao-correta {
  border-color: var(--cor-principal);
}

.previa-opcao-errada {
  border-color: #d11a1a;
}

.previa-selo {
  padding: 2px 14px;
  border-radius: 999px;
  color: var(--cor-texto-claro);
  background: var(--cor-principal);
  font-size: 0.95rem;
}

.previa-selo-equipe {
  background: var(--cor-azul-petroleo);
}

.previa-opcao-errada .previa-selo-equipe {
  background: #d11a1a;
}

.previa-sem-imagem {
  color: var(--cor-texto-secundario);
  font-weight: 600;
}

.previa-justificativa h3 {
  color: var(--cor-principal);
}

:root[data-contraste="alto"] .previa-molecula:not(.previa-molecula-destacada),
:root[data-contraste="alto"] .previa-opcao img {
  filter: grayscale(1) contrast(1.55);
}
</style>
