"""Add a password hash column for user registration."""

from alembic import op
import sqlalchemy as sa


revision = "1e58b8e88d42"
down_revision = "e80d70b04c42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("password_hash", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "password_hash")
