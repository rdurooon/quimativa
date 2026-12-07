<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { Dice5, Flag, Gauge, Heart, Plus, Timer, Trophy, UsersRound, X } from '@lucide/vue';
import { useRoute, useRouter } from 'vue-router';
import PopupTemplate from '../components/PopupTemplate.vue';
import FirstTeamDraw from '../components/FirstTeamDraw.vue';
import MinigameDraw from '../components/MinigameDraw.vue';
import MatchQuestion from '../components/MatchQuestion.vue';
import MatchResults from '../components/MatchResults.vue';
import MatchSetupHeader from '../components/MatchSetupHeader.vue';
import TeamRoster from '../components/TeamRoster.vue';
import TutorialSpotlight from '../components/TutorialSpotlight.vue';
import { tocarClique } from '../services/audio';
import { DIFICULDADES, PADRAO } from '../services/configuracaoPartida';
import { criarHistorico } from '../services/historicoPartida';
import { GAME_TRANSITION, initializeTransition } from '../services/transition';
import { aplicarResultado, avancarOrdem, classificarEquipes, desbloqueouDesafio, prepararCiclo, selecionarMinigameDoTurno, sortearQuestao, tempoDoTurno } from '../services/partidaRapida';
import { opcoesDaQuestao } from '../utils/questao';

const props = defineProps({ configurada: Boolean });
const router = useRouter();
const route = useRoute();
const rascunho = props.configurada ? router.options.history.state?.configuracaoPartida : undefined;
const configuracao = props.configurada ? rascunho?.configuracao : PADRAO;
const letras = ['A', 'B', 'C', 'D'];
const equipes = ref([{ letra: 'A', alunos: [] }, { letra: 'B', alunos: [] }]);
const nomes = reactive({});
const aviso = ref('');
const inscricaoConfirmada = ref(false);
const confirmandoSaida = ref(false);
const partida = ref(null);
const animacaoAtiva = ref(false);
const partidaDeTreino = !props.configurada && route.query.tutorial === '1';
const tutorialAtivo = ref(partidaDeTreino);
const guiaMinigamesConcluido = ref(false);
const regrasExplicadas = ref(false);
const inscricao = ref(null);
const minimoTutorial = 2;
const equipeTutorial = computed(() => equipes.value.find(({ alunos }) => alunos.length < minimoTutorial));
const etapaTutorial = computed(() => {
  if (!tutorialAtivo.value) return '';
  if (!regrasExplicadas.value) return 'regras';
  return equipeTutorial.value?.letra ?? 'comecar';
});
const alvoTutorial = computed(() => inscricao.value?.querySelector(
  etapaTutorial.value === 'comecar' ? '.inscricao-comecar'
    : `[data-equipe="${etapaTutorial.value}"]`,
) ?? null);
const dificuldadePadrao = DIFICULDADES.find(({ value }) => value === PADRAO.dificuldade).name;
const etapa = computed(() => partida.value?.etapa ?? 'inscricao');
const podeSair = computed(() => !tutorialAtivo.value && ['equipe', 'minigame', 'questao'].includes(etapa.value));
const equipeDaVez = computed(() => partida.value?.ordem[partida.value.indice]);
const classificacao = computed(() => {
  const { equipes = [], vencedora } = partida.value ?? {};
  return classificarEquipes(equipes, vencedora);
});
const pronto = computed(() => Boolean(configuracao) && (tutorialAtivo.value
  ? etapaTutorial.value === 'comecar'
  : equipes.value.every((equipe) => equipe.alunos.length)));
let proximoId = 0;
let transicao;
let saindo = false;
let esperaMinigame;
let avancandoAposCancelar = false;

onBeforeUnmount(() => {
  window.clearTimeout(esperaMinigame);
  void partida.value?.historico?.encerrar();
});

onMounted(() => {
  if (!configuracao) {
    void router.replace('/game');
    return;
  }
  transicao = initializeTransition(GAME_TRANSITION);
});

async function voltar(paraConfiguracao = false) {
  if (saindo) return;
  saindo = true;
  void tocarClique();
  await transicao?.cover();
  await router.push(paraConfiguracao
    ? { path: '/game', state: { configuracaoPartida: rascunho ?? null } }
    : '/menu');
  await nextTick();
  transicao?.reveal();
}

