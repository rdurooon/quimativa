"""Serviço do histórico de partidas.

O fluxo incremental confirma cada turno antes do encerramento. O contrato
anterior de resumo completo continua disponível para clientes legados.
"""
from __future__ import annotations

import logging
from contextlib import contextmanager
from hashlib import sha256
from json import dumps
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select, text, update
from sqlalchemy.orm import selectinload

from backend.database.base import agora_utc
from backend.database.conexao import sessao
from backend.database.models import Match, MatchTeam, MatchTurn, Question
from backend.partidas.schemas import FiltrosPartidas, InicioPartida, ResumoPartida, TurnoIncremental
from backend.partidas.snapshots import completar_foto, foto_da_questao, foto_enviada, foto_sem_assets
from backend.partidas.tipos import (
    NOMES_MODOS,
    NOMES_RESULTADOS,
    NOMES_SITUACOES,
    EndReason,
    MatchMode,
    MatchStatus,
    TurnResult,
)
from backend.questoes.erros import DadosInvalidos, NaoEncontrado, OperacaoNaoPermitida, traduzir_erros
from backend.questoes.schemas.base import normalizar
from backend.questoes.tipos import NOMES_MINIJOGOS, MinigameType

log = logging.getLogger(__name__)


# --- Auxiliares -----------------------------------------------------------------


def _validar(schema: type[BaseModel], dados: Any, prefixo: str = ''):
    if dados is None:
        dados = {}
    if not isinstance(dados, dict):
        raise DadosInvalidos([{'campo': prefixo, 'mensagem': 'Formato inválido (esperado um objeto)'}])
    try:
        return schema.model_validate(dados)
    except ValidationError as erro:
        raise DadosInvalidos(traduzir_erros(erro, prefixo)) from None


def _obter_ou_erro(s, partida_id: Any) -> Match:
    partida = s.get(Match, partida_id) if isinstance(partida_id, str) else None
    if partida is None:
        raise NaoEncontrado('Partida não encontrada')
    return partida


def _exigir_em_andamento(partida: Match) -> None:
    if partida.status != MatchStatus.IN_PROGRESS:
        raise OperacaoNaoPermitida(
            f'A partida já está {NOMES_SITUACOES[MatchStatus(partida.status)].lower()}'
        )


@contextmanager
def _escrita():
    # O PyWebView atende em threads. No SQLite, reserve a escrita antes de ler o estado.
    with sessao() as s:
        s.execute(text('BEGIN IMMEDIATE'))
        yield s


def _invalido(campo: str, mensagem: str) -> None:
    raise DadosInvalidos([{'campo': campo, 'mensagem': mensagem}])


def _calcular_colocacao(equipes: list[MatchTeam], vencedora: str | None,
                        eliminacoes: dict[str, int]) -> None:
    """Desempata por sobrevivência e mantém a colocação compartilhada se não houve eliminação."""
    def chave(e: MatchTeam) -> tuple[bool, int, float]:
        venceu = vencedora is not None and normalizar(e.name) == normalizar(vencedora)
        return venceu, e.points, eliminacoes.get(e.id, float('inf'))

    ordenadas = sorted(equipes, key=chave, reverse=True)
    for indice, equipe in enumerate(ordenadas):
        if indice and chave(equipe) == chave(ordenadas[indice - 1]):
            equipe.placement = ordenadas[indice - 1].placement
        else:
            equipe.placement = indice + 1


