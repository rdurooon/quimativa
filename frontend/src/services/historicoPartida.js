import { shallowReactive } from 'vue';
import { abandonarPartida, finalizarPartida, iniciarPartida, registrarTurno } from './partidas';

export const historicosComFalha = shallowReactive(new Set());

export function criarHistorico(dados) {
  // getRandomValues também funciona em uma página local sem contexto seguro.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const id = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  const turnos = [];
  let registro;
  let total = 0;
  let encerramento;
  let emAndamento;

  const historico = shallowReactive({
    id,
    estado: 'pendente',
    erro: '',
    registrar(turno) {
      if (encerramento) return tentar();
      turnos.push({ ...turno, turn_number: ++total });
      return tentar();
    },
    encerrar({ finalizar = false, winner = null } = {}) {
      encerramento ??= {
        gravar: finalizar ? finalizarPartida : abandonarPartida,
        status: finalizar ? 'finished' : 'abandoned',
        winner,
      };
      return tentar();
    },
    tentar,
  });

  async function salvar() {
    try {
      if (!registro) {
        const confirmacao = await iniciarPartida({ ...dados, id });
        if (confirmacao?.id !== id) throw new Error('O aplicativo não confirmou o início da partida.');
        registro = confirmacao;
      }
      while (turnos.length) {
        const turno = turnos[0];
        const confirmacao = await registrarTurno(registro.id, turno);
        if (confirmacao?.turn_number !== turno.turn_number) {
          throw new Error('O aplicativo não confirmou a gravação do turno.');
        }
        turnos.shift();
      }
      if (encerramento) {
        const confirmacao = await encerramento.gravar(registro.id, { turn_count: total, winner: encerramento.winner });
        if (confirmacao?.status !== encerramento.status) {
          throw new Error('O aplicativo não confirmou o encerramento da partida.');
        }
        historico.estado = 'concluido';
      } else {
        historico.estado = 'pendente';
      }
      historico.erro = '';
      historicosComFalha.delete(historico);
    } catch (erro) {
      historico.estado = 'falha';
      historico.erro = erro.message;
      historicosComFalha.add(historico);
      console.error('Não foi possível salvar a partida no histórico.', erro);
    }
  }

  function tentar() {
    if (emAndamento) return emAndamento;
    if (historico.estado === 'concluido') return Promise.resolve();
    historico.estado = 'gravando';
    // Libera o bloqueio na mesma continuação que conclui a tentativa.
    emAndamento = (async () => {
      try {
        await salvar();
      } finally {
        emAndamento = undefined;
        // Um turno ou o encerramento pode ter chegado entre o await e a liberação.
        if (historico.estado === 'pendente' && (turnos.length || encerramento)) void tentar();
      }
    })();
    return emAndamento;
  }

  return historico;
}