function adicionarEquipe(letra) {
  if (letras[equipes.value.length] !== letra) return;
  void tocarClique();
  equipes.value.push({ letra, alunos: [] });
  aviso.value = '';
}

function adicionarAluno(equipe) {
  if (tutorialAtivo.value && etapaTutorial.value !== equipe.letra) return;
  const nome = (nomes[equipe.letra] ?? '').trim();
  if (!nome) return;
  equipe.alunos.push({ id: ++proximoId, nome });
  nomes[equipe.letra] = '';
  aviso.value = '';
  if (tutorialAtivo.value && equipe.alunos.length < minimoTutorial) {
    alvoTutorial.value?.querySelector('input')?.focus();
  }
}

function removerAluno(equipe, indice) {
  equipe.alunos.splice(indice, 1);
  aviso.value = '';
}

function removerEquipe(letra) {
  const indice = equipes.value.findIndex((equipe) => equipe.letra === letra);
  if (indice < 2) return;
  void tocarClique();

  // Remover C também remove D, que depende de C para existir.
  const removidas = equipes.value.splice(indice);
  const alunos = removidas.flatMap((equipe) => equipe.alunos);
  removidas.forEach((equipe) => delete nomes[equipe.letra]);

  for (let i = alunos.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [alunos[i], alunos[j]] = [alunos[j], alunos[i]];
  }

  for (const aluno of alunos) {
    const menorEquipe = Math.min(...equipes.value.map((equipe) => equipe.alunos.length));
    const destinos = equipes.value.filter((equipe) => equipe.alunos.length === menorEquipe);
    const destino = destinos[Math.floor(Math.random() * destinos.length)];
    destino.alunos.push(aluno);
  }

  const mensagem = removidas.length === 2 ? 'Equipes C e D removidas.' : `Equipe ${letra} removida.`;
  aviso.value = alunos.length ? `${mensagem} Alunos redistribuídos.` : mensagem;
}

function copiarQuestao({ statement, explanation, difficulty, source_type, package: pacote, payload, assets }) {
  // A bridge devolve JSON. A cópia fica isolada da questão que o minijogo recebe.
  const usados = new Set([payload?.molecule_asset_id, ...opcoesDaQuestao(payload ?? {}).map((opcao) => opcao.asset_id)]);
  return JSON.parse(JSON.stringify({
    statement, explanation, difficulty, source_type, package: pacote, payload,
    assets: Object.fromEntries(Object.entries(assets ?? {})
      .filter(([id]) => usados.has(id))
      .map(([id, { name, data_uri }]) => [id, { name, data_uri }])),
  }));
}

function comecarPartida() {
  if (!pronto.value || partida.value) return;
  void tocarClique();
  inscricaoConfirmada.value = false;

  const primeira = Math.floor(Math.random() * equipes.value.length);
  const inscritas = equipes.value.map(({ letra }) => letra);
  const ordem = [...inscritas.slice(primeira), ...inscritas.slice(0, primeira)];
  const ciclo = prepararCiclo(null, inscritas.length);
  if (tutorialAtivo.value) {
    const identificacao = ciclo.indexOf('identification');
    [ciclo[0], ciclo[identificacao]] = [ciclo[identificacao], ciclo[0]];
  }
  const historico = partidaDeTreino ? null : criarHistorico({
    mode: props.configurada ? 'configured' : 'quick',
    settings: { ...configuracao },
    teams: ordem.map((letra) => ({
      name: letra,
      members_count: equipes.value.find((equipe) => equipe.letra === letra).alunos.length,
    })),
  });
  partida.value = {
    etapa: 'equipe',
    configuracao: Object.freeze({ ...configuracao }),
    equipes: equipes.value.map((equipe) => ({
      ...equipe, pontos: 0, sequencia: 0, vidas: configuracao.vidas, anteriores: [], saldoPorNivel: {},
    })),
    ordem,
    pendentes: ordem.slice(1),
    ciclo,
    rodada: 0,
    indice: 0,
    totalEliminadas: 0,
    historico,
  };
  void historico?.tentar();
}