def _aplicar_resumo(s, partida: Match, resumo: ResumoPartida, *, exigir_todas: bool) -> None:
    equipes = {normalizar(e.name): e for e in partida.teams}
    problemas = []

    if resumo.winner is not None and normalizar(resumo.winner) not in equipes:
        problemas.append({'campo': 'resumo.winner',
                          'mensagem': f'Equipe "{resumo.winner}" não participa desta partida'})

    nomes_resumo = set()
    for indice, item in enumerate(resumo.teams):
        chave = normalizar(item.name)
        equipe = equipes.get(chave)
        if equipe is None:
            problemas.append({'campo': f'resumo.teams.{indice}.name',
                              'mensagem': f'Equipe "{item.name}" não participa desta partida'})
            continue
        nomes_resumo.add(chave)
        equipe.points = item.points
        equipe.lives = item.lives
        equipe.best_streak = item.best_streak
    if exigir_todas and (faltando := set(equipes) - nomes_resumo):
        nomes = ', '.join(sorted(equipes[c].name for c in faltando))
        problemas.append({'campo': 'resumo.teams', 'mensagem': f'Faltam os dados da(s) equipe(s): {nomes}'})

    ids_questoes = {t.question_id for t in resumo.turns if t.question_id}
    questoes = {
        q.id: q for q in s.scalars(
            select(Question).where(Question.id.in_(ids_questoes)).options(selectinload(Question.package))
        )
    } if ids_questoes else {}

    turnos = []
    for indice, item in enumerate(resumo.turns, start=1):
        campo = f'resumo.turns.{indice - 1}'
        equipe = equipes.get(normalizar(item.team))
        if equipe is None:
            problemas.append({'campo': f'{campo}.team',
                              'mensagem': f'Equipe "{item.team}" não participa desta partida'})
            continue
        questao = None
        if item.question_id:
            questao = questoes.get(item.question_id)
            if questao is None:
                problemas.append({'campo': f'{campo}.question_id', 'mensagem': 'Questão não encontrada'})
                continue
            if questao.minigame_type != item.minigame_type:
                problemas.append({'campo': f'{campo}.minigame_type',
                                  'mensagem': 'O minijogo não corresponde ao da questão'})
                continue
        turnos.append(MatchTurn(
            team=equipe,
            turn_number=indice,
            round_number=item.round,
            minigame_type=item.minigame_type.value,
            question_id=questao.id if questao else None,
            question_snapshot=foto_da_questao(s, partida.id, questao) if questao else None,
            result=item.result.value,
            points=item.points,
            time_limit=item.time_limit,
            time_spent_ms=item.time_spent_ms,
            answer=item.answer,
        ))

    if problemas:
        raise DadosInvalidos(problemas)

    if turnos:
        rodadas = [t.round_number for t in turnos]
        if any(atual < anterior for anterior, atual in zip(rodadas, rodadas[1:])):
            _invalido('resumo.turns', 'Os turnos devem estar em ordem de rodada')
        if resumo.rounds_played is not None and resumo.rounds_played < rodadas[-1]:
            _invalido('resumo.rounds_played', 'O total não pode ser menor que a última rodada registrada')
        partida.turns = turnos
    if resumo.rounds_played is not None:
        partida.rounds_played = resumo.rounds_played
    elif turnos:
        partida.rounds_played = max(t.round_number for t in turnos)


# --- Serialização -------------------------------------------------------------


def _serializar_equipe(e: MatchTeam) -> dict:
    return {
        'id': e.id,
        'name': e.name,
        'turn_order': e.turn_order,
        'members_count': e.members_count,
        'points': e.points,
        'lives': e.lives,
        'best_streak': e.best_streak,
        'current_streak': e.current_streak,
        'placement': e.placement,
        'eliminated': e.lives == 0,
    }


def _serializar_turno(t: MatchTurn) -> dict:
    return {
        'turn_number': t.turn_number,
        'round': t.round_number,
        'team': t.team.name,
        'minigame_type': t.minigame_type,
        'minigame_name': NOMES_MINIJOGOS[MinigameType(t.minigame_type)],
        'question_id': t.question_id,
        'question': foto_sem_assets(t.question_snapshot),
        'is_supreme': t.is_supreme,
        'result': t.result,
        'result_name': NOMES_RESULTADOS[TurnResult(t.result)],
        'points': t.points,
        'time_limit': t.time_limit,
        'time_spent_ms': t.time_spent_ms,
        'answer': t.answer,
    }


