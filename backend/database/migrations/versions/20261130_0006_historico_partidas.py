"""Histórico de partidas: matches, match_teams e match_turns.

Guarda só as equipes (sem nomes de alunos).

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-30

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Valores congelados nesta migração (não importar enums do código aqui).
MODOS = "'quick', 'configured'"
SITUACOES = "'in_progress', 'finished', 'abandoned'"
RESULTADOS = "'correct', 'wrong', 'timeout'"
MINIJOGOS = ("'identification', 'find_difference', 'card_association', "
             "'molecular_analysis', 'function_molecule', 'function_order'")


def upgrade() -> None:
    op.create_table(
        'matches',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('mode', sa.String(length=20), nullable=False),
        sa.Column('status', sa.String(length=20), nullable=False),
        sa.Column('settings', sa.JSON(), nullable=False),
        sa.Column('rounds_played', sa.Integer(), nullable=True),
        sa.Column('started_at', sa.DateTime(), nullable=False),
        sa.Column('finished_at', sa.DateTime(), nullable=True),
        sa.CheckConstraint(f'mode IN ({MODOS})', name=op.f('ck_matches_mode_valido')),
        sa.CheckConstraint(f'status IN ({SITUACOES})', name=op.f('ck_matches_status_valido')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_matches')),
    )
    op.create_index(op.f('ix_matches_started_at'), 'matches', ['started_at'], unique=False)
    op.create_index(op.f('ix_matches_status'), 'matches', ['status'], unique=False)

    op.create_table(
        'match_teams',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('match_id', sa.String(length=36), nullable=False),
        sa.Column('name', sa.String(length=50), nullable=False),
        sa.Column('turn_order', sa.Integer(), nullable=False),
        sa.Column('members_count', sa.Integer(), nullable=True),
        sa.Column('points', sa.Integer(), nullable=False),
        sa.Column('lives', sa.Integer(), nullable=True),
        sa.Column('best_streak', sa.Integer(), nullable=False),
        sa.Column('placement', sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(['match_id'], ['matches.id'],
                                name=op.f('fk_match_teams_match_id_matches'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_match_teams')),
        sa.UniqueConstraint('match_id', 'name', name=op.f('uq_match_teams_match_id')),
    )
    op.create_index(op.f('ix_match_teams_match_id'), 'match_teams', ['match_id'], unique=False)

    op.create_table(
        'match_turns',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('match_id', sa.String(length=36), nullable=False),
        sa.Column('team_id', sa.String(length=36), nullable=False),
        sa.Column('turn_number', sa.Integer(), nullable=False),
        sa.Column('round_number', sa.Integer(), nullable=False),
        sa.Column('minigame_type', sa.String(length=30), nullable=False),
        sa.Column('question_id', sa.String(length=36), nullable=True),
        sa.Column('question_snapshot', sa.JSON(), nullable=True),
        sa.Column('result', sa.String(length=10), nullable=False),
        sa.Column('points', sa.Integer(), nullable=False),
        sa.Column('time_limit', sa.Integer(), nullable=True),
        sa.Column('time_spent_ms', sa.Integer(), nullable=True),
        sa.Column('answer', sa.JSON(), nullable=True),
        sa.CheckConstraint(f'minigame_type IN ({MINIJOGOS})', name=op.f('ck_match_turns_minigame_type_valido')),
        sa.CheckConstraint(f'result IN ({RESULTADOS})', name=op.f('ck_match_turns_result_valido')),
        sa.ForeignKeyConstraint(['match_id'], ['matches.id'],
                                name=op.f('fk_match_turns_match_id_matches'), ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['question_id'], ['questions.id'],
                                name=op.f('fk_match_turns_question_id_questions'), ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['team_id'], ['match_teams.id'],
                                name=op.f('fk_match_turns_team_id_match_teams'), ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_match_turns')),
        sa.UniqueConstraint('match_id', 'turn_number', name=op.f('uq_match_turns_match_id')),
    )
    op.create_index(op.f('ix_match_turns_match_id'), 'match_turns', ['match_id'], unique=False)
    op.create_index(op.f('ix_match_turns_question_id'), 'match_turns', ['question_id'], unique=False)
    op.create_index(op.f('ix_match_turns_team_id'), 'match_turns', ['team_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_match_turns_team_id'), table_name='match_turns')
    op.drop_index(op.f('ix_match_turns_question_id'), table_name='match_turns')
    op.drop_index(op.f('ix_match_turns_match_id'), table_name='match_turns')
    op.drop_table('match_turns')
    op.drop_index(op.f('ix_match_teams_match_id'), table_name='match_teams')
    op.drop_table('match_teams')
    op.drop_index(op.f('ix_matches_status'), table_name='matches')
    op.drop_index(op.f('ix_matches_started_at'), table_name='matches')
    op.drop_table('matches')