function pedirInicio() {
  if (tutorialAtivo.value) {
    comecarPartida();
    return;
  }
  void tocarClique();
  inscricaoConfirmada.value = true;
}

function sairDoTutorial() {
  void voltar();
}

function pedirSaidaDaPartida() {
  if (saindo) return;
  void tocarClique();
  confirmandoSaida.value = true;
}

function cancelarSaidaDaPartida() {
  if (saindo) return;
  void tocarClique();
  confirmandoSaida.value = false;
  if (avancandoAposCancelar) {
    avancandoAposCancelar = false;
    avancarTurno();
  }
}

function confirmarSaidaDaPartida() {
  if (saindo) return;
  void partida.value?.historico?.encerrar();
  void voltar();
}

function selecionarMinigame(equipeAnterior = null) {
  if (saindo) return;
  const jogo = partida.value;
  jogo.equipeAnterior = equipeAnterior;
  jogo.minigame = selecionarMinigameDoTurno(jogo);
  jogo.etapa = 'minigame';
}

function aguardarMinigame() {
  if (saindo) return;
  window.clearTimeout(esperaMinigame);
  esperaMinigame = window.setTimeout(carregarQuestao, 1500);
}

async function carregarQuestao(desafio = false) {
  const jogo = partida.value;
  if (!jogo || jogo.carregando || saindo) return;
  const equipe = jogo.equipes.find(({ letra }) => letra === equipeDaVez.value);
  jogo.carregando = true;
  jogo.carregandoDesafio = desafio;
  try {
    const questao = await sortearQuestao(jogo.minigame, equipe.anteriores, jogo.configuracao, {
      questaoDoDesbloqueio: desafio ? jogo.questao.id : undefined,
      saldoPorNivel: equipe.saldoPorNivel,
    });
    if (partida.value !== jogo || saindo) return;
    jogo.tempo = tempoDoTurno(jogo.configuracao, equipe.sequencia);
    jogo.questao = questao;
    jogo.questaoHistorico = copiarQuestao(questao);
    jogo.turnoRespondido = false;
    jogo.questaoSuprema = desafio;
    jogo.anunciarDesafio = false;
    jogo.etapa = 'questao';
  } catch (erro) {
    if (partida.value !== jogo || saindo) return;
    jogo.erro = erro.message;
    jogo.etapa = 'erro';
  } finally {
    jogo.carregando = false;
  }
}

function registrarResultado(acertou, detalhes) {
  const jogo = partida.value;
  if (jogo.turnoRespondido || saindo) return;
  jogo.turnoRespondido = true;
  const equipe = jogo.equipes.find(({ letra }) => letra === equipeDaVez.value);
  if (!equipe.anteriores.includes(jogo.questao.id)) equipe.anteriores.push(jogo.questao.id);
  const pontosAntes = equipe.pontos;
  aplicarResultado(equipe, acertou);
  if (equipe.vidas === 0) equipe.ordemEliminacao = ++jogo.totalEliminadas;
  void jogo.historico?.registrar({
    round: jogo.rodada + 1,
    team: equipe.letra,
    minigame_type: jogo.minigame,
    question_id: jogo.questao.id,
    question: jogo.questaoHistorico,
    is_supreme: jogo.questaoSuprema,
    points: equipe.pontos - pontosAntes,
    time_limit: jogo.tempo,
    ...detalhes,
  });
  jogo.anunciarDesafio = !jogo.questaoSuprema && desbloqueouDesafio(jogo.configuracao, equipe.sequencia);
  if (jogo.questaoSuprema && acertou) jogo.vencedora = equipe.letra;
}

function mostrarResultado() {
  void partida.value.historico?.encerrar({ finalizar: true, winner: partida.value.vencedora ?? null });
  partida.value.etapa = 'resultado';
}

function avancarTurno() {
  if (saindo) return;
  if (confirmandoSaida.value) {
    avancandoAposCancelar = true;
    return;
  }
  const jogo = partida.value;
  if (jogo.vencedora) {
    mostrarResultado();
    return;
  }
  if (jogo.anunciarDesafio) {
    void carregarQuestao(true);
    return;
  }
  const equipeAnterior = equipeDaVez.value;
  if (avancarOrdem(jogo)) selecionarMinigame(equipeAnterior);
  else mostrarResultado();
}