def serializar_partida(p: Match, *, total_turnos: int | None = None, com_turnos: bool = False) -> dict:
    equipes = sorted(p.teams, key=lambda e: (e.placement is None, e.placement or 0, e.turn_order))
    duracao = None
    if p.finished_at and p.started_at:
        duracao = int((p.finished_at - p.started_at).total_seconds())
    dados = {
        'id': p.id,
        'mode': p.mode,
        'mode_name': NOMES_MODOS[MatchMode(p.mode)],
        'status': p.status,
        'status_name': NOMES_SITUACOES[MatchStatus(p.status)],
        'settings': p.settings,
        'rounds_played': p.rounds_played,
        'started_at': p.started_at.isoformat() if p.started_at else None,
        'finished_at': p.finished_at.isoformat() if p.finished_at else None,
        'end_reason': p.end_reason,
        'duration_seconds': duracao,
        'teams': [_serializar_equipe(e) for e in equipes],
        'winners': [e.name for e in equipes if e.placement == 1],
        'turns_count': total_turnos if total_turnos is not None else len(p.turns),
    }
    if com_turnos:
        dados['turns'] = [_serializar_turno(t) for t in p.turns]
    return dados


# --- Operações ----------------------------------------------------------------


def obter_metadados() -> dict:
    return {
        'modes': [{'value': m.value, 'name': NOMES_MODOS[m]} for m in MatchMode],
        'statuses': [{'value': s.value, 'name': NOMES_SITUACOES[s]} for s in MatchStatus],
        'results': [{'value': r.value, 'name': NOMES_RESULTADOS[r]} for r in TurnResult],
    }


def iniciar_partida(dados: dict) -> dict:
    entrada = _validar(InicioPartida, dados)
    partida_id = str(entrada.id) if entrada.id is not None else None
    settings = entrada.settings.model_dump(mode='json', exclude_unset=True)
    equipes = [(e.name, e.members_count) for e in entrada.teams]
    with _escrita() as s:
        existente = s.get(Match, partida_id) if partida_id else None
        if existente is not None:
            if (existente.mode != entrada.mode or existente.settings != settings
                    or [(e.name, e.members_count) for e in existente.teams] != equipes):
                _invalido('id', 'Identificador já utilizado com outros dados de partida')
            return serializar_partida(existente, total_turnos=_numero_de_turnos(s, existente.id))

        partida = Match(
            id=partida_id,
            mode=entrada.mode.value,
            status=MatchStatus.IN_PROGRESS,
            settings=settings,
            teams=[
                MatchTeam(name=nome, turn_order=ordem, members_count=quantidade,
                          lives=_vidas_iniciais(settings), current_streak=0)
                for ordem, (nome, quantidade) in enumerate(equipes, start=1)
            ],
        )
        s.add(partida)
        s.flush()
        return serializar_partida(partida, total_turnos=0)


def _vidas_iniciais(settings: dict) -> int | None:
    return settings.get('vidas') or settings.get('lives')


def _ultimo_turno(s, partida_id: str) -> MatchTurn | None:
    return s.scalar(select(MatchTurn).where(MatchTurn.match_id == partida_id)
                    .order_by(MatchTurn.turn_number.desc()).limit(1))


def _numero_de_turnos(s, partida_id: str) -> int:
    return s.scalar(select(func.count()).select_from(MatchTurn).where(MatchTurn.match_id == partida_id))


def _vencedora_direta(ultimo: MatchTurn | None) -> str | None:
    if ultimo and ultimo.is_supreme and ultimo.result == TurnResult.CORRECT:
        return ultimo.team.name
    return None


def _validar_ordem(s, partida: Match, equipe: MatchTeam, item: TurnoIncremental,
                   ultimo: MatchTurn | None) -> None:
    ativas = [e.id for e in partida.teams if e.lives != 0]
    if equipe.id not in ativas or len(ativas) <= 1 or _vencedora_direta(ultimo):
        _invalido('turno.team', 'Essa equipe não pode jogar neste momento')

    desafio_pendente = (partida.settings.get('desafioSupremo') and ultimo and not ultimo.is_supreme
                        and ultimo.result == TurnResult.CORRECT
                        and ultimo.team.current_streak == partida.settings.get('acertosDesafio'))
    if item.is_supreme:
        if (not desafio_pendente or ultimo.team_id != equipe.id or ultimo.round_number != item.round
                or ultimo.minigame_type != item.minigame_type):
            _invalido('turno.is_supreme', 'O turno não corresponde a um Desafio supremo desbloqueado')
        return
    if desafio_pendente:
        _invalido('turno.is_supreme', 'O próximo turno deve registrar o Desafio supremo desbloqueado')

    rodada = partida.rounds_played or 1
    jogaram = set(s.scalars(select(MatchTurn.team_id).where(
        MatchTurn.match_id == partida.id, MatchTurn.round_number == rodada, MatchTurn.is_supreme.is_(False),
    )).all()) if ultimo else set()
    pendentes = [identificador for identificador in ativas if identificador not in jogaram]
    if not pendentes:
        rodada += 1
        pendentes = ativas if not partida.settings.get('ordemAleatoria') else [
            identificador for identificador in ativas if identificador != ultimo.team_id
        ]
    if item.round != rodada:
        _invalido('turno.round', f'A próxima rodada esperada é {rodada}')
    if not partida.settings.get('ordemAleatoria') or not ultimo:
        pendentes = pendentes[:1]
    if equipe.id not in pendentes:
        _invalido('turno.team', 'A equipe está fora da ordem de jogada desta rodada')


