"""Bridge do histórico de partidas: funções chamadas pelo frontend (Vue).

No JavaScript:  const r = await window.pywebview.api.partidas_iniciar({ mode: 'quick', teams: [...] })

Mesmo envelope das demais funções: { ok: true, dados } ou { ok: false, erro }.
Contrato completo: docs/contrato_bridge_partidas.md
"""
from backend.api.questoes import endpoint
from backend.partidas import servico


class PartidasAPI:
    """Métodos do histórico de partidas expostos em window.pywebview.api.*"""

    @endpoint
    def partidas_metadados(self):
        return servico.obter_metadados()

    @endpoint
    def partidas_iniciar(self, dados):
        return servico.iniciar_partida(dados)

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
    def partidas_remover(self, partida_id):
        return servico.remover_partida(partida_id)
