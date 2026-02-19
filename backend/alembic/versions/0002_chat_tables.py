"""chat tables

Revision ID: 0002_chat_tables
Revises: 0001_initial
Create Date: 2026-01-27
"""

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "0002_chat_tables"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- chat_sessions ---
    op.create_table(
        "chat_sessions",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_chat_sessions_user_id", "chat_sessions", ["user_id"])
    op.create_index("ix_chat_sessions_session_id", "chat_sessions", ["session_id"])
    op.create_index(
        "ix_chat_sessions_user_session",
        "chat_sessions",
        ["user_id", "session_id"],
        unique=True,
    )

    # --- chat_message_records ---
    op.create_table(
        "chat_message_records",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("role", sa.String(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_chat_message_records_user_id", "chat_message_records", ["user_id"])
    op.create_index("ix_chat_message_records_session_id", "chat_message_records", ["session_id"])
    op.create_index(
        "ix_chat_message_records_user_session",
        "chat_message_records",
        ["user_id", "session_id"],
    )

    # --- chat_runs ---
    op.create_table(
        "chat_runs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("prompt", sa.Text(), nullable=False),
        sa.Column("answer", sa.Text(), nullable=False),
        sa.Column("use_rag", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("model", sa.String(), nullable=True),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_chat_runs_user_id", "chat_runs", ["user_id"])
    op.create_index("ix_chat_runs_session_id", "chat_runs", ["session_id"])
    op.create_index("ix_chat_runs_user_session", "chat_runs", ["user_id", "session_id"])

    # --- retrieved_sources ---
    op.create_table(
        "retrieved_sources",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("run_id", sa.Integer(), nullable=False),
        sa.Column("doc_id", sa.String(), nullable=False),
        sa.Column("doc_name", sa.String(), nullable=True),
        sa.Column("snippet", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["run_id"], ["chat_runs.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_retrieved_sources_run_id", "retrieved_sources", ["run_id"])


def downgrade() -> None:
    op.drop_index("ix_retrieved_sources_run_id", table_name="retrieved_sources")
    op.drop_table("retrieved_sources")

    op.drop_index("ix_chat_runs_user_session", table_name="chat_runs")
    op.drop_index("ix_chat_runs_session_id", table_name="chat_runs")
    op.drop_index("ix_chat_runs_user_id", table_name="chat_runs")
    op.drop_table("chat_runs")

    op.drop_index("ix_chat_message_records_user_session", table_name="chat_message_records")
    op.drop_index("ix_chat_message_records_session_id", table_name="chat_message_records")
    op.drop_index("ix_chat_message_records_user_id", table_name="chat_message_records")
    op.drop_table("chat_message_records")

    op.drop_index("ix_chat_sessions_user_session", table_name="chat_sessions")
    op.drop_index("ix_chat_sessions_session_id", table_name="chat_sessions")
    op.drop_index("ix_chat_sessions_user_id", table_name="chat_sessions")
    op.drop_table("chat_sessions")
