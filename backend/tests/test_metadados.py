"""Testes da tabela app_metadata."""
from unittest.mock import Mock
from webview.event import Event

import pytest

from backend.api import API
from backend.api.janela import ler_tela_cheia
from backend.database import conexao
from backend.database.inicializacao import inicializar_banco
from backend.database.metadados import (
    definir_metadado,
    definir_versao_base,
    obter_metadado,
    obter_versao_base,
)


@pytest.fixture(autouse=True)
def banco(pasta_dados):
    inicializar_banco()


def test_metadado_inexistente_devolve_padrao():
    with conexao.sessao() as s:
        assert obter_metadado(s, 'nada') is None
        assert obter_metadado(s, 'nada', 'x') == 'x'


def test_define_e_sobrescreve_metadado():
    with conexao.sessao() as s:
        definir_metadado(s, 'chave', '1')
    with conexao.sessao() as s:
        definir_metadado(s, 'chave', '2')
    with conexao.sessao() as s:
        assert obter_metadado(s, 'chave') == '2'


def test_versao_do_conteudo_base():
    with conexao.sessao() as s:
        assert obter_versao_base(s) is None  # banco novo: nada instalado
        definir_versao_base(s, 3)
    with conexao.sessao() as s:
        assert obter_versao_base(s) == 3


def test_modo_tela_cheia_e_restaurado_do_banco():
    janela = Mock()
    janela.events.closing = Event(janela, should_lock=True)
    assert ler_tela_cheia() is False
    api = API(tela_cheia=ler_tela_cheia())
    api._vincular_janela(janela)
    assert api.janela_alternar_tela_cheia() == {"tela_cheia": True, "salva": True}
    assert API(tela_cheia=ler_tela_cheia()).janela_estado() == {"tela_cheia": True}
    assert api.janela_alternar_tela_cheia() == {"tela_cheia": False, "salva": True}
    assert ler_tela_cheia() is False
    assert janela.toggle_fullscreen.call_count == 2


def test_preferencias_persistem_e_modo_fixo_prevalece_na_abertura():
    api = API()
    with conexao.sessao() as s:
        definir_metadado(s, 'window_fullscreen', '1')
    api.preferencias_salvar({'janela': 'janela', 'volume': 35, 'justificativa': 'manual'})
    assert ler_tela_cheia() is False
    preferencias = API().preferencias_ler()
    assert preferencias['volume'] == 35
    assert preferencias['justificativa'] == 'manual'
    assert preferencias['somAbertura'] is True
    with conexao.sessao() as s:
        definir_metadado(s, 'window_fullscreen', '0')
    api.preferencias_salvar({'janela': 'tela-cheia'})
    assert ler_tela_cheia() is True
    janela = Mock()
    janela.events.closing = Event(janela, should_lock=True)
    api = API(tela_cheia=True)
    api._vincular_janela(janela)
    janela.events.closing.set()
    api.preferencias_salvar({'janela': 'lembrar'})
    assert ler_tela_cheia() is True