function voltarParaInscricao() {
  void tocarClique();
  void partida.value?.historico?.encerrar();
  partida.value = null;
}
</script>

<template>
  <div class="partida-rapida-fluxo" :class="{ 'partida-com-saida': podeSair }">
    <button v-if="podeSair" class="btn btn-sair partida-sair" type="button" @click.stop="pedirSaidaDaPartida">
      Sair
    </button>
    <Transition name="troca-partida" mode="out-in" @after-enter="animacaoAtiva = true" @before-leave="animacaoAtiva = false">
      <main v-if="etapa === 'inscricao'" ref="inscricao" key="inscricao" class="inscricao">
        <MatchSetupHeader
          :inert="tutorialAtivo"
          :titulo="configurada ? 'Inscrição das equipes' : 'Iniciar partida rápida'"
          :icone="Flag"
          :voltar-para="configurada ? 'Voltar à configuração' : 'Voltar ao menu'"
          @voltar="voltar(configurada)"
        />

        <section class="inscricao-equipes" aria-label="Inscrição das equipes" :inert="etapaTutorial === 'regras'">
          <template v-for="(letra, indice) in letras" :key="letra">
            <article v-if="equipes[indice]" class="equipe" :aria-labelledby="`equipe-${letra}`">
              <button
                v-if="indice >= 2"
                class="equipe-remover"
                type="button"
                :aria-label="`Remover equipe ${letra}`"
                :title="letra === 'C' && equipes.length === 4 ? 'Remover equipes C e D' : `Remover equipe ${letra}`"
                @click="removerEquipe(letra)"
              ><X aria-hidden="true" /></button>
              <UsersRound class="equipe-icone" aria-hidden="true" />
              <h2 :id="`equipe-${letra}`">Equipe {{ letra }}</h2>
              <p class="equipe-rotulo">Alunos</p>
              <TeamRoster class="equipe-lista" :alunos="equipes[indice].alunos" :equipe="letra">
                <template #default="{ aluno, posicao }">
                  <button
                    type="button"
                    class="aluno-remover"
                    :inert="tutorialAtivo"
                    :aria-label="`Remover ${aluno.nome} da equipe ${letra}`"
                    @click="removerAluno(equipes[indice], posicao)"
                  ><X aria-hidden="true" /></button>
                </template>
              </TeamRoster>
              <form
                class="equipe-formulario"
                :data-equipe="letra"
                :inert="tutorialAtivo && etapaTutorial !== letra"
                @submit.prevent="adicionarAluno(equipes[indice])"
              >
                <input
                  v-model="nomes[letra]"
                  :aria-label="`Nome do aluno da equipe ${letra}`"
                  :aria-describedby="etapaTutorial === letra ? 'tutorial-etapa-texto' : undefined"
                  placeholder="Adicionar aluno…"
                />
                <button type="submit" :aria-label="`Adicionar aluno à equipe ${letra}`" :disabled="!nomes[letra]?.trim()">
                  <Plus aria-hidden="true" />
                </button>
              </form>
            </article>
            <button
              v-else
              class="equipe equipe-adicionar"
              type="button"
              :disabled="indice !== equipes.length"
              :inert="tutorialAtivo"
              @click="adicionarEquipe(letra)"
            >
              <UsersRound class="equipe-icone" aria-hidden="true" />
              <span>Adicionar<br />equipe {{ letra }}</span>
              <small v-if="indice !== equipes.length">Adicione a equipe C primeiro</small>
            </button>
          </template>
        </section>

        <footer class="inscricao-rodape">
          <button
            class="btn inscricao-comecar"
            type="button"
            :disabled="!pronto"
            :aria-describedby="etapaTutorial === 'comecar' && !inscricaoConfirmada ? 'tutorial-etapa-texto' : undefined"
            @click="pedirInicio"
          >
            Começar
          </button>
        </footer>
        <p class="sr-only" role="status">{{ aviso }}</p>
      </main>
      <FirstTeamDraw
        v-else-if="etapa === 'equipe'"
        key="sorteio"
        :equipes="partida.equipes"
        :primeira-equipe="partida.ordem[0]"
        :ativo="animacaoAtiva"
        :tutorial="tutorialAtivo"
        @concluido="selecionarMinigame"
      />
      <MinigameDraw
        v-else-if="etapa === 'minigame'"
        :key="`minigame-${partida.rodada}-${partida.indice}`"
        :equipes="partida.equipes"
        :equipe-ativa="equipeDaVez"
        :equipe-anterior="partida.equipeAnterior"
        :ordem-aleatoria="partida.configuracao.ordemAleatoria"
        :minigame="partida.minigame"
        :ativo="animacaoAtiva"
        :tutorial="tutorialAtivo && !guiaMinigamesConcluido"
        @selecionado="aguardarMinigame"
        @tutorial-concluido="guiaMinigamesConcluido = true"
        @sair-tutorial="sairDoTutorial"
      />
      <MatchQuestion
        v-else-if="etapa === 'questao'"
        :key="`questao-${partida.rodada}-${partida.indice}-${partida.questaoSuprema}`"
        :questao="partida.questao"
        :equipes="partida.equipes"
        :equipe-ativa="equipeDaVez"
        :tempo="partida.tempo"
        :suprema="partida.questaoSuprema"
        :anunciar-desafio="partida.anunciarDesafio"
        :ativo="animacaoAtiva"
        :tutorial="tutorialAtivo"
        :pausada="confirmandoSaida"
        @resultado="registrarResultado"
        @avancar="avancarTurno"
        @continuar-treino="tutorialAtivo = false"
        @finalizar-tutorial="sairDoTutorial"
      />
      <main v-else-if="etapa === 'erro'" key="erro" class="partida-status">
        <h1>Não foi possível abrir a questão</h1>
        <p role="alert">{{ partida.erro }}</p>
        <button class="btn" type="button" :disabled="partida.carregando" @click="tocarClique(); carregarQuestao(partida.carregandoDesafio)">Tentar novamente</button>
        <button class="btn" type="button" @click="voltarParaInscricao">Voltar à inscrição</button>
      </main>
      <MatchResults
        v-else
        key="resultado"
        :classificacao="classificacao"
        @repetir="voltarParaInscricao"
        @menu="voltar"
      />
    </Transition>

    <TutorialSpotlight
      v-if="etapa === 'inscricao' && etapaTutorial"
      :alvo="alvoTutorial"
      :titulo="etapaTutorial === 'regras' ? 'Regras da partida rápida'
        : equipeTutorial ? `Inscreva a equipe ${equipeTutorial.letra}` : 'Tudo pronto para começar'"
      :progresso="{ regras: 40, A: 48, B: 56, comecar: 64 }[etapaTutorial]"
      :acao="etapaTutorial === 'regras' ? 'Inscrever equipes' : ''"
      @avancar="tocarClique(); regrasExplicadas = true"
      @fechar="sairDoTutorial"
    >
      <template v-if="etapaTutorial === 'regras'">
        <dl class="tutorial-regras-padrao">
          <div>
            <Gauge aria-hidden="true" />
            <dt>Dificuldade</dt>
            <dd>{{ dificuldadePadrao }}</dd>
          </div>
          <div>
            <Heart aria-hidden="true" />
            <dt>Por equipe</dt>
            <dd>{{ PADRAO.vidas }} vidas</dd>
          </div>
          <div>
            <Timer aria-hidden="true" />
            <dt>Por resposta</dt>
            <dd>{{ PADRAO.tempo }} segundos</dd>
          </div>
        </dl>
        <ul class="tutorial-regras-fluxo">
          <li>
            <Dice5 aria-hidden="true" />
            <p><strong>Turnos.</strong> Um sorteio define quem começa. Depois, as equipes se alternam em minigames de química orgânica.</p>
          </li>
          <li>
            <Heart aria-hidden="true" />
            <p><strong>Pontos e vidas.</strong> Acertar soma pontos. Errar ou ficar sem tempo custa uma vida.</p>
          </li>
          <li>
            <Trophy aria-hidden="true" />
            <p><strong>Fim da partida.</strong> Após {{ PADRAO.acertosDesafio }} acertos seguidos, a equipe pode vencer acertando o Desafio Supremo. A partida também termina quando só resta uma equipe com vidas.</p>
          </li>
        </ul>
      </template>
      <template v-else-if="equipeTutorial">
        <p>Adicione dois nomes à equipe {{ equipeTutorial.letra }}, um de cada vez. Digite o nome e pressione Enter ou clique no botão de adicionar.</p>
        <p role="status">{{ equipeTutorial.alunos.length }} de {{ minimoTutorial }} nomes adicionados.</p>
      </template>
      <p v-else>As duas equipes estão inscritas. Clique em Começar para sortear quem joga primeiro.</p>
    </TutorialSpotlight>

    <PopupTemplate
      :open="inscricaoConfirmada"
      title="Deseja começar a partida?"
      :show-close="false"
      size="confirm"
      @close="inscricaoConfirmada = false"
    >
      <div class="popup-acoes">
        <button class="popup-acao popup-acao-cancelar" type="button" @click="tocarClique(); inscricaoConfirmada = false">
          Cancelar
        </button>
        <button class="popup-acao popup-acao-confirmar" type="button" @click="comecarPartida">
          Começar
        </button>
      </div>
    </PopupTemplate>
    <PopupTemplate
      :open="confirmandoSaida"
      title="Deseja sair durante a partida?"
      :description="partidaDeTreino
        ? 'Sair encerra a partida de treino e volta ao menu.'
        : 'Se sair agora, a partida será registrada como abandonada.'"
      :show-close="false"
      size="confirm"
      @close="cancelarSaidaDaPartida"
    >
      <div class="popup-acoes">
        <button class="popup-acao popup-acao-cancelar" type="button" @click="cancelarSaidaDaPartida">Cancelar</button>
        <button class="popup-acao popup-acao-confirmar" type="button" @click="confirmarSaidaDaPartida">Sair da partida</button>
      </div>
    </PopupTemplate>
  </div>
