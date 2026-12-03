"""Tipos fixos do histórico de partidas (valores gravados no banco)."""
from enum import StrEnum


class MatchMode(StrEnum):
    QUICK = 'quick'            # Partida rápida
    CONFIGURED = 'configured'  # Partida configurada


class MatchStatus(StrEnum):
    IN_PROGRESS = 'in_progress'
    FINISHED = 'finished'
    ABANDONED = 'abandoned'


class EndReason(StrEnum):
    COMPLETED = 'completed'
    VOLUNTARY = 'voluntary'
    INTERRUPTED = 'interrupted'


class TurnResult(StrEnum):
    CORRECT = 'correct'
    WRONG = 'wrong'
    TIMEOUT = 'timeout'


NOMES_MODOS = {
    MatchMode.QUICK: 'Partida rápida',
    MatchMode.CONFIGURED: 'Partida configurada',
}

NOMES_SITUACOES = {
    MatchStatus.IN_PROGRESS: 'Em andamento',
    MatchStatus.FINISHED: 'Finalizada',
    MatchStatus.ABANDONED: 'Abandonada',
}

NOMES_RESULTADOS = {
    TurnResult.CORRECT: 'Acerto',
    TurnResult.WRONG: 'Erro',
    TurnResult.TIMEOUT: 'Tempo esgotado',
}
