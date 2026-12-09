"""Testes do histórico de partidas (serviço e bridge)."""
import json
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from sqlalchemy import event, func, select

from backend import config
from backend.api import API
from backend.database import conexao
from backend.database.inicializacao import inicializar_banco
from backend.database.models import Asset, Match, MatchSnapshotAsset, MatchTeam, MatchTurn, Question
from backend.partidas import servico
from backend.questoes.erros import DadosInvalidos, NaoEncontrado, OperacaoNaoPermitida
from backend.questoes.importador import importar_pacote_base

EXEMPLO = Path(__file__).parent / 'fixtures' / 'pacote_base_exemplo'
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


def novo_inicio(**settings):
    return {'id': str(uuid4()), 'teams': [{'name': 'A', 'members_count': 101}, {'name': 'B'}],
            'settings': {'vidas': 1, 'tempo': 20, 'ordemAleatoria': False, **settings}}


def foto_para_turno(questao):
    return {
        **{campo: questao[campo] for campo in ('statement', 'explanation', 'difficulty',
                                               'source_type', 'package', 'payload')},
        'assets': {id_: {'name': asset['name'], 'data_uri': asset['data_uri']}
                   for id_, asset in questao['assets'].items()},
    }


def incremental(questao, numero=1, equipe='A', rodada=1, pontos=100, correta=True):
    return {'turn_number': numero, 'team': equipe, 'round': rodada, 'points': pontos,
            'minigame_type': questao['minigame_type'], 'question_id': questao['id'],
            'question': foto_para_turno(questao), 'option_order': ['D', 'A', 'C', 'B'],
            'result': 'correct' if correta else 'wrong', 'answer': ['A' if correta else 'B'],
            'time_limit': 20, 'time_spent_ms': 2500}


def test_classificacao_incremental_desempata_pelo_turno_da_eliminacao():
    inicio = {**novo_inicio(), 'teams': [{'name': letra} for letra in 'ADCB']}
    pid = servico.iniciar_partida(inicio)['id']
    q = API().questoes_obter(Q_IDENTIFICACAO)['dados']
    turnos = [(1, 'A', True), (1, 'D', False), (1, 'C', True), (1, 'B', True),
              (2, 'A', False), (2, 'C', False)]
    for numero, (rodada, equipe, correta) in enumerate(turnos, start=1):
        servico.registrar_turno(pid, incremental(q, numero=numero, equipe=equipe, rodada=rodada,
                                                 pontos=100 if correta else 0, correta=correta))

    servico.finalizar_partida(pid, {'turn_count': len(turnos)})
    resultado = servico.obter_partida(pid)
    assert [(e['name'], e['placement'], e['points']) for e in resultado['teams']] == [
        ('B', 1, 100), ('C', 2, 100), ('A', 3, 100), ('D', 4, 0),
    ]
    assert resultado['winners'] == ['B']