</template>

<style scoped>
.partida-rapida-fluxo { position: relative; height: 100%; overflow: clip; container: partida / size; }
.partida-sair.btn {
  position: absolute;
  z-index: 2;
  top: clamp(12px, 2cqw, 26px);
  right: clamp(12px, 2cqw, 26px);
  width: calc(4.5rem * var(--escala-legibilidade));
  min-height: 40px;
}
.partida-com-saida :deep(.questao-cabecalho h1),
.partida-com-saida :deep(.sorteio-cabecalho) {
  padding-inline-end: calc(5rem * var(--escala-legibilidade));
}
@container partida (max-width: 1100px) {
  .partida-com-saida :deep(.minigame-sorteio) { padding-top: calc(50px + clamp(12px, 2cqw, 26px)); }
}
.partida-status { min-height: 100%; display: grid; place-content: center; justify-items: center; gap: 16px; text-align: center; padding: 20px; }
.troca-partida-enter-active { transition: opacity 320ms ease 160ms; pointer-events: none; }
.troca-partida-leave-active { transition: opacity 280ms ease; pointer-events: none; }
.troca-partida-enter-from,
.troca-partida-leave-to { opacity: 0; }

:root[data-movimento="reduzido"] .troca-partida-enter-active,
:root[data-movimento="reduzido"] .troca-partida-leave-active { transition: none; }

