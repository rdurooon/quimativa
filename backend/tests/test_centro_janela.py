from types import SimpleNamespace
from unittest.mock import Mock

from backend import app
from backend.app import calcular_centro


def test_calcular_centro_da_tela_principal():
    telas = [
        SimpleNamespace(x=0, y=0, width=1920, height=1080),
        SimpleNamespace(x=-1920, y=0, width=1920, height=1080),
    ]

    x, y, largura, altura = calcular_centro(telas, 1280, 720)

    assert (x, y, largura, altura) == (320, 180, 1280, 720)


def test_calcular_centro_reduz_janela_maior_que_a_tela():
    telas = [SimpleNamespace(x=0, y=0, width=800, height=600)]

    x, y, largura, altura = calcular_centro(telas, 1280, 720)

    assert (x, y, largura, altura) == (0, 0, 800, 600)


def test_pagina_inicial_de_desenvolvimento_aponta_para_home_quando_vite_responde(monkeypatch):
    conexao = Mock()
    conexao.getresponse.return_value.status = 200
    conexao.getresponse.return_value.getheader.return_value = 'text/html; charset=utf-8'
    monkeypatch.setattr(app, 'HTTPConnection', lambda *args, **kwargs: conexao)

    assert app.obter_pagina_inicial(True) == 'http://127.0.0.1:5173/home.html'
    conexao.request.assert_called_once_with('HEAD', '/home.html')
    conexao.close.assert_called_once()


def test_pagina_inicial_de_producao_usa_frontend_absoluto(monkeypatch, tmp_path):
    frontend = tmp_path / 'frontend'
    pagina = frontend / 'dist' / 'home.html'
    pagina.parent.mkdir(parents=True)
    pagina.write_text('<!doctype html>', encoding='utf-8')
    monkeypatch.setattr(app.config, 'FRONTEND_DIR', frontend)

    assert app.obter_pagina_inicial(False) == str(pagina)


def test_pagina_inicial_de_producao_nao_depende_do_diretorio_atual(
    monkeypatch, tmp_path
):
    frontend = tmp_path / 'frontend'
    pagina = frontend / 'dist' / 'home.html'
    pagina.parent.mkdir(parents=True)
    pagina.write_text('<!doctype html>', encoding='utf-8')
    monkeypatch.setattr(app.config, 'FRONTEND_DIR', frontend)
    monkeypatch.chdir(tmp_path.parent)

    assert app.obter_pagina_inicial(False) == str(pagina)


def test_janela_nativa_abre_build_com_vite_desligado_em_modo_dev(monkeypatch, tmp_path):
    chamadas = {}
    pagina = tmp_path / 'dist' / 'home.html'
    pagina.parent.mkdir()
    pagina.write_text('<!doctype html>', encoding='utf-8')
    monkeypatch.setattr(app.config, 'FRONTEND_DIR', tmp_path)
    conexao = Mock()
    conexao.request.side_effect = ConnectionRefusedError
    monkeypatch.setattr(app, 'HTTPConnection', lambda *args, **kwargs: conexao)

    class Eventos:
        shown = None

    class Janela:
        events = Eventos()

    monkeypatch.setattr(app, 'inicializar_banco', lambda: None)
    monkeypatch.setattr(app, 'carregar_questoes_base', lambda: None)
    monkeypatch.setattr(app, 'fechar_partidas_interrompidas', lambda: None)
    monkeypatch.setattr(app, 'ler_tela_cheia', lambda: True)
    monkeypatch.setattr(app, 'fechar_conexoes', lambda: None)
    monkeypatch.setattr(app.webview, 'screens', [])
    monkeypatch.setattr(app.webview, 'create_window',
                        lambda **kwargs: chamadas.update(kwargs) or Janela())
    monkeypatch.setattr(app.webview, 'start', lambda: None)
    monkeypatch.setenv('QUIMATIVA_DEV', '1')

    app.main()

    assert chamadas['url'] == str(pagina)
    assert 'frameless' not in chamadas
    assert 'easy_drag' not in chamadas
    assert 'draggable' not in chamadas
    assert chamadas['fullscreen'] is True
    assert chamadas['js_api'].janela_estado() == {'tela_cheia': True}
    assert chamadas['js_api'].partidas_diagnostico_terminal_ativo() is True