def test_fluxo_incremental_idempotente_preserva_questao_e_svg_locais():
    api = API()
    inicio = novo_inicio()
    with ThreadPoolExecutor(max_workers=2) as pool:
        partidas = list(pool.map(servico.iniciar_partida, [inicio, inicio]))
    pid = partidas[0]['id']
    assert pid == partidas[1]['id'] == inicio['id']
    assert partidas[0]['teams'][0]['members_count'] == 101
    with pytest.raises(DadosInvalidos):
        servico.iniciar_partida({**inicio, 'mode': 'configured'})

    svg = '<svg xmlns="http://www.w3.org/2000/svg"><g id="regiao"/></svg>'
    imagem = api.assets_importar_svg(svg, 'Imagem local')['dados']
    entrada = {**api.questoes_obter(Q_IDENTIFICACAO)['dados']['payload'],
               'molecule_asset_id': imagem['id'], 'highlight': {'region_id': 'regiao'}}
    dados = {'minigame_type': 'identification', 'difficulty': 1, 'statement': 'Questão apresentada',
             'explanation': 'Justificativa apresentada', 'payload': entrada}
    exibida = api.questoes_criar(dados)['dados']
    local_id = exibida['id']
    assert api.questoes_atualizar(local_id, {**dados, 'statement': 'Texto alterado',
                                         'explanation': 'Justificativa alterada'})['ok']
    primeiro = incremental(exibida)
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert list(pool.map(lambda item: servico.registrar_turno(pid, item), [primeiro, primeiro])) == [
            {'turn_number': 1}, {'turn_number': 1},
        ]
    with pytest.raises(DadosInvalidos):
        servico.registrar_turno(pid, {**primeiro, 'time_spent_ms': 3000})
    assert api.questoes_remover(local_id)['ok']
    with conexao.sessao() as s:
        assert s.get(Asset, imagem['id']) is None
    segundo = incremental(exibida, numero=2, equipe='B', pontos=0, correta=False)
    assert api.partidas_registrar_turno(pid, segundo) == {'ok': True, 'dados': {'turn_number': 2}}
    final = {'turn_count': 2, 'rounds_played': 1}
    encerrada = api.partidas_finalizar(pid, final)['dados']
    assert api.partidas_finalizar(pid, final)['dados'] == encerrada
    assert api.partidas_registrar_turno(pid, primeiro)['ok']
    assert encerrada['end_reason'] == 'completed' and encerrada['winners'] == ['A']
    assert [(e['points'], e['lives'], e['best_streak'], e['current_streak']) for e in encerrada['teams']] == [
        (100, 1, 1, 1), (0, 0, 0, 0),
    ]
    assert contar(Match) == 1 and contar(MatchTurn) == 2 and contar(MatchSnapshotAsset) == 1
    detalhes = api.partidas_obter(pid)['dados']
    assert all(t['question_id'] is None and 'assets' not in t['question'] for t in detalhes['turns'])
    for numero in (1, 2):
        foto = api.partidas_obter_questao_turno(pid, numero)['dados']
        assert foto['id'] == local_id and foto['option_order'] == primeiro['option_order']
        assert foto['statement'] == 'Questão apresentada' and foto['explanation'] == 'Justificativa apresentada'
        assert foto['payload'] == entrada
        assert foto['assets'][imagem['id']]['data_uri'] == imagem['data_uri']
    assert api.partidas_remover(pid)['ok']
    assert contar(MatchSnapshotAsset) == 0


def test_falha_no_commit_desfaz_turno_equipes_e_svg_e_permite_nova_tentativa():
    api = API()
    pid = servico.iniciar_partida(novo_inicio())['id']
    item = incremental(api.questoes_obter(Q_IDENTIFICACAO)['dados'])
    fabrica = conexao.obter_fabrica_sessoes()

    def falhar_no_commit(s):
        s.flush()
        raise RuntimeError('falha após as escritas e antes do commit')

    event.listen(fabrica, 'before_commit', falhar_no_commit)
    try:
        erro = api.partidas_registrar_turno(pid, item)
        assert erro['erro']['codigo'] == 'erro_interno'
    finally:
        event.remove(fabrica, 'before_commit', falhar_no_commit)
    assert contar(MatchTurn) == contar(MatchSnapshotAsset) == 0
    assert servico.obter_partida(pid)['teams'][0]['points'] == 0
    assert api.partidas_registrar_turno(pid, item)['ok']
    assert servico.obter_partida(pid)['teams'][0]['points'] == 100


def test_recupera_partida_com_turnos_e_preserva_horario_preexistente(monkeypatch):
    api = API()
    partida = servico.iniciar_partida(novo_inicio())
    outra = servico.iniciar_partida(novo_inicio())
    pid = partida['id']
    item = incremental(api.questoes_obter(Q_IDENTIFICACAO)['dados'])
    servico.registrar_turno(pid, item)
    encerramento = datetime.fromisoformat(partida['started_at']) + timedelta(seconds=90)
    anterior = encerramento - timedelta(seconds=10)
    with conexao.sessao() as s:
        s.get(Match, outra['id']).finished_at = anterior
    conexao.fechar_conexoes()
    monkeypatch.setattr(servico, 'agora_utc', lambda: encerramento)
    assert servico.marcar_partidas_interrompidas() == 2
    salvo = servico.obter_partida(pid)
    assert salvo['status'] == 'abandoned' and salvo['end_reason'] == 'interrupted'
    assert salvo['started_at'] == partida['started_at'] and salvo['duration_seconds'] == 90
    assert salvo['finished_at'] == encerramento.isoformat()
    assert salvo['teams'][0]['points'] == 100 and salvo['rounds_played'] == salvo['turns_count'] == 1
    assert servico.obter_partida(outra['id'])['finished_at'] == anterior.isoformat()
    assert servico.marcar_partidas_interrompidas() == 0
    with pytest.raises(OperacaoNaoPermitida):
        servico.abandonar_partida(pid, {'turn_count': 1})


