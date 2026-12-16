"""iconos propios en vez de emojis

Revision ID: c4e8a2d17f31
Revises: b7e3a1c95d20
Create Date: 2026-12-16 12:30:00
"""
from alembic import op
import sqlalchemy as sa


revision = 'c4e8a2d17f31'
down_revision = 'b7e3a1c95d20'
branch_labels = None
depends_on = None

# Emoji de antes → clave del icono propio (frontend/src/lib/icons.js, LEGACY)
LEGACY = {
    '📁': 'folder', '🚀': 'rocket', '💡': 'lightbulb', '🏠': 'house', '💼': 'briefcase', '📚': 'library', '🎯': 'target',
    '🧪': 'flask', '🎨': 'palette', '💰': 'piggy', '🏋️': 'dumbbell', '🏋': 'dumbbell', '✈️': 'plane', '✈': 'plane',
    '🌱': 'sprout', '🎮': 'gamepad', '📷': 'camera', '🛠️': 'wrench', '🛠': 'wrench', '❤️': 'heart', '❤': 'heart',
    '🍳': 'chef', '🎵': 'music', '🧠': 'brain', '📝': 'file', '📌': 'pin', '🔑': 'key', '📋': 'clipboard', '🐞': 'bug',
    '🗂️': 'folders', '🗂': 'folders', '⚙️': 'settings', '⚙': 'settings', '🧾': 'receipt', '🔗': 'link', '🗓️': 'calendar',
    '🗓': 'calendar', '📦': 'package', '🌐': 'globe',
}


def _convert(table, fallback):
    conn = op.get_bind()
    for old, new in LEGACY.items():
        conn.execute(sa.text(f"UPDATE {table} SET icon = :new WHERE icon = :old"), {"new": new, "old": old})
    # Cualquier otro emoji que quedara: el icono por defecto
    conn.execute(sa.text(f"UPDATE {table} SET icon = :fb WHERE icon !~ '^[a-z]+$'"), {"fb": fallback})


def upgrade():
    _convert('projects', 'folder')
    _convert('notes', 'file')


def downgrade():
    conn = op.get_bind()
    back = {}
    for old, new in LEGACY.items():
        back.setdefault(new, old)
    for table in ('projects', 'notes'):
        for new, old in back.items():
            conn.execute(sa.text(f"UPDATE {table} SET icon = :old WHERE icon = :new"), {"new": new, "old": old})