def _validar_resposta(item: TurnoIncremental, payload: dict) -> None:
    opcoes = payload.get('alternatives') or payload.get('cards') or payload['molecules']
    ids = {opcao['id'] for opcao in opcoes}
    if len(item.option_order) != len(ids) or set(item.option_order) != ids:
        _invalido('turno.option_order', 'A ordem apresentada precisa conter todas as opções da questão')

    resposta = [item.answer] if isinstance(item.answer, str) else item.answer or []
    if len(resposta) != len(set(resposta)) or not set(resposta) <= ids:
        _invalido('turno.answer', 'A resposta contém opções repetidas ou que não existem na questão')
    ordem = payload.get('correct_order')
    corretas = ordem or payload.get('correct_pair') or [
        payload.get('correct_alternative_id') or payload.get('correct_card_id') or payload['correct_molecule_id']
    ]
    acertos = [opcao == ordem[posicao] if ordem else opcao in corretas
               for posicao, opcao in enumerate(resposta)]
    if not all(acertos[:-1]):
        _invalido('turno.answer', 'A resposta registra seleções após o primeiro erro')
    if not all(acertos):
        esperado = TurnResult.WRONG
    elif len(resposta) == len(corretas):
        esperado = TurnResult.CORRECT
    else:
        esperado = TurnResult.TIMEOUT
    if item.result != esperado:
        _invalido('turno.result', 'O resultado não corresponde à resposta registrada')
    if esperado == TurnResult.TIMEOUT and item.time_spent_ms != item.time_limit * 1000:
        _invalido('turno.time_spent_ms', 'O tempo esgotado deve corresponder ao limite do turno')


