import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import MatchHistoryNotice from '../components/MatchHistoryNotice.vue';
import { criarHistorico, historicosComFalha } from './historicoPartida';
import { abandonarPartida, finalizarPartida, iniciarPartida, registrarTurno } from './partidas';

vi.mock('./partidas', () => ({
  abandonarPartida: vi.fn(), finalizarPartida: vi.fn(), iniciarPartida: vi.fn(), registrarTurno: vi.fn(),
}));

describe('gravação do histórico de partidas', () => {
  const dados = { mode: 'quick', teams: [{ name: 'A' }, { name: 'B' }] };

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    iniciarPartida.mockImplementation(async ({ id }) => ({ id }));
    registrarTurno.mockImplementation(async (_id, turno) => ({ turn_number: turno.turn_number }));
    finalizarPartida.mockResolvedValue({ status: 'finished' });
    abandonarPartida.mockResolvedValue({ status: 'abandoned' });
  });

  afterEach(() => {
    historicosComFalha.clear();
    vi.restoreAllMocks();
  });

  it('mostra a falha e repete o mesmo início e o mesmo turno até receber confirmação', async () => {
    iniciarPartida.mockRejectedValueOnce(new Error('Resposta do início perdida'));
    registrarTurno.mockResolvedValueOnce({ turn_number: 99 });
    const historico = criarHistorico(dados);
    const aviso = mount(MatchHistoryNotice);
    try {
      await historico.registrar({ team: 'A' });
      expect(historico.estado).toBe('falha');
      expect(aviso.text()).toContain('Não foi possível salvar o histórico');
      await aviso.get('button').trigger('click');
      await flushPromises();
      expect(historico.estado).toBe('falha');
      expect(iniciarPartida.mock.calls[0][0]).toEqual(iniciarPartida.mock.calls[1][0]);

      await aviso.get('button').trigger('click');
      await flushPromises();
      expect(historico.estado).toBe('pendente');
      expect(registrarTurno.mock.calls[0]).toEqual(registrarTurno.mock.calls[1]);
      expect(aviso.find('button').exists()).toBe(false);
    } finally {
      aviso.unmount();
    }
  });

  it('serializa turnos, reaproveita a tentativa em andamento e conclui depois do backend', async () => {
    let confirmarPrimeiro;
    let confirmarFim;
    registrarTurno.mockReturnValueOnce(new Promise((resolve) => { confirmarPrimeiro = resolve; }));
    finalizarPartida.mockReturnValueOnce(new Promise((resolve) => { confirmarFim = resolve; }));
    const historico = criarHistorico(dados);
    const tentativa = historico.registrar({ team: 'A' });
    expect(historico.registrar({ team: 'B' })).toBe(tentativa);
    expect(historico.encerrar({ finalizar: true, winner: 'A' })).toBe(tentativa);
    await flushPromises();
    expect(registrarTurno).toHaveBeenCalledTimes(1);
    expect(finalizarPartida).not.toHaveBeenCalled();
    confirmarPrimeiro({ turn_number: 1 });
    await flushPromises();
    expect(registrarTurno.mock.calls.map(([, turno]) => turno.turn_number)).toEqual([1, 2]);
    expect(finalizarPartida.mock.lastCall[1]).toEqual({ turn_count: 2, winner: 'A' });
    expect(historico.estado).toBe('gravando');
    confirmarFim({ status: 'finished' });
    await tentativa;
    await historico.tentar();
    expect(historico.estado).toBe('concluido');
    expect(finalizarPartida).toHaveBeenCalledTimes(1);
  });

  it('mantém o encerramento escolhido após falha, sem reenviar turnos confirmados', async () => {
    finalizarPartida.mockRejectedValueOnce(new Error('Resposta do encerramento perdida'));
    const historico = criarHistorico(dados);
    await historico.registrar({ team: 'A' });
    await historico.encerrar({ finalizar: true });
    expect(historico.estado).toBe('falha');
    await historico.encerrar(); // a tela desmonta após exibir o resultado
    expect(historico.estado).toBe('concluido');
    expect(abandonarPartida).not.toHaveBeenCalled();
    expect(registrarTurno).toHaveBeenCalledTimes(1);
    expect(finalizarPartida.mock.calls[0]).toEqual(finalizarPartida.mock.calls[1]);
  });
});
