"""Add roles for regular users and administrators."""

from alembic import op
import sqlalchemy as sa


revision = "6b71ee45d6aa"
down_revision = "4ad0b2c3e61f"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "role",
            sa.String(length=10),
            sa.CheckConstraint("role IN ('user', 'admin')", name="ck_users_role"),
            nullable=False,
            server_default="user",
        ),
    )


def downgrade() -> None:
    op.drop_column("users", "role")
