import { afterEach, describe, expect, it, vi } from 'vitest';
import { listarQuestoes, obterQuestao } from './questoes';
import { PADRAO, PREDEFINICOES } from './configuracaoPartida';
import { avancarOrdem, desbloqueouDesafio, MINIGAMES, minigameDoTurno, sortearQuestao, tempoDoTurno } from './partidaRapida';

vi.mock('./questoes', () => ({ listarQuestoes: vi.fn(), obterQuestao: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

it.each([[10, 1, 5], [15, 1, 8], [20, 2, 10], [30, 3, 15], [40, 4, 20], [60, 6, 30]])(
  'uses the configured reduction for %is, down to the minimum', (tempo, reducao, minimo) => {
    expect(tempoDoTurno({ tempo, reduzirTempo: false }, 10)).toBe(tempo);
    const configuracao = { tempo, reduzirTempo: true };
    expect(tempoDoTurno(configuracao, 0)).toBe(tempo);
    expect(tempoDoTurno(configuracao, 1)).toBe(tempo - reducao);
    expect(tempoDoTurno(configuracao, 3)).toBe(Math.max(minimo, tempo - 3 * reducao));
    expect(tempoDoTurno(configuracao, 25)).toBe(minimo);
  },
);

it('only unlocks an enabled challenge at the configured threshold', () => {
  expect(desbloqueouDesafio(PREDEFINICOES.iniciante, PADRAO.acertosDesafio)).toBe(false);
  expect(desbloqueouDesafio(PREDEFINICOES.desafiador, 4)).toBe(false);
  expect(desbloqueouDesafio(PREDEFINICOES.desafiador, 5)).toBe(true);
});

describe('turn order', () => {
  function partida(ordemAleatoria, ordem = ['C', 'D', 'A', 'B']) {
    return {
      ordem,
      equipes: ordem.map((letra) => ({ letra, vidas: 3 })),
      configuracao: { ordemAleatoria },
      pendentes: ordem.slice(1),
      ciclo: MINIGAMES.map(([id]) => id),
      rodada: 0,
      indice: 0,
    };
  }

  function proxima(jogo) {
    expect(avancarOrdem(jogo)).toBe(true);
    return jogo.ordem[jogo.indice];
  }

  it('rotates through the fixed order from the team drawn and skips eliminated teams', () => {
    const jogo = partida(false);
    expect(proxima(jogo)).toBe('D');
    jogo.equipes[0].vidas = 0;
    expect([proxima(jogo), proxima(jogo), proxima(jogo)]).toEqual(['A', 'B', 'D']);
    expect(jogo.rodada).toBe(1);
    jogo.equipes[2].vidas = jogo.equipes[3].vidas = 0;
    expect(avancarOrdem(jogo)).toBe(false);
  });

  it('draws only teams still eligible in each round and preserves their minigame rotation', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const jogo = partida(true);
    const minigames = new Set([minigameDoTurno(jogo.ciclo, jogo.rodada, jogo.indice)]);
    expect([proxima(jogo), proxima(jogo), proxima(jogo)]).toEqual(['B', 'A', 'D']);
    jogo.equipes[2].vidas = 0;
    expect([proxima(jogo), proxima(jogo), proxima(jogo)]).toEqual(['B', 'D', 'C']);
    minigames.add(minigameDoTurno(jogo.ciclo, jogo.rodada, jogo.indice));
    for (let rodada = 2; rodada <= 6; rodada++) {
      expect([proxima(jogo), proxima(jogo), proxima(jogo)]).toEqual(['B', 'D', 'C']);
      expect(jogo.rodada).toBe(rodada);
      if (rodada < 6) minigames.add(minigameDoTurno(jogo.ciclo, jogo.rodada, jogo.indice));
    }
    expect(minigames.size).toBe(6);
  });

  it('does not draw the last team as the opener even with two teams', () => {
    const aleatorio = vi.spyOn(Math, 'random');
    const jogo = partida(true, ['B', 'A']);
    expect(proxima(jogo)).toBe('A');
    aleatorio.mockReturnValue(0.99);
    expect(proxima(jogo)).toBe('B');
    expect(jogo.rodada).toBe(1);
    expect(proxima(jogo)).toBe('A');
  });
});

it('prefers unseen questions per team across pages and allows repetition on request or exhaustion', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const minigame_type = 'identification';
  listarQuestoes.mockImplementation(async ({ deslocamento }) => ({
    items: [{ id: `q${deslocamento + 1}`, difficulty: deslocamento + 1 }], total: 2,
  }));
  obterQuestao.mockImplementation(async (id) => ({ id }));
  await expect(sortearQuestao(minigame_type, ['q1'], PADRAO)).resolves.toEqual({ id: 'q2' });
  expect(listarQuestoes).toHaveBeenLastCalledWith({ minigame_type, limite: 200, deslocamento: 1 });
  await expect(sortearQuestao(minigame_type, [], PADRAO)).resolves.toEqual({ id: 'q1' });
  await expect(sortearQuestao(minigame_type, ['q1', 'q2'], PADRAO)).resolves.toEqual({ id: 'q1' });
  await expect(sortearQuestao(minigame_type, ['q1'], PREDEFINICOES.iniciante)).resolves.toEqual({ id: 'q1' });
  await expect(sortearQuestao(minigame_type, [], PADRAO, { questaoDoDesbloqueio: 'q1' })).resolves.toEqual({ id: 'q2' });
  listarQuestoes.mockResolvedValue({ items: [], total: 0 });
  await expect(sortearQuestao(minigame_type, [], PREDEFINICOES.desafiador)).rejects.toThrow('Nenhuma questão');
});

it.each([[1, [60, 30, 10]], [2, [25, 50, 25]], [3, [15, 40, 45]]])(
  'distributes draws for difficulty %i independently of how many questions each level has', async (dificuldade, esperado) => {
    const items = [1, 1, 1, 1, 2, 2, 3].map((difficulty, indice) => ({ id: `q${indice}`, difficulty }));
    listarQuestoes.mockResolvedValue({ items, total: items.length });
    obterQuestao.mockImplementation(async (id) => items.find((questao) => questao.id === id));
    const aleatorio = vi.spyOn(Math, 'random');
    const sorteadas = [0, 0, 0];
    for (let i = 0; i < 100; i++) {
      aleatorio.mockReturnValueOnce((i + .5) / 100).mockReturnValueOnce(0);
      const questao = await sortearQuestao('identification', [], { ...PADRAO, dificuldade });
      sorteadas[questao.difficulty - 1]++;
    }
    expect(sorteadas).toEqual(esperado);
  },
);

it('varies the levels in each team even when the draw favors hard questions', async () => {
  const items = [1, 2, 3].flatMap((difficulty) => ['a', 'b'].map((letra) => ({ id: `${difficulty}${letra}`, difficulty })));
  listarQuestoes.mockResolvedValue({ items, total: items.length });
  obterQuestao.mockImplementation(async (id) => items.find((questao) => questao.id === id));
  const aleatorio = vi.spyOn(Math, 'random');
  const regras = { ...PREDEFINICOES.desafiador, repetirQuestoes: true };
  const equipeA = { saldoPorNivel: {} };
  const equipeB = { saldoPorNivel: {} };
  const sorteadas = [];

  for (let i = 0; i < 20; i++) {
    aleatorio.mockReturnValueOnce(.99).mockReturnValueOnce(i % 2 ? .99 : 0);
    sorteadas.push(await sortearQuestao('identification', [], regras, equipeA));
  }
  expect(sorteadas.slice(0, 5).map(({ difficulty }) => difficulty)).toEqual([3, 2, 3, 2, 3]);
  expect([1, 2, 3].map((nivel) => sorteadas.filter(({ difficulty }) => difficulty === nivel).length))
    .toEqual([3, 8, 9]);
  expect(new Set(sorteadas.filter(({ difficulty }) => difficulty === 3).map(({ id }) => id)).size).toBe(2);

  aleatorio.mockReturnValueOnce(.99).mockReturnValueOnce(0);
  await expect(sortearQuestao('identification', [], regras, equipeB)).resolves.toMatchObject({ difficulty: 3 });
});