.inscricao {
  height: 100%;
  display: grid;
  grid-template-rows: auto minmax(min-content, 1fr) auto;
  gap: clamp(14px, 2.7cqh, 24px);
  padding: clamp(14px, 2.3cqw, 32px);
  color: var(--cor-principal-escura);
  overflow-y: auto;
  font-size: calc(1rem * var(--escala-legibilidade));
}

.inscricao-equipes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(10px, 1.5cqw, 22px);
}

.equipe {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
  min-height: 0;
  overflow-wrap: anywhere;
  padding: clamp(12px, 1.4cqw, 20px);
  border: 3px solid var(--cor-principal);
  border-radius: 24px;
  background: var(--cor-superficie);
}
.equipe-icone {
  flex-shrink: 0;
  width: clamp(58px, 8cqw, 112px);
  height: clamp(58px, 8cqw, 112px);
  margin: 10px 0;
  color: var(--cor-principal);
  stroke-width: 1.9;
}
.equipe h2 { font-size: calc(clamp(1.15rem, 2cqw, 1.65rem) * var(--escala-legibilidade)); }
.equipe-rotulo { margin: 10px 0 5px; font-weight: 700; }
.equipe-adicionar {
  justify-content: flex-start;
  border-style: dashed;
  color: inherit;
  font: 700 calc(clamp(1.1rem, 2.35cqw, 2rem) * var(--escala-legibilidade)) var(--fonte);
  cursor: pointer;
}
.equipe-adicionar span { margin-top: clamp(22px, 5cqh, 46px); }
.equipe-adicionar:hover:not(:disabled) { background: var(--cor-estado-suave); }
.equipe-adicionar:disabled {
  border-color: #9ba5a0;
  color: var(--cor-texto-secundario);
  cursor: default;
}
.equipe-adicionar:disabled svg { color: #78867d; }
.equipe-adicionar small { margin-top: 10px; font-size: calc(.95rem * var(--escala-legibilidade)); }
.equipe-remover {
  position: absolute;
  top: 9px;
  right: 9px;
}
.equipe-remover,
.aluno-remover,
.equipe-formulario button {
  display: grid;
  place-items: center;
  padding: 4px;
  border: 0;
  border-radius: 8px;
  color: inherit;
  background: transparent;
  cursor: pointer;
}
.equipe-remover:hover,
.aluno-remover:hover,
.equipe-formulario button:hover:not(:disabled) { background: var(--cor-fundo); }
.equipe-remover svg,
.aluno-remover svg,
.equipe-formulario button svg { width: calc(22px * var(--escala-legibilidade)); height: calc(22px * var(--escala-legibilidade)); }
.equipe-lista {
  min-height: 2.6em;
  color: var(--cor-texto);
}
.equipe-lista :deep(li) {
  border-bottom: 1px solid var(--cor-linha);
}
.aluno-remover { flex: none; color: var(--cor-texto-secundario); }
.equipe-formulario {
  width: 100%;
  display: flex;
  align-items: center;
  margin-top: 12px;
  padding: 4px 6px 4px 10px;
  border: 2px solid #78867d;
  border-radius: 14px;
}
.equipe-formulario:focus-within {
  border-color: var(--cor-principal);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--cor-principal) 16%, transparent);
}
.equipe-formulario input {
  width: 100%;
  min-width: 0;
  border: 0;
  color: var(--cor-texto);
  background: transparent;
  font: inherit;
}
.equipe-formulario input:focus-visible { outline: none; }
.equipe-formulario button:disabled { color: #78867d; cursor: default; }
.equipe-formulario button svg { stroke-width: 3; }

.inscricao-rodape { text-align: center; }
.inscricao-comecar {
  width: min(100%, 460px);
  border-radius: 18px;
  font-size: clamp(1.45rem, 3.4cqw, 2.7rem);
  text-transform: uppercase;
}
.inscricao-comecar:disabled { background: #d3dbd6; color: var(--cor-texto-secundario); cursor: default; }

.tutorial-regras-padrao {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 6.5em), 1fr));
  gap: 8px;
  margin: 0 0 12px;
}
.tutorial-regras-padrao > div {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 8px 4px;
  border-radius: 10px;
  background: var(--cor-fundo);
  text-align: center;
}
.tutorial-regras-padrao dt { color: var(--cor-texto-secundario); font-size: .85em; }
.tutorial-regras-padrao dd { margin: 0; font-weight: 700; }
.tutorial-regras-fluxo { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.tutorial-regras-fluxo li { display: flex; align-items: flex-start; gap: 8px; }
.tutorial-regras-fluxo svg,
.tutorial-regras-padrao svg { width: 1.25em; height: 1.25em; flex: none; color: var(--cor-principal-escura); }

@container partida (max-width: 820px) {
  .inscricao-equipes { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(min-content, 1fr); }
  .equipe-icone { width: 42px; height: 42px; margin-block: 4px; }
  .equipe-adicionar span { margin-top: 10px; }
}
</style>
