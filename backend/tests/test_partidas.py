"""Testes do histórico de partidas (serviço e bridge)."""
import json

import pytest
from sqlalchemy import func, select

from backend import config
from backend.api import API
from backend.database import conexao
from backend.database.inicializacao import inicializar_banco
from backend.database.models import Match, MatchTeam, MatchTurn, Question
from backend.partidas import servico
from backend.questoes.erros import DadosInvalidos, NaoEncontrado, OperacaoNaoPermitida
from backend.questoes.importador import importar_pacote_base

EXEMPLO = config.BASE_DIR / 'docs' / 'pacote_base_exemplo'
Q_IDENTIFICACAO = '5b0e7c52-3f7e-4d8a-9a51-1c2f4e6b8d01'
Q_DIFERENCA = '5b0e7c52-3f7e-4d8a-9a51-1c2f4e6b8d02'


@pytest.fixture(autouse=True)
def ambiente(pasta_dados, monkeypatch):
    monkeypatch.setattr(config, 'ASSETS_BASE_DIR', EXEMPLO / 'assets')
    inicializar_banco()
    importar_pacote_base(EXEMPLO / 'pacote_base.json', EXEMPLO / 'assets')


def iniciar(equipes=('A', 'B', 'C')):
    return servico.iniciar_partida({
        'mode': 'quick',
        'settings': {'difficulty': 1, 'time': 20, 'extra_time': 25, 'lives': 3},
        'teams': [{'name': nome, 'members_count': 3} for nome in equipes],
    })


def turno(rodada, equipe, resultado, pontos=0, questao=Q_IDENTIFICACAO, minigame='identification'):
    return {'round': rodada, 'team': equipe, 'minigame_type': minigame, 'question_id': questao,
            'result': resultado, 'points': pontos, 'time_limit': 20, 'time_spent_ms': 8000, 'answer': 'A'}


def resumo_final():
    return {
        'teams': [
            {'name': 'A', 'points': 210, 'lives': 2, 'best_streak': 2},
            {'name': 'B', 'points': 100, 'lives': 0, 'best_streak': 1},
            {'name': 'C', 'points': 210, 'lives': 0, 'best_streak': 2},
        ],
        'turns': [
            turno(1, 'A', 'correct', 100),
            turno(1, 'B', 'correct', 100, Q_DIFERENCA, 'find_difference'),
            turno(1, 'C', 'wrong'),
            turno(2, 'A', 'correct', 110),
            turno(2, 'B', 'timeout', questao=None),
        ],
    }


def contar(alvo):
    with conexao.sessao() as s:
        return s.scalar(select(func.count()).select_from(alvo))


# --- Iniciar ------------------------------------------------------------------------

def test_iniciar_partida():
    p = iniciar()
    assert p['status'] == 'in_progress'
    assert p['status_name'] == 'Em andamento'
    assert p['mode_name'] == 'Partida rápida'
    assert [(e['name'], e['turn_order'], e['members_count']) for e in p['teams']] == [
        ('A', 1, 3), ('B', 2, 3), ('C', 3, 3)]
    assert p['settings']['lives'] == 3
    assert p['finished_at'] is None and p['turns_count'] == 0


@pytest.mark.parametrize('dados, campo', [
    ({'teams': [{'name': 'A'}]}, 'teams'),                                     # uma equipe só
    ({'teams': [{'name': n} for n in 'ABCDE']}, 'teams'),                      # cinco equipes
    ({'teams': [{'name': 'A'}, {'name': ' a '}]}, ''),                         # nomes repetidos
    ({'mode': 'xyz', 'teams': [{'name': 'A'}, {'name': 'B'}]}, 'mode'),
    ({'teams': [{'name': 'A', 'members_count': -1}, {'name': 'B'}]}, 'teams.0.members_count'),
    ({'teams': [{'name': 'A', 'alunos': ['João']}, {'name': 'B'}]}, 'teams.0.alunos'),  # sem nomes de alunos
])
def test_iniciar_com_dados_invalidos(dados, campo):
    with pytest.raises(DadosInvalidos) as erro:
        servico.iniciar_partida(dados)
    assert campo in {d['campo'] for d in erro.value.detalhes}


# --- Finalizar ----------------------------------------------------------------------

