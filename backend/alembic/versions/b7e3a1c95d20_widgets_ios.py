"""widgets de iOS: configuración por usuario y claves de widget

Revision ID: b7e3a1c95d20
Revises: 9b2c4f1e6a70
Create Date: 2026-12-03 12:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = 'b7e3a1c95d20'
down_revision = '9b2c4f1e6a70'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('widget_prefs', sa.JSON(), nullable=True))
    op.create_table(
        'personal_tokens',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('name', sa.String(60), nullable=False),
        sa.Column('token_hash', sa.String(64), nullable=False, unique=True),
        sa.Column('prefix', sa.String(12), nullable=False),
        sa.Column('scopes', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True)),
        sa.Column('last_used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('revoked_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_personal_tokens_user_id', 'personal_tokens', ['user_id'])


def downgrade():
    op.drop_index('ix_personal_tokens_user_id', 'personal_tokens')
    op.drop_table('personal_tokens')
    op.drop_column('users', 'widget_prefs')
