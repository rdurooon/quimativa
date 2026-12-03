"""Persistência incremental e imagens históricas.

Revision ID: 0007
Revises: 0006
"""
import sqlalchemy as sa
from alembic import op

revision = '0007'
down_revision = '0006'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('matches', sa.Column('end_reason', sa.String(20)))
    op.add_column('match_teams', sa.Column('current_streak', sa.Integer()))
    op.add_column('match_turns', sa.Column('request_digest', sa.String(64)))
    op.add_column('match_turns', sa.Column('is_supreme', sa.Boolean()))
    op.create_index('ix_match_turns_match_round', 'match_turns', ['match_id', 'round_number'])
    op.create_table(
        'match_snapshot_assets',
        sa.Column('match_id', sa.String(36), nullable=False),
        sa.Column('checksum', sa.String(64), nullable=False),
        sa.Column('content', sa.LargeBinary(), nullable=False),
        sa.ForeignKeyConstraint(['match_id'], ['matches.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('match_id', 'checksum'),
    )


def downgrade() -> None:
    op.drop_table('match_snapshot_assets')
    op.drop_index('ix_match_turns_match_round', table_name='match_turns')
    op.drop_column('match_turns', 'is_supreme')
    op.drop_column('match_turns', 'request_digest')
    op.drop_column('match_teams', 'current_streak')
    op.drop_column('matches', 'end_reason')