def test_finalizar_partida_grava_resumo_colocacao_e_turnos():
    p = servico.finalizar_partida(iniciar()['id'], resumo_final())
    assert p['status'] == 'finished'
    assert p['finished_at'] is not None and p['duration_seconds'] >= 0
    assert [(e['name'], e['placement'], e['points']) for e in p['teams']] == [
        ('A', 1, 210), ('C', 1, 210), ('B', 3, 100)]    # empate divide o 1º lugar
    assert p['winners'] == ['A', 'C']
    assert [e['eliminated'] for e in p['teams']] == [False, True, True]
    assert p['rounds_played'] == 2
    assert p['turns_count'] == 5
    primeiro = p['turns'][0]
    assert primeiro['turn_number'] == 1 and primeiro['result_name'] == 'Acerto'
    assert primeiro['question']['statement'] == 'Qual função orgânica está destacada na molécula?'
    assert primeiro['question']['payload']['correct_alternative_id'] == 'A'
    assert p['turns'][4]['question'] is None and p['turns'][4]['result_name'] == 'Tempo esgotado'


def test_vencedora_do_desafio_supremo_fica_em_primeiro_mesmo_com_menos_pontos():
    partida = servico.finalizar_partida(iniciar()['id'], {**resumo_final(), 'winner': 'B'})
    assert partida['winners'] == ['B']
    assert {e['name']: e['placement'] for e in partida['teams']} == {'B': 1, 'A': 2, 'C': 2}

    with pytest.raises(DadosInvalidos):
        servico.finalizar_partida(iniciar()['id'], {**resumo_final(), 'winner': 'Z'})


def test_finalizar_exige_todas_as_equipes():
    resumo = resumo_final()
    resumo['teams'].pop()
    with pytest.raises(DadosInvalidos, match='Dados inválidos') as erro:
        servico.finalizar_partida(iniciar()['id'], resumo)
    assert any('C' in d['mensagem'] for d in erro.value.detalhes)


@pytest.mark.parametrize('alterar, campo', [
    (lambda r: r['teams'].append({'name': 'D', 'points': 0}), 'resumo.teams.3.name'),
    (lambda r: r['turns'][0].update(team='Z'), 'resumo.turns.0.team'),
    (lambda r: r['turns'][0].update(question_id='nao-existe'), 'resumo.turns.0.question_id'),
    (lambda r: r['turns'][0].update(minigame_type='card_association'), 'resumo.turns.0.minigame_type'),
    (lambda r: r['turns'][0].update(result='talvez'), 'resumo.turns.0.result'),
    (lambda r: r['turns'][0].update(round=0), 'resumo.turns.0.round'),
    (lambda r: r['teams'][0].update(points=-5), 'resumo.teams.0.points'),
])
def test_finalizar_com_resumo_invalido_nao_grava_nada(alterar, campo):
    partida = iniciar()
    resumo = resumo_final()
    alterar(resumo)
    with pytest.raises(DadosInvalidos) as erro:
        servico.finalizar_partida(partida['id'], resumo)
    assert campo in {d['campo'] for d in erro.value.detalhes}
    assert servico.obter_partida(partida['id'])['status'] == 'in_progress'
    assert contar(MatchTurn) == 0


def test_nao_finaliza_duas_vezes():
    pid = iniciar()['id']
    servico.finalizar_partida(pid, resumo_final())
    with pytest.raises(OperacaoNaoPermitida, match='finalizada'):
        servico.finalizar_partida(pid, resumo_final())


def test_finalizar_partida_inexistente():
    with pytest.raises(NaoEncontrado):
        servico.finalizar_partida('nao-existe', resumo_final())


# --- Abandonar -------------------------------------------------------------------------

def test_abandonar_sem_resumo():
    p = servico.abandonar_partida(iniciar()['id'])
    assert p['status'] == 'abandoned' and p['status_name'] == 'Abandonada'
    assert p['finished_at'] is not None
    assert p['winners'] == [] and all(e['placement'] is None for e in p['teams'])


def test_abandonar_com_resumo_parcial():
    p = servico.abandonar_partida(iniciar()['id'], {
        'teams': [{'name': 'A', 'points': 100, 'lives': 3}],
        'turns': [turno(1, 'A', 'correct', 100)],
    })
    assert p['turns_count'] == 1
    assert next(e for e in p['teams'] if e['name'] == 'A')['points'] == 100
    assert p['winners'] == []


def test_abandonar_partida_ja_finalizada_e_proibido():
    pid = iniciar()['id']
    servico.finalizar_partida(pid, resumo_final())
    with pytest.raises(OperacaoNaoPermitida):
        servico.abandonar_partida(pid)


