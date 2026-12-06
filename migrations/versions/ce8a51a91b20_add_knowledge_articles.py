"""Add shared knowledge articles."""

import sqlalchemy as sa
from alembic import op


revision = "ce8a51a91b20"
down_revision = "6b71ee45d6aa"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "knowledge_articles",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(120), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("knowledge_articles")
