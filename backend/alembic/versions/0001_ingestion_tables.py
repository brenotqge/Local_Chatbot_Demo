"""ingestion tables

Revision ID: 0001_initial
Revises:
Create Date: 2026-01-27
"""

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- files (FileRecord) ---
    op.create_table(
        "files",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("file_id", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("file_name", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("error", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("file_id", name="uq_files_file_id"),
    )
    op.create_index("ix_files_file_id", "files", ["file_id"])
    op.create_index("ix_files_user_id", "files", ["user_id"])
    op.create_index("ix_files_session_id", "files", ["session_id"])
    op.create_index("ix_files_status", "files", ["status"])
    op.create_index("ix_files_user_session", "files", ["user_id", "session_id"])

    # --- ingestion_events ---
    op.create_table(
        "ingestion_events",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("file_id", sa.String(), nullable=False),
        sa.Column("user_id", sa.String(), nullable=False),
        sa.Column("session_id", sa.String(), nullable=False),
        sa.Column("event_type", sa.String(), nullable=False),
        sa.Column("message", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["file_id"], ["files.file_id"], ondelete="CASCADE"),
    )
    op.create_index("ix_ingestion_events_file_id", "ingestion_events", ["file_id"])
    op.create_index("ix_ingestion_events_user_id", "ingestion_events", ["user_id"])
    op.create_index("ix_ingestion_events_session_id", "ingestion_events", ["session_id"])
    op.create_index("ix_ingestion_events_event_type", "ingestion_events", ["event_type"])
    op.create_index("ix_ingestion_events_user_session", "ingestion_events", ["user_id", "session_id"])


def downgrade() -> None:
    op.drop_index("ix_ingestion_events_user_session", table_name="ingestion_events")
    op.drop_index("ix_ingestion_events_event_type", table_name="ingestion_events")
    op.drop_index("ix_ingestion_events_session_id", table_name="ingestion_events")
    op.drop_index("ix_ingestion_events_user_id", table_name="ingestion_events")
    op.drop_index("ix_ingestion_events_file_id", table_name="ingestion_events")
    op.drop_table("ingestion_events")

    op.drop_index("ix_files_user_session", table_name="files")
    op.drop_index("ix_files_status", table_name="files")
    op.drop_index("ix_files_session_id", table_name="files")
    op.drop_index("ix_files_user_id", table_name="files")
    op.drop_index("ix_files_file_id", table_name="files")
    op.drop_table("files")
