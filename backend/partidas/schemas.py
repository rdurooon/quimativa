"""Formato dos dados que a tela envia ao iniciar e ao encerrar uma partida."""
from typing import Annotated, Any

from pydantic import Field, StringConstraints, model_validator

from backend.partidas.tipos import MatchMode, MatchStatus, TurnResult
from backend.questoes.schemas.base import Esquema, normalizar, repetidos
from backend.questoes.tipos import MinigameType

NomeEquipe = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]
MAX_TURNOS = 1000


class EquipeInicio(Esquema):
    name: NomeEquipe                                       # ex.: "A"
    members_count: Annotated[int, Field(ge=0, le=100)] | None = None  # só a quantidade de alunos


class InicioPartida(Esquema):
    mode: MatchMode = MatchMode.QUICK
    settings: dict[str, Any] = {}  # livre: tempos, vidas, dificuldade... (fica registrado)
    teams: Annotated[list[EquipeInicio], Field(min_length=2, max_length=4)]  # na ordem de jogada

    @model_validator(mode='after')
    def _nomes_unicos(self):
        if duplicados := repetidos(normalizar(e.name) for e in self.teams):
            raise ValueError(f'Equipes com o mesmo nome: {", ".join(duplicados)}')
        return self


class EquipeResumo(Esquema):
    name: NomeEquipe
    points: Annotated[int, Field(ge=0)]
    lives: Annotated[int, Field(ge=0)] | None = None
    best_streak: Annotated[int, Field(ge=0)] = 0


class TurnoResumo(Esquema):
    round: Annotated[int, Field(ge=1)]   # rodada, começando em 1
    team: NomeEquipe
    minigame_type: MinigameType
    question_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=36)] | None = None
    result: TurnResult
    points: Annotated[int, Field(ge=0)] = 0
    time_limit: Annotated[int, Field(ge=1)] | None = None       # segundos
    time_spent_ms: Annotated[int, Field(ge=0)] | None = None
    answer: list[str] | str | None = None                       # opção(ões) escolhida(s)


class ResumoPartida(Esquema):
    teams: list[EquipeResumo] = []
    turns: Annotated[list[TurnoResumo], Field(max_length=MAX_TURNOS)] = []
    rounds_played: Annotated[int, Field(ge=0)] | None = None
    winner: NomeEquipe | None = None  # vitória direta (Desafio supremo), independente dos pontos

    @model_validator(mode='after')
    def _equipes_unicas(self):
        if duplicados := repetidos(normalizar(e.name) for e in self.teams):
            raise ValueError(f'Equipe repetida no resumo: {", ".join(duplicados)}')
        return self


class FiltrosPartidas(Esquema):
    status: MatchStatus | None = None
    mode: MatchMode | None = None
    limite: int = Field(default=50, ge=1, le=200)
    deslocamento: int = Field(default=0, ge=0)