def _tempo_esperado(settings: dict, sequencia: int) -> int | None:
    tempo = settings.get('tempo')
    if tempo is None or not settings.get('reduzirTempo'):
        return tempo
    return max((tempo + 1) // 2, tempo - sequencia * max(1, tempo // 10))


def registrar_turno(partida_id: str, dados: dict) -> dict:
    item = _validar(TurnoIncremental, dados, 'turno')
    digest = sha256(dumps(item.model_dump(mode='json'), sort_keys=True).encode()).hexdigest()
    confirmacao = {'turn_number': item.turn_number}
    with _escrita() as s:
        partida = _obter_ou_erro(s, partida_id)
        ultimo = _ultimo_turno(s, partida.id)
        numero_atual = ultimo.turn_number if ultimo else 0
        if item.turn_number <= numero_atual:
            digest_anterior = s.scalar(select(MatchTurn.request_digest).where(
                MatchTurn.match_id == partida.id, MatchTurn.turn_number == item.turn_number,
            ))
            if digest_anterior == digest:
                return confirmacao
            _invalido('turno.turn_number', 'Já existe um turno diferente com esse número')

        _exigir_em_andamento(partida)
        if item.turn_number != numero_atual + 1 or (ultimo and not ultimo.request_digest):
            _invalido('turno.turn_number', 'O turno incremental deve suceder o último turno confirmado')
        equipe = next((e for e in partida.teams if normalizar(e.name) == normalizar(item.team)), None)
        if equipe is None:
            _invalido('turno.team', 'A equipe não participa desta partida')
        _validar_ordem(s, partida, equipe, item, ultimo)

        sequencia_atual = equipe.current_streak or 0
        tempo = _tempo_esperado(partida.settings, sequencia_atual)
        if tempo is not None and item.time_limit != tempo:
            _invalido('turno.time_limit', 'O tempo não corresponde às configurações da partida')
        acertou = item.result == TurnResult.CORRECT
        sequencia = sequencia_atual + 1 if acertou else 0
        pontos = (100 if sequencia == 1 else 100 + 10 * sequencia) if acertou else 0
        if item.points != pontos:
            _invalido('turno.points', 'A pontuação não corresponde ao resultado e à sequência da equipe')

        foto, payload = foto_enviada(s, partida.id, item)
        _validar_resposta(item, payload)
        questao = s.get(Question, item.question_id) if item.question_id else None
        if equipe.points + pontos > 2**63 - 1:
            _invalido('turno.points', 'O placar excede o limite do banco')
        equipe.points += pontos
        equipe.current_streak = sequencia
        equipe.best_streak = max(equipe.best_streak, sequencia)
        if not acertou and equipe.lives is not None:
            equipe.lives -= 1
        partida.rounds_played = item.round
        s.add(MatchTurn(
            match=partida, team=equipe, turn_number=item.turn_number, round_number=item.round,
            minigame_type=item.minigame_type.value, question_id=questao.id if questao else None,
            question_snapshot=foto, result=item.result.value, points=pontos, time_limit=item.time_limit,
            time_spent_ms=item.time_spent_ms, answer=item.answer, request_digest=digest, is_supreme=item.is_supreme,
        ))
        return confirmacao


def _validar_encerramento_incremental(partida: Match, entrada: ResumoPartida, ultimo: MatchTurn | None,
                                       status: MatchStatus) -> str | None:
    numero = ultimo.turn_number if ultimo else 0
    if entrada.turn_count != numero or (ultimo and not ultimo.request_digest):
        _invalido('resumo.turn_count', 'O total precisa corresponder aos turnos incrementais confirmados')
    if entrada.rounds_played is not None and entrada.rounds_played != (partida.rounds_played or 0):
        _invalido('resumo.rounds_played', 'O total precisa corresponder às rodadas confirmadas')
    equipes = {normalizar(e.name): e for e in partida.teams}
    for item in entrada.teams:
        equipe = equipes.get(normalizar(item.name))
        if equipe is None or (equipe.points, equipe.lives, equipe.best_streak) != (
                item.points, item.lives, item.best_streak):
            _invalido('resumo.teams', 'O resumo das equipes precisa corresponder aos turnos confirmados')

    vencedora = _vencedora_direta(ultimo) if status == MatchStatus.FINISHED else None
    if normalizar(entrada.winner or '') != normalizar(vencedora or ''):
        _invalido('resumo.winner', 'A vitória direta precisa corresponder ao último turno confirmado')
    if (status == MatchStatus.FINISHED and vencedora is None and _vidas_iniciais(partida.settings)
            and sum(e.lives != 0 for e in partida.teams) > 1):
        _invalido('resumo.turn_count', 'A partida ainda tem mais de uma equipe ativa')
    return vencedora


def _encerrar_partida(partida_id: str, resumo: dict | None, status: MatchStatus, motivo: EndReason) -> dict:
    entrada = _validar(ResumoPartida, resumo, 'resumo')
    if status == MatchStatus.ABANDONED and entrada.winner is not None:
        _invalido('resumo.winner', 'Uma partida abandonada não tem vencedora')
    incremental = entrada.turn_count is not None
    with _escrita() as s:
        partida = _obter_ou_erro(s, partida_id)
        ultimo = _ultimo_turno(s, partida.id)
        repetido = incremental and partida.status == status and partida.end_reason == motivo
        if not repetido:
            _exigir_em_andamento(partida)
        if incremental:
            vencedora = _validar_encerramento_incremental(partida, entrada, ultimo, status)
        else:
            if ultimo and ultimo.request_digest:
                _invalido('resumo.turn_count', 'Use o total de turnos confirmados para encerrar esta partida')
            with s.no_autoflush:
                _aplicar_resumo(s, partida, entrada, exigir_todas=status == MatchStatus.FINISHED)
            vencedora = entrada.winner

        if not repetido:
            if status == MatchStatus.FINISHED:
                eliminadas = [e.id for e in partida.teams if e.lives == 0] if incremental else []
                eliminacoes = {}
                if eliminadas:
                    # Uma equipe eliminada não joga novamente. Seu último turno é o da eliminação.
                    turnos_finais = s.execute(
                        select(MatchTurn.team_id, func.max(MatchTurn.turn_number))
                        .where(MatchTurn.match_id == partida.id, MatchTurn.team_id.in_(eliminadas))
                        .group_by(MatchTurn.team_id)
                    )
                    eliminacoes = {equipe_id: turno for equipe_id, turno in turnos_finais}
                _calcular_colocacao(partida.teams, vencedora, eliminacoes)
            partida.status = status
            partida.end_reason = motivo
            partida.finished_at = agora_utc()
        s.flush()
        return serializar_partida(partida, total_turnos=entrada.turn_count, com_turnos=not incremental)


def finalizar_partida(partida_id: str, resumo: dict) -> dict:
    return _encerrar_partida(partida_id, resumo, MatchStatus.FINISHED, EndReason.COMPLETED)


def abandonar_partida(partida_id: str, resumo: dict | None = None) -> dict:
    return _encerrar_partida(partida_id, resumo, MatchStatus.ABANDONED, EndReason.VOLUNTARY)


def marcar_partidas_interrompidas() -> int:
    """Ao abrir o app: partidas que ficaram "em andamento" viram "abandonadas"."""
    with _escrita() as s:
        resultado = s.execute(
            update(Match).where(Match.status == MatchStatus.IN_PROGRESS).values(
                status=MatchStatus.ABANDONED, end_reason=EndReason.INTERRUPTED,
                finished_at=func.coalesce(Match.finished_at, agora_utc()),
            )
        )
        total = resultado.rowcount or 0
    if total:
        log.info('%s partida(s) interrompida(s) marcada(s) como abandonada(s)', total)
    return total


def listar_partidas(filtros: dict | None = None) -> dict:
    f = _validar(FiltrosPartidas, filtros, 'filtros')
    with sessao() as s:
        consulta = select(Match)
        if f.status is not None:
            consulta = consulta.where(Match.status == f.status.value)
        if f.mode is not None:
            consulta = consulta.where(Match.mode == f.mode.value)
        total = s.scalar(select(func.count()).select_from(consulta.subquery()))
        partidas = s.scalars(
            consulta.options(selectinload(Match.teams))
            .order_by(Match.started_at.desc(), Match.id)
            .limit(f.limite)
            .offset(f.deslocamento)
        ).all()
        contagem = dict(s.execute(
            select(MatchTurn.match_id, func.count())
            .where(MatchTurn.match_id.in_([p.id for p in partidas]))
            .group_by(MatchTurn.match_id)
        ).all()) if partidas else {}
        return {
            'items': [serializar_partida(p, total_turnos=contagem.get(p.id, 0)) for p in partidas],
            'total': total,
            'limite': f.limite,
            'deslocamento': f.deslocamento,
        }


def obter_partida(partida_id: str) -> dict:
    with sessao() as s:
        return serializar_partida(_obter_ou_erro(s, partida_id), com_turnos=True)


def obter_questao_do_turno(partida_id: str, numero: int) -> dict:
    if not isinstance(numero, int) or isinstance(numero, bool) or not 1 <= numero < 2**31:
        _invalido('turn_number', 'Número de turno inválido')
    with sessao() as s:
        turno = s.scalar(select(MatchTurn).where(MatchTurn.match_id == partida_id, MatchTurn.turn_number == numero))
        if turno is None or turno.question_snapshot is None:
            raise NaoEncontrado('Questão do turno não encontrada')
        return completar_foto(s, partida_id, turno.question_snapshot)


def remover_partida(partida_id: str) -> dict:
    with _escrita() as s:
        partida = _obter_ou_erro(s, partida_id)
        if partida.status == MatchStatus.IN_PROGRESS:
            raise OperacaoNaoPermitida('Uma partida em andamento não pode ser removida')
        s.delete(partida)
    return {'id': partida_id}
