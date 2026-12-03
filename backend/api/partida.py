"""Bridge do histórico de partidas e do diagnóstico de desenvolvimento.

No JavaScript:  const r = await window.pywebview.api.partidas_iniciar({ mode: 'quick', teams: [...] })

As operações do histórico usam { ok: true, dados } ou { ok: false, erro }.
Contrato completo: docs/contrato_bridge_partidas.md
"""
import logging

from backend import config
from backend.api.questoes import endpoint
from backend.partidas import servico

log = logging.getLogger(__name__)


class PartidasAPI:
    """Métodos de partidas expostos em window.pywebview.api.*"""

    @endpoint
    def partidas_metadados(self):
        return servico.obter_metadados()

    @endpoint
    def partidas_iniciar(self, dados):
        return servico.iniciar_partida(dados)

    @endpoint
    def partidas_registrar_turno(self, partida_id, turno):
        return servico.registrar_turno(partida_id, turno)

    @endpoint
    def partidas_finalizar(self, partida_id, resumo):
        return servico.finalizar_partida(partida_id, resumo)

    @endpoint
    def partidas_abandonar(self, partida_id, resumo=None):
        return servico.abandonar_partida(partida_id, resumo)

    @endpoint
    def partidas_listar(self, filtros=None):
        return servico.listar_partidas(filtros)

    @endpoint
    def partidas_obter(self, partida_id):
        return servico.obter_partida(partida_id)

    @endpoint
    def partidas_obter_questao_turno(self, partida_id, numero):
        return servico.obter_questao_do_turno(partida_id, numero)

    @endpoint
    def partidas_remover(self, partida_id):
        return servico.remover_partida(partida_id)

    def partidas_diagnostico_terminal_ativo(self):
        return config.em_modo_desenvolvimento()

    def partidas_registrar_questao_terminal(self, texto):
        if self.partidas_diagnostico_terminal_ativo() and isinstance(texto, str):
            log.info('Questão em jogo\n%s', texto)
