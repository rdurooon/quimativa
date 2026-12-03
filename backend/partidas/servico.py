"""Serviço do histórico de partidas.

Fluxo (as regras do jogo continuam na tela; aqui só registramos):
1. iniciar_partida   -> grava a partida "em andamento" com as equipes;
2. finalizar_partida -> grava o resumo final, calcula a colocação e marca "finalizada";
3. abandonar_partida -> marca "abandonada" (o resumo parcial é opcional).

Se o app fechar no meio, marcar_partidas_interrompidas() (chamada ao abrir o
app) marca como "abandonada" toda partida que ficou "em andamento".
"""
from __future__ import annotations

import logging
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import func, select, update
from sqlalchemy.orm import selectinload

from backend.database.base import agora_utc
from backend.database.conexao import sessao
from backend.database.models import Match, MatchTeam, MatchTurn, Question
from backend.partidas.schemas import FiltrosPartidas, InicioPartida, ResumoPartida
from backend.partidas.tipos import (
    NOMES_MODOS,
    NOMES_RESULTADOS,
    NOMES_SITUACOES,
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


def _foto_da_questao(q: Question) -> dict:
    """Cópia da questão como foi apresentada (o histórico não depende de edições futuras)."""
    return {
        'statement': q.statement,
        'minigame_type': q.minigame_type,
        'difficulty': q.difficulty,
        'source_type': q.source_type,
        'package': q.package.name if q.package else None,
        'payload': q.payload,
    }


def _calcular_colocacao(equipes: list[MatchTeam], vencedora: str | None = None) -> None:
    """1º = vencedora direta ou mais pontos. Empate em pontos divide a colocação (1, 1, 3...)."""
    def chave(e: MatchTeam) -> tuple[bool, int]:
        return vencedora is not None and normalizar(e.name) == normalizar(vencedora), e.points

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
            question_snapshot=_foto_da_questao(questao) if questao else None,
            result=item.result.value,
            points=item.points,
            time_limit=item.time_limit,
            time_spent_ms=item.time_spent_ms,
            answer=item.answer,
        ))

    if problemas:
        raise DadosInvalidos(problemas)

    if turnos:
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
        'question': t.question_snapshot,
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
    with sessao() as s:
        partida = Match(
            mode=entrada.mode.value,
            status=MatchStatus.IN_PROGRESS,
            settings=entrada.settings,
            teams=[
                MatchTeam(name=e.name, turn_order=ordem, members_count=e.members_count)
                for ordem, e in enumerate(entrada.teams, start=1)
            ],
        )
        s.add(partida)
        s.flush()
        return serializar_partida(partida, total_turnos=0)


def finalizar_partida(partida_id: str, resumo: dict) -> dict:
    entrada = _validar(ResumoPartida, resumo, 'resumo')
    with sessao() as s:
        partida = _obter_ou_erro(s, partida_id)
        _exigir_em_andamento(partida)
        with s.no_autoflush:  # monta equipes e turnos antes de gravar
            _aplicar_resumo(s, partida, entrada, exigir_todas=True)
        _calcular_colocacao(partida.teams, entrada.winner)
        partida.status = MatchStatus.FINISHED
        partida.finished_at = agora_utc()
        s.flush()
        return serializar_partida(partida, com_turnos=True)


def abandonar_partida(partida_id: str, resumo: dict | None = None) -> dict:
    entrada = _validar(ResumoPartida, resumo, 'resumo') if resumo is not None else None
    with sessao() as s:
        partida = _obter_ou_erro(s, partida_id)
        _exigir_em_andamento(partida)
        if entrada is not None:
            with s.no_autoflush:
                _aplicar_resumo(s, partida, entrada, exigir_todas=False)
        partida.status = MatchStatus.ABANDONED
        partida.finished_at = agora_utc()
        s.flush()
        return serializar_partida(partida, com_turnos=True)


def marcar_partidas_interrompidas() -> int:
    """Ao abrir o app: partidas que ficaram "em andamento" viram "abandonadas"."""
    with sessao() as s:
        resultado = s.execute(
            update(Match).where(Match.status == MatchStatus.IN_PROGRESS).values(status=MatchStatus.ABANDONED)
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


def remover_partida(partida_id: str) -> dict:
    with sessao() as s:
        partida = _obter_ou_erro(s, partida_id)
        if partida.status == MatchStatus.IN_PROGRESS:
            raise OperacaoNaoPermitida('Uma partida em andamento não pode ser removida')
        s.delete(partida)
    return {'id': partida_id}