def test_partidas_interrompidas_viram_abandonadas_ao_abrir_o_app():
    em_andamento = iniciar()['id']
    finalizada = iniciar()['id']
    servico.finalizar_partida(finalizada, resumo_final())

    assert servico.marcar_partidas_interrompidas() == 1
    assert servico.obter_partida(em_andamento)['status'] == 'abandoned'
    assert servico.obter_partida(finalizada)['status'] == 'finished'
    assert servico.marcar_partidas_interrompidas() == 0


# --- Consultar / remover ------------------------------------------------------------------

def test_listar_partidas_com_filtros_e_paginacao():
    a = iniciar()['id']
    b = iniciar()['id']
    servico.finalizar_partida(b, resumo_final())
    iniciar()

    todas = servico.listar_partidas()
    assert todas['total'] == 3
    assert todas['items'][0]['started_at'] >= todas['items'][-1]['started_at']  # mais recentes primeiro
    assert 'turns' not in todas['items'][0]
    finalizadas = servico.listar_partidas({'status': 'finished'})
    assert finalizadas['total'] == 1 and finalizadas['items'][0]['turns_count'] == 5
    assert servico.listar_partidas({'mode': 'configured'})['total'] == 0
    assert len(servico.listar_partidas({'limite': 1, 'deslocamento': 1})['items']) == 1
    assert a in {p['id'] for p in todas['items']}


def test_listar_com_filtro_invalido():
    with pytest.raises(DadosInvalidos) as erro:
        servico.listar_partidas({'status': 'xyz', 'limite': 0})
    assert {'filtros.status', 'filtros.limite'} <= {d['campo'] for d in erro.value.detalhes}


def test_remover_partida_apaga_equipes_e_turnos():
    pid = iniciar()['id']
    servico.finalizar_partida(pid, resumo_final())
    servico.remover_partida(pid)
    assert (contar(Match), contar(MatchTeam), contar(MatchTurn)) == (0, 0, 0)


def test_remover_partida_em_andamento_e_proibido():
    with pytest.raises(OperacaoNaoPermitida):
        servico.remover_partida(iniciar()['id'])


def test_historico_continua_se_a_questao_for_apagada():
    pid = iniciar()['id']
    servico.finalizar_partida(pid, resumo_final())
    with conexao.sessao() as s:
        s.delete(s.get(Question, Q_IDENTIFICACAO))
    p = servico.obter_partida(pid)
    assert p['turns'][0]['question_id'] is None
    assert p['turns'][0]['question']['statement'] == 'Qual função orgânica está destacada na molécula?'


# --- Bridge -------------------------------------------------------------------------------

def test_fluxo_pela_bridge_e_respostas_em_json():
    api = API()
    r = api.partidas_iniciar({'teams': [{'name': 'A'}, {'name': 'B'}]})
    assert r['ok'] is True
    pid = r['dados']['id']
    fim = api.partidas_finalizar(pid, {'teams': [{'name': 'A', 'points': 100}, {'name': 'B', 'points': 0}]})
    assert fim['ok'] is True and fim['dados']['winners'] == ['A']
    for resposta in (fim, api.partidas_listar(), api.partidas_obter(pid), api.partidas_metadados()):
        json.dumps(resposta)
    assert api.partidas_remover(pid) == {'ok': True, 'dados': {'id': pid}}
    assert api.partidas_obter(pid)['erro']['codigo'] == 'nao_encontrado'


def test_erro_pela_bridge_vem_em_portugues():
    r = API().partidas_iniciar({'teams': [{'name': 'A'}]})
    assert r['ok'] is False and r['erro']['codigo'] == 'dados_invalidos'
    assert {'campo': 'teams', 'mensagem': 'Precisa ter pelo menos 2 item(ns)'} in r['erro']['detalhes']


def test_registra_questao_no_terminal_apenas_em_desenvolvimento(monkeypatch, caplog):
    api = API()
    texto = 'Enunciado: Ordene as cartas\nResposta correta: 2 → 1'
    caplog.set_level('INFO', logger='backend.api.partida')

    monkeypatch.delenv('QUIMATIVA_DEV', raising=False)
    assert api.partidas_diagnostico_terminal_ativo() is False
    assert api.partidas_registrar_questao_terminal(texto) is None
    assert texto not in caplog.text

    monkeypatch.setenv('QUIMATIVA_DEV', '1')
    assert api.partidas_registrar_questao_terminal(texto) is None
    assert f'Questão em jogo\n{texto}' in caplog.messages