@pytest.mark.parametrize('mudanca', [
    {'points': 120}, {'round': 2}, {'team': 'B'}, {'time_limit': 10}, {'time_spent_ms': 20001},
    {'answer': ['C']}, {'option_order': ['A', 'A', 'B', 'C']}, {'is_supreme': True}, {'turn_number': 2},
])
def test_turno_inconsistente_e_rejeitado_sem_mudar_o_estado(mudanca):
    pid = servico.iniciar_partida(novo_inicio())['id']
    item = incremental(API().questoes_obter(Q_IDENTIFICACAO)['dados'])
    with pytest.raises(DadosInvalidos):
        servico.registrar_turno(pid, {**item, **mudanca})
    assert contar(MatchTurn) == contar(MatchSnapshotAsset) == 0


def test_resumo_incremental_nao_sobrescreve_turnos_ou_atribui_vitoria_a_abandono():
    pid = servico.iniciar_partida(novo_inicio())['id']
    servico.registrar_turno(pid, incremental(API().questoes_obter(Q_IDENTIFICACAO)['dados']))
    for resumo in ({'turn_count': 0}, {'turn_count': 1, 'rounds_played': 2},
                   {'turn_count': 1, 'winner': 'A'}, {'turn_count': 1, 'teams': [{'name': 'A', 'points': 80}]}):
        with pytest.raises(DadosInvalidos):
            servico.abandonar_partida(pid, resumo)
    with pytest.raises(DadosInvalidos):
        servico.finalizar_partida(pid, {'turn_count': 1})
    with pytest.raises(DadosInvalidos):
        servico.finalizar_partida(pid, resumo_final())
    abandono = servico.abandonar_partida(pid, {'turn_count': 1})
    assert abandono == servico.abandonar_partida(pid, {'turn_count': 1})
    assert abandono['end_reason'] == 'voluntary' and abandono['winners'] == []


def test_desafio_supremo_incremental_confirma_vitoria_direta_e_sequencia():
    pid = servico.iniciar_partida(novo_inicio(desafioSupremo=True, acertosDesafio=2, reduzirTempo=True))['id']
    q = API().questoes_obter(Q_IDENTIFICACAO)['dados']
    for item in (incremental(q), incremental(q, numero=2, equipe='B'),
                 {**incremental(q, numero=3, rodada=2, pontos=120), 'time_limit': 18},
                 {**incremental(q, numero=4, rodada=2, pontos=130), 'time_limit': 16, 'is_supreme': True}):
        servico.registrar_turno(pid, item)
    with pytest.raises(DadosInvalidos):
        servico.finalizar_partida(pid, {'turn_count': 4, 'winner': 'B'})
    assert servico.finalizar_partida(pid, {'turn_count': 4, 'winner': 'A'})['winners'] == ['A']


def test_partida_incremental_encerra_com_mais_de_mil_turnos():
    partida = servico.iniciar_partida(novo_inicio())
    pid = partida['id']
    q = API().questoes_obter(Q_IDENTIFICACAO)['dados']
    # Pré-carrega turnos confirmados para exercitar a fronteira sem mil transações.
    with conexao.sessao() as s:
        jogo = s.get(Match, pid)
        jogo.rounds_played = 500
        for equipe in jogo.teams:
            equipe.current_streak = equipe.best_streak = 500
            equipe.points = sum(100 if seq == 1 else 100 + 10 * seq for seq in range(1, 501))
        s.add_all(MatchTurn(match_id=pid, team_id=partida['teams'][i % 2]['id'], turn_number=i + 1,
                            round_number=i // 2 + 1, minigame_type='identification',
                            result='correct', request_digest='anterior', is_supreme=False) for i in range(1000))
    with pytest.raises(DadosInvalidos):
        servico.finalizar_partida(pid, {**resumo_final(), 'turns': [turno(1, 'A', 'correct')] * 1001})
    servico.registrar_turno(pid, incremental(q, numero=1001, rodada=501, pontos=5110))
    servico.registrar_turno(pid, incremental(q, numero=1002, equipe='B', rodada=501, pontos=0, correta=False))
    assert servico.finalizar_partida(pid, {'turn_count': 1002})['turns_count'] == 1002


