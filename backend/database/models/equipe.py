"""Equipes de uma partida do histórico (sem nomes de alunos)."""
from __future__ import annotations

from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.database.base import Base, novo_id

if TYPE_CHECKING:
    from backend.database.models.partida import Match, MatchTurn


class MatchTeam(Base):
    __tablename__ = 'match_teams'
    __table_args__ = (UniqueConstraint('match_id', 'name'),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=novo_id)
    match_id: Mapped[str] = mapped_column(String(36), ForeignKey('matches.id', ondelete='CASCADE'), index=True)
    name: Mapped[str] = mapped_column(String(50))  # ex.: "A"
    turn_order: Mapped[int]                         # ordem de jogada (1, 2, 3...)
    members_count: Mapped[int | None]               # só a quantidade de alunos
    points: Mapped[int] = mapped_column(default=0)
    lives: Mapped[int | None]
    best_streak: Mapped[int] = mapped_column(default=0)
    current_streak: Mapped[int | None]
    placement: Mapped[int | None]                   # colocação final (só partidas finalizadas)

    match: Mapped[Match] = relationship(back_populates='teams')
    turns: Mapped[list[MatchTurn]] = relationship(back_populates='team', passive_deletes=True)
