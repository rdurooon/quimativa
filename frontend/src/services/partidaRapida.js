import { listarQuestoes, obterQuestao } from './questoes';
import { DIFICULDADES, DISTRIBUICOES_DIFICULDADE } from './configuracaoPartida';

export const MINIGAMES = [
  ['identification', 'Identificação de função orgânica'],
  ['find_difference', 'Encontre a diferença'],
  ['card_association', 'Associação de cartas'],
  ['molecular_analysis', 'Análise molecular'],
  ['function_molecule', 'Qual molécula pertence à função?'],
  ['function_order', 'Ordem das funções'],
];

export function embaralhar(itens) {
  const ordem = [...itens];
  for (let i = ordem.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ordem[i], ordem[j]] = [ordem[j], ordem[i]];
  }
  return ordem;
}

export function prepararCiclo(anterior, totalEquipes) {
  const ids = MINIGAMES.map(([id]) => id);
  if (!anterior) return embaralhar(ids);
  // Entre ciclos, qualquer equipe posterior pode ser a última sobrevivente da rodada anterior.
  for (let tentativa = 0; tentativa < 120; tentativa++) {
    const ciclo = embaralhar(ids);
    if (ciclo.slice(0, totalEquipes).every((id, i) =>
      anterior.slice(i + 2, totalEquipes + 1).every((ultimo) => ultimo !== id),
    )) return ciclo;
  }
  return anterior;
}

export function minigameDoTurno(ciclo, rodada, indice) {
  return ciclo[(indice + ciclo.length - (rodada % ciclo.length)) % ciclo.length];
}

export function selecionarMinigameDoTurno(jogo) {
  const previsto = minigameDoTurno(jogo.ciclo, jogo.rodada, jogo.indice);
  if (!jogo.configuracao.ordemAleatoria || previsto !== jogo.minigame) return previsto;
  const reservados = new Set(jogo.pendentes.map((letra) =>
    minigameDoTurno(jogo.ciclo, jogo.rodada, jogo.ordem.indexOf(letra)),
  ));
  // Preserve os minigames previstos para as outras equipes da rodada.
  return jogo.ciclo.find((id) => id !== previsto && !reservados.has(id));
}

export function aplicarResultado(equipe, acertou) {
  if (acertou) {
    equipe.sequencia++;
    equipe.pontos += equipe.sequencia === 1 ? 100 : 100 + 10 * equipe.sequencia;
  } else {
    equipe.sequencia = 0;
    equipe.vidas--;
  }
}

export function classificarEquipes(equipes, vencedora) {
  const ordemEliminacao = (equipe) => equipe.ordemEliminacao ?? equipes.length + 1;
  const comparar = (a, b) =>
    Number(b.letra === vencedora) - Number(a.letra === vencedora)
    || b.pontos - a.pontos
    || ordemEliminacao(b) - ordemEliminacao(a);
  const ordenadas = [...equipes].sort(comparar);
  let colocacao = 1;
  return ordenadas.map((equipe, indice) => {
    if (indice && comparar(equipe, ordenadas[indice - 1])) colocacao = indice + 1;
    return { ...equipe, colocacao };
  });
}

export function tempoDoTurno({ tempo, reduzirTempo }, sequencia) {
  if (!reduzirTempo) return tempo;
  const reducao = Math.max(1, Math.floor(tempo / 10));
  return Math.max(Math.ceil(tempo / 2), tempo - sequencia * reducao);
}

export function desbloqueouDesafio({ desafioSupremo, acertosDesafio }, sequencia) {
  return desafioSupremo && sequencia === acertosDesafio;
}

export function avancarOrdem(jogo) {
  const ativas = new Set(jogo.equipes.filter(({ vidas }) => vidas > 0).map(({ letra }) => letra));
  if (ativas.size <= 1) return false;

  jogo.pendentes = jogo.pendentes.filter((letra) => ativas.has(letra));
  const novaRodada = !jogo.pendentes.length;
  if (novaRodada) {
    jogo.rodada++;
    jogo.pendentes = jogo.ordem.filter((letra) => ativas.has(letra));
    if (jogo.rodada % jogo.ciclo.length === 0) {
      jogo.ciclo = prepararCiclo(jogo.ciclo, jogo.ordem.length);
    }
  }

  const ultima = jogo.ordem[jogo.indice];
  const aleatoria = jogo.configuracao.ordemAleatoria;
  const elegiveis = novaRodada && aleatoria ? jogo.pendentes.filter((letra) => letra !== ultima) : jogo.pendentes;
  const letra = elegiveis[aleatoria ? Math.floor(Math.random() * elegiveis.length) : 0];
  jogo.pendentes.splice(jogo.pendentes.indexOf(letra), 1);
  // O índice fixo mantém a rotação dos minijogos de cada equipe mesmo com a ordem aleatória.
  jogo.indice = jogo.ordem.indexOf(letra);
  return true;
}

export async function sortearQuestao(minigame, anteriores, { dificuldade, repetirQuestoes }, {
  questaoDoDesbloqueio, saldoPorNivel = {},
} = {}) {
  const filtros = { minigame_type: minigame, limite: 200 };
  const itens = [];
  let pagina;
  do {
    pagina = await listarQuestoes({ ...filtros, deslocamento: itens.length });
    itens.push(...pagina.items);
  } while (pagina.items.length && itens.length < pagina.total);

  const alternativas = itens.filter(({ id }) => id !== questaoDoDesbloqueio);
  const candidatas = alternativas.length ? alternativas : itens;
  const ineditas = repetirQuestoes ? candidatas : candidatas.filter(({ id }) => !anteriores.includes(id));
  const disponiveis = ineditas.length ? ineditas : candidatas;
  const pesos = DISTRIBUICOES_DIFICULDADE[dificuldade];
  const grupos = DIFICULDADES.map(({ value }, indice) => ({
    nivel: value,
    peso: pesos[indice],
    questoes: disponiveis.filter((questao) => questao.difficulty === value),
  })).filter(({ questoes }) => questoes.length);
  if (!grupos.length) throw new Error('Nenhuma questão está disponível para este minigame.');

  const pesoTotal = grupos.reduce((total, { peso }) => total + peso, 0);
  // Cada turno acumula uma fração por nível disponível e desconta uma questão do nível sorteado.
  // Assim, níveis que já saíram demais dão espaço aos demais sem eliminar o sorteio.
  const saldos = grupos.map(({ nivel, peso }) => (saldoPorNivel[nivel] ?? 0) + peso / pesoTotal);
  const chances = saldos.map((saldo) => Math.max(0, saldo));
  const totalChances = chances.reduce((total, chance) => total + chance, 0);
  const pesosSorteio = totalChances > 0 ? chances : grupos.map(({ peso }) => peso);
  let sorteio = Math.random() * (totalChances || pesoTotal);
  for (const [indice, { nivel, questoes }] of grupos.entries()) {
    const peso = pesosSorteio[indice];
    if (sorteio < peso) {
      const escolhida = questoes[Math.floor(Math.random() * questoes.length)];
      const questao = await obterQuestao(escolhida.id);
      grupos.forEach((grupo, posicao) => { saldoPorNivel[grupo.nivel] = saldos[posicao]; });
      saldoPorNivel[nivel] -= 1;
      return questao;
    }
    sorteio -= peso;
  }
  throw new Error('Não foi possível sortear uma questão deste minigame.');
}