def test_configuracoes_opcionais_validam_campos_conhecidos_e_preservam_extras():
    for settings in ({'vidas': 0}, {'tempo': -1}, {'dificuldade': 4}, {'acertosDesafio': 0}):
        with pytest.raises(DadosInvalidos):
            servico.iniciar_partida(novo_inicio(**settings))
    legado = servico.iniciar_partida({'teams': [{'name': 'A'}, {'name': 'B'}], 'settings': {'regra_antiga': 'x'}})
    assert legado['settings'] == {'regra_antiga': 'x'}


def test_snapshot_antigo_busca_apenas_os_assets_referenciados(monkeypatch):
    from backend.partidas import snapshots

    pid = iniciar()['id']
    servico.finalizar_partida(pid, resumo_final())
    with conexao.sessao() as s:
        t = s.scalar(select(MatchTurn).where(MatchTurn.match_id == pid, MatchTurn.turn_number == 1))
        t.question_snapshot = {k: v for k, v in t.question_snapshot.items() if k not in ('asset_refs', 'explanation')}
    consultados = []
    buscar = snapshots.buscar_assets

    def buscar_referencias(s, ids):
        consultados.append(ids)
        return buscar(s, ids)

    monkeypatch.setattr(snapshots, 'buscar_assets', buscar_referencias)
    foto = servico.obter_questao_do_turno(pid, 1)
    assert consultados == [{'etanol'}]
    assert 'explanation' not in foto and list(foto['assets']) == ['etanol']


def test_snapshot_incremental_interpreta_os_seis_payloads_do_pacote_oficial(monkeypatch):
    monkeypatch.setattr(config, 'ASSETS_BASE_DIR', config.BACKEND_DIR / 'questoes' / 'assets' / 'base')
    importar_pacote_base()
    api = API()
    formatos = {
        'card_association': ('cards', 'correct_pair'), 'find_difference': ('molecules', 'correct_molecule_id'),
        'identification': ('alternatives', 'correct_alternative_id'),
        'molecular_analysis': ('alternatives', 'correct_alternative_id'),
        'function_molecule': ('cards', 'correct_card_id'), 'function_order': ('molecules', 'correct_order'),
    }
    for minigame, (campo_opcoes, campo_correto) in formatos.items():
        filtros = {'minigame_type': minigame, 'source_type': 'base', 'limite': 1}
        inicial = api.questoes_listar(filtros)['dados']['items'][0]
        q = api.questoes_obter(inicial['id'])['dados']
        payload = q['payload']
        gabarito = payload[campo_correto]
        pid = servico.iniciar_partida(novo_inicio())['id']
        item = {**incremental(q), 'option_order': [opcao['id'] for opcao in reversed(payload[campo_opcoes])],
                'answer': gabarito if isinstance(gabarito, list) else [gabarito]}
        assert api.partidas_registrar_turno(pid, item)['ok'], minigame
        foto = api.partidas_obter_questao_turno(pid, 1)['dados']
        assert foto['payload'] == payload and foto['explanation'] == q['explanation']
        assert {ident: asset['data_uri'] for ident, asset in foto['assets'].items()} == {
            ident: asset['data_uri'] for ident, asset in q['assets'].items()
        }


def test_ordem_aleatoria_respeita_equipes_pendentes_e_a_troca_de_rodada():
    dados = novo_inicio(vidas=3, ordemAleatoria=True)
    dados['teams'].append({'name': 'C'})
    pid = servico.iniciar_partida(dados)['id']
    q = API().questoes_obter(Q_IDENTIFICACAO)['dados']
    servico.registrar_turno(pid, incremental(q))
    servico.registrar_turno(pid, incremental(q, numero=2, equipe='C'))
    with pytest.raises(DadosInvalidos):
        servico.registrar_turno(pid, incremental(q, numero=3, equipe='C', pontos=120))
    servico.registrar_turno(pid, incremental(q, numero=3, equipe='B'))
    with pytest.raises(DadosInvalidos):
        servico.registrar_turno(pid, incremental(q, numero=4, equipe='B', rodada=2, pontos=120))
    servico.registrar_turno(pid, incremental(q, numero=4, equipe='C', rodada=2, pontos=120))
