import { describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import App from '../App.vue';
import router, { prepararRotaInicial } from './index';

describe('router', () => {
  it('uses hash history and declares the initial screens', () => {
    expect(router.options.history).toBeDefined();
    expect(router.getRoutes().map((route) => route.path).sort()).toEqual([
      '/',
      '/game',
      '/game/quick',
      '/game/teams',
      '/menu',
    ]);
  });

  it('mounts the menu as the first screen when the saved preference skips the opening', async () => {
    await router.replace('/?desktop=1');
    expect(await prepararRotaInicial(true)).toBe(true);
    const app = mount(App, { global: { plugins: [router] } });
    try {
      expect(router.currentRoute.value.path).toBe('/menu');
      expect(app.get('.partida-rapida').isVisible()).toBe(true);
      expect(app.find('.home-logo').exists()).toBe(false);
    } finally {
      app.unmount();
    }
  });

  it('opens the registration fields from the quick game button', async () => {
    await router.replace('/menu');
    vi.useFakeTimers();
    const app = mount(App, { attachTo: document.body, global: { plugins: [router] } });
    try {
      await app.get('.partida-rapida').trigger('click');
      await vi.advanceTimersByTimeAsync(2400);
      expect(router.currentRoute.value.path).toBe('/game/quick');
      expect(app.get('input[aria-label="Nome do aluno da equipe A"]').isVisible()).toBe(true);
      expect(app.get('input[aria-label="Nome do aluno da equipe B"]').isVisible()).toBe(true);
      expect(document.documentElement.classList.contains('transicao-coberta')).toBe(false);
    } finally {
      app.unmount();
      vi.useRealTimers();
    }
  });

  it('starts from the configured rules and keeps them through the real turns and the desktop bridge', async () => {
    const listar = vi.fn(({ minigame_type }) => ({
      ok: true,
      dados: { items: [1, 2, 3].map((difficulty) => ({ id: `${minigame_type}-${difficulty}`, difficulty })), total: 3 },
    }));
    const obter = vi.fn((id) => ({
      ok: true,
      dados: {
        id,
        difficulty: 3,
        source_type: 'base',
        minigame_name: 'Minigame',
        statement: 'Escolha a alternativa correta',
        explanation: 'Justificativa da questão.',
        payload: {
          alternatives: [{ id: 'A', label: 'Opção correta' }, { id: 'B', label: 'Opção incorreta' }],
          correct_alternative_id: 'A',
        },
      },
    }));
    const iniciar = vi.fn(({ id }) => ({ ok: true, dados: { id } }));
    const registrar = vi.fn((_id, turno) => ({ ok: true, dados: { turn_number: turno.turn_number } }));
    const abandonar = vi.fn(() => ({ ok: true, dados: { status: 'abandoned' } }));
    vi.stubGlobal('pywebview', { api: {
      janela_estado: () => ({ tela_cheia: false }), questoes_listar: listar, questoes_obter: obter,
      partidas_diagnostico_terminal_ativo: () => false,
      partidas_iniciar: iniciar, partidas_registrar_turno: registrar, partidas_abandonar: abandonar,
    } });
    const media = vi.spyOn(window, 'matchMedia').mockImplementation(() => ({ matches: true }));
    const aleatorio = vi.spyOn(Math, 'random').mockReturnValue(.99);
    await router.replace('/game/teams');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    const app = mount(App, { attachTo: document.body, global: { plugins: [router], stubs: { transition: false } } });

    const tempoMaximo = () => app.get('.questao-barra').attributes('aria-valuemax');
    const equipeAtiva = () => app.get('.questao-equipe-ativa').text();
    const responderCorretamente = () => app.findAll('.questao-alternativa')
      .find((opcao) => opcao.text().includes('Opção correta')).trigger('click');
    const proximoTurno = async () => {
      await vi.advanceTimersByTimeAsync(3020);
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      await vi.advanceTimersByTimeAsync(5400);
    };

    try {
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/game'));

      const escolher = (rotulo, opcao) => app.findAll('fieldset')
        .find((item) => item.get('legend').text() === rotulo).findAll('label')
        .find((item) => item.text() === opcao).get('input').setValue(true);
      await escolher('Predefinições', 'Desafiador');
      await escolher('Tempo por questão', 'Personalizado');
      await app.get('input[type="range"]').setValue(10);
      await app.get('footer button').trigger('click');
      await vi.advanceTimersByTimeAsync(250);
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/game/teams'));
      await vi.advanceTimersByTimeAsync(250);
      await app.findAll('.equipe-adicionar')[0].trigger('click');

      for (const letra of ['A', 'B', 'C']) {
        const equipe = app.get(`[aria-labelledby="equipe-${letra}"]`);
        await equipe.get('input').setValue(`Aluno ${letra}`);
        await equipe.get('form').trigger('submit');
      }
      await app.get('.inscricao-comecar').trigger('click');
      document.querySelector('.popup-acao-confirmar').click();
      await vi.advanceTimersByTimeAsync(250);
      aleatorio.mockReturnValue(.60);
      await vi.advanceTimersByTimeAsync(10000);

      expect(equipeAtiva()).toContain('Equipe C');
      expect(tempoMaximo()).toBe('10');
      expect(app.findAll('.questao-equipe [aria-label="1 vida"]')).toHaveLength(3);
      expect(listar).toHaveBeenCalledWith({ minigame_type: expect.any(String), limite: 200, deslocamento: 0 });
      expect(obter).toHaveBeenCalledWith(expect.stringMatching(/-3$/));

      aleatorio.mockReturnValue(.99);
      await responderCorretamente();
      await proximoTurno();
      expect(equipeAtiva()).toContain('Equipe B');
      await vi.advanceTimersByTimeAsync(Number(tempoMaximo()) * 1000);
      expect(app.get('.questao-tempo strong').text()).toBe('0 s');
      expect(app.find('.questao-alternativa:enabled').exists()).toBe(false);
      expect(app.get('.questao-equipe-eliminada').text()).toContain('Equipe B');
      await proximoTurno();
      expect(equipeAtiva()).toContain('Equipe A');
      await responderCorretamente();
      await proximoTurno();
      expect(equipeAtiva()).toContain('Equipe C');
      expect(tempoMaximo()).toBe('9');

      await router.push('/game/quick');
      await flushPromises();
      expect(app.get('h1').text()).toBe('Iniciar partida rápida');
      expect(app.get('.inscricao-comecar').element.disabled).toBe(true);
      const [{ id }] = iniciar.mock.lastCall;
      expect(registrar.mock.calls.map(([partidaId, turno]) => [partidaId, turno.turn_number, turno.result]))
        .toEqual([[id, 1, 'correct'], [id, 2, 'timeout'], [id, 3, 'correct']]);
      expect(registrar.mock.calls[0][1]).toMatchObject({
        answer: ['A'], question: { explanation: 'Justificativa da questão.' }, option_order: ['A', 'B'],
      });
      expect(abandonar).toHaveBeenCalledWith(id, { turn_count: 3, winner: null });
    } finally {
      app.unmount();
      aleatorio.mockRestore();
      media.mockRestore();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});
