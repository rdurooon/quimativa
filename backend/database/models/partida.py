"""Histórico de partidas: a partida e os turnos jogados.

Guarda só as equipes (sem nomes de alunos). Cada turno leva uma cópia da
questão como foi apresentada, porque questões locais podem ser editadas ou
apagadas depois.
"""
from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from sqlalchemy import JSON, CheckConstraint, DateTime, ForeignKey, Index, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, agora_utc, novo_id
from backend.partidas.tipos import MatchMode, MatchStatus, TurnResult
from backend.questoes.tipos import MinigameType

if TYPE_CHECKING:
    from backend.database.models.equipe import MatchTeam


def _valores_sql(enum) -> str:
    return ', '.join(f"'{item.value}'" for item in enum)


class Match(Base):
    __tablename__ = 'matches'
    __table_args__ = (
        CheckConstraint(f'mode IN ({_valores_sql(MatchMode)})', name='mode_valido'),
        CheckConstraint(f'status IN ({_valores_sql(MatchStatus)})', name='status_valido'),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=novo_id)
    mode: Mapped[str] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20), index=True, default=MatchStatus.IN_PROGRESS)
    settings: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)  # tempos, dificuldade...
    rounds_played: Mapped[int | None]
    started_at: Mapped[datetime] = mapped_column(DateTime, index=True, default=agora_utc)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    end_reason: Mapped[str | None] = mapped_column(String(20))

    teams: Mapped[list[MatchTeam]] = relationship(
        back_populates='match', cascade='all, delete-orphan', passive_deletes=True,
        order_by='MatchTeam.turn_order',
    )
    turns: Mapped[list[MatchTurn]] = relationship(
        back_populates='match', cascade='all, delete-orphan', passive_deletes=True,
        order_by='MatchTurn.turn_number',
    )

    def __repr__(self) -> str:
        return f'<Match {self.id} {self.mode} {self.status}>'


class MatchTurn(Base):
    __tablename__ = 'match_turns'
    __table_args__ = (
        CheckConstraint(f'minigame_type IN ({_valores_sql(MinigameType)})', name='minigame_type_valido'),
        CheckConstraint(f'result IN ({_valores_sql(TurnResult)})', name='result_valido'),
        UniqueConstraint('match_id', 'turn_number'),
        Index('ix_match_turns_match_round', 'match_id', 'round_number'),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    match_id: Mapped[str] = mapped_column(String(36), ForeignKey('matches.id', ondelete='CASCADE'), index=True)
    team_id: Mapped[str] = mapped_column(String(36), ForeignKey('match_teams.id', ondelete='CASCADE'), index=True)
    turn_number: Mapped[int]   # ordem do turno na partida (1, 2, 3...)
    round_number: Mapped[int]  # rodada (começa em 1)
    minigame_type: Mapped[str] = mapped_column(String(30))
    # SET NULL: se a questão for apagada, o turno continua (com a cópia em question_snapshot)
    question_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey('questions.id', ondelete='SET NULL'), index=True
    )
    question_snapshot: Mapped[dict[str, Any] | None] = mapped_column(JSON)
    result: Mapped[str] = mapped_column(String(10))
    points: Mapped[int] = mapped_column(default=0)
    time_limit: Mapped[int | None]      # segundos disponíveis
    time_spent_ms: Mapped[int | None]   # tempo usado
    answer: Mapped[Any | None] = mapped_column(JSON)  # opção(ões) escolhida(s)
    request_digest: Mapped[str | None] = mapped_column(String(64))
    is_supreme: Mapped[bool | None]

    match: Mapped[Match] = relationship(back_populates='turns')
    team: Mapped[MatchTeam] = relationship(back_populates='turns')


class MatchSnapshotAsset(Base):
    """Um SVG por checksum em cada partida, independente da biblioteca de questões."""

    __tablename__ = 'match_snapshot_assets'

    match_id: Mapped[str] = mapped_column(String(36), ForeignKey('matches.id', ondelete='CASCADE'), primary_key=True)
    checksum: Mapped[str] = mapped_column(String(64), primary_key=True)
    content: Mapped[bytes] = mapped_column(LargeBinary)
