<script setup>
import { ref } from 'vue';
import { Accessibility, ExternalLink, Info, Monitor, RotateCcw, Volume2 } from '@lucide/vue';
import ControleDeslizante from './ControleDeslizante.vue';
import PopupTemplate from './PopupTemplate.vue';
import { testarSom } from '../services/audio';
import {
  atualizarPreferencia, erroPreferencias, preferencias, restaurarPreferencias, tentarSalvarOuCarregarPreferencias,
} from '../services/preferencias';

defineProps({ open: Boolean });
defineEmits(['close']);
const confirmarRestauracao = ref(false);
const restauradas = ref(false);
const sons = [
  ['somCronometro', 'Aviso sonoro do cronômetro'],
  ['somNavegacao', 'Navegação e seleções'],
  ['somSorteio', 'Sorteio de equipes e minijogos'],
  ['somRespostas', 'Questões e respostas'],
  ['somAbertura', 'Animação de abertura'],
  ['somResultados', 'Desafio supremo e resultado final'],
];

function atualizar(chave, valor) {
  restauradas.value = false;
  atualizarPreferencia(chave, valor);
}

function restaurar() {
  restaurarPreferencias();
  confirmarRestauracao.value = false;
  restauradas.value = true;
}

function ativarCheckbox(evento) {
  if (!evento.repeat && evento.target.matches('input[type="checkbox"]')) {
    evento.preventDefault();
    evento.target.click();
  }
}
</script>

<template>
  <PopupTemplate
    :open="open"
    title="Configurações"
    size="configuracoes"
    content-class="popup-conteudo-rolavel"
    @close="$emit('close')"
  >
    <div class="preferencias" @keydown.enter="ativarCheckbox">
      <div v-if="erroPreferencias" class="preferencias-erro" role="alert">
        {{ erroPreferencias }}
        <button class="preferencias-botao" type="button" @click="tentarSalvarOuCarregarPreferencias">Tentar novamente</button>
      </div>

      <section class="preferencias-secao" aria-labelledby="preferencias-audio">
        <h2 id="preferencias-audio"><Volume2 aria-hidden="true" /> Áudio</h2>
        <div class="volume">
          <div>
            <span class="preferencias-rotulo">Volume geral</span>
            <ControleDeslizante
              :model-value="preferencias.volume"
              rotulo="Volume geral"
              unidade="%"
              :minimo="0"
              :maximo="100"
              @update:model-value="atualizar('volume', $event)"
            />
          </div>
          <button class="preferencias-botao" type="button" :disabled="preferencias.volume === 0" @click="testarSom">
            Testar som
          </button>
        </div>
        <fieldset>
          <legend class="preferencias-rotulo">Sons ativos</legend>
          <div class="preferencias-grade">
            <label v-for="[chave, nome] in sons" :key="chave" class="preferencias-check">
              <input type="checkbox" :checked="preferencias[chave]" @change="atualizar(chave, $event.target.checked)" />
              {{ nome }}
            </label>
          </div>
        </fieldset>
      </section>

      <section class="preferencias-secao" aria-labelledby="preferencias-partida">
        <h2 id="preferencias-partida"><Accessibility aria-hidden="true" /> Acessibilidade e partidas</h2>
        <div class="preferencias-grade">
          <label class="preferencias-campo">
            <span class="preferencias-rotulo">Tamanho de textos e ícones</span>
            <select :value="preferencias.tamanhoPartida" @change="atualizar('tamanhoPartida', $event.target.value)">
              <option value="padrao">Padrão</option>
              <option value="maior">Maior (115%)</option>
              <option value="grande">Grande (130%)</option>
            </select>
          </label>
          <label class="preferencias-campo">
            <span class="preferencias-rotulo">Movimento</span>
            <select :value="preferencias.movimento" @change="atualizar('movimento', $event.target.value)">
              <option value="sistema">Seguir o sistema</option>
              <option value="reduzido">Reduzido</option>
              <option value="completo">Completo</option>
            </select>
          </label>
          <label class="preferencias-campo">
            <span class="preferencias-rotulo">Avanço da justificativa</span>
            <select :value="preferencias.justificativa" @change="atualizar('justificativa', $event.target.value)">
              <option value="automatica">Automático (10 segundos)</option>
              <option value="manual">Manual</option>
            </select>
          </label>
          <label class="preferencias-check preferencias-contraste">
            <input type="checkbox" :checked="preferencias.altoContraste" @change="atualizar('altoContraste', $event.target.checked)" />
            Alto contraste
          </label>
        </div>
      </section>

      <section class="preferencias-secao" aria-labelledby="preferencias-inicio">
        <h2 id="preferencias-inicio"><Monitor aria-hidden="true" /> Inicialização</h2>
        <div class="preferencias-grade">
          <label class="preferencias-campo">
            <span class="preferencias-rotulo">Modo de exibição ao abrir</span>
            <select :value="preferencias.janela" @change="atualizar('janela', $event.target.value)">
              <option value="janela">Sempre abrir em modo janela</option>
              <option value="tela-cheia">Sempre abrir em tela cheia</option>
              <option value="lembrar">Lembrar o último estado</option>
            </select>
          </label>
          <label class="preferencias-check preferencias-contraste">
            <input type="checkbox" :checked="preferencias.pularAbertura" @change="atualizar('pularAbertura', $event.target.checked)" />
            Pular a abertura
          </label>
        </div>
      </section>

      <section class="preferencias-secao" aria-labelledby="preferencias-sobre">
        <h2 id="preferencias-sobre"><Info aria-hidden="true" /> Sobre</h2>
        <div class="preferencias-rodape">
          <div>
            <span>Quimativa · v0.12.0a</span>
            <a href="https://github.com/rdurooon/quimativa" target="_blank" rel="noopener noreferrer">
              Repositório no GitHub <ExternalLink aria-hidden="true" />
            </a>
          </div>
          <button class="preferencias-botao" type="button" @click="confirmarRestauracao = true">
            <RotateCcw aria-hidden="true" /> Restaurar preferências
          </button>
        </div>
        <span v-if="restauradas && !erroPreferencias" role="status">Preferências restauradas.</span>
      </section>
    </div>
  </PopupTemplate>
  <PopupTemplate
    :open="confirmarRestauracao"
    title="Restaurar preferências?"
    description="Os controles de Configurações voltarão aos valores iniciais."
    :show-close="false"
    size="confirm"
    @close="confirmarRestauracao = false"
  >
    <div class="popup-acoes">
      <button class="popup-acao popup-acao-cancelar" type="button" @click="confirmarRestauracao = false">Cancelar</button>
      <button class="popup-acao popup-acao-confirmar" type="button" @click="restaurar">Restaurar</button>
    </div>
  </PopupTemplate>
</template>

<style scoped>
.preferencias {
  display: grid;
  flex: 1;
  min-height: 0;
  align-content: start;
  gap: 14px;
  overflow-y: auto;
  padding: 4px clamp(14px, 2.5cqw, 30px) 22px;
  scroll-padding-block: 12px;
  text-align: left;
  font-size: calc(1.05rem * var(--escala-legibilidade));
  overflow-wrap: anywhere;
}
.preferencias-secao {
  display: grid;
  gap: 14px;
  padding: clamp(14px, 2cqw, 22px);
  border: 1px solid var(--cor-linha);
  border-radius: 14px;
  background: var(--cor-fundo);
}
.preferencias-secao h2 {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--cor-principal-escura);
  font-size: 1.15em;
}
.preferencias svg { width: 1.1em; height: 1.1em; flex: none; }
.preferencias-rotulo { display: block; margin-bottom: 6px; font-weight: 700; }
.preferencias-grade { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 18px; }
.preferencias fieldset { border: 0; min-width: 0; }
.preferencias-check {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 46px;
  padding: 6px 10px;
  border: 2px solid var(--cor-controle);
  border-radius: 8px;
  background: var(--cor-superficie);
  cursor: pointer;
}
.preferencias-check input { width: 1.25em; height: 1.25em; font: inherit; flex: none; accent-color: var(--cor-principal); }
.preferencias-contraste { align-self: end; }
.preferencias select, .preferencias-botao {
  min-height: 46px;
  padding: 6px 11px;
  border: 2px solid var(--cor-controle);
  border-radius: 8px;
  background: var(--cor-superficie);
  color: var(--cor-texto);
  font: inherit;
}
.preferencias select { width: 100%; }
.volume, .preferencias-rodape, .preferencias-erro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.volume > div { flex: 1 1 230px; }
.preferencias-botao, .preferencias-rodape a {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--cor-principal-escura);
  font-weight: 700;
}
.preferencias-botao { cursor: pointer; }
.preferencias-botao:hover:not(:disabled) { border-color: var(--cor-principal); }
.preferencias-botao:disabled { opacity: .6; cursor: default; }
.preferencias-rodape > div { display: grid; gap: 4px; }
.preferencias-erro { color: var(--cor-vermelho-escuro); }
@container aplicativo (max-width: 700px) {
  .preferencias-grade { grid-template-columns: minmax(0, 1fr); }
}
</style>
