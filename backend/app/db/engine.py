from sqlmodel import create_engine
from app.core import config

engine = create_engine(
    config.DATABASE_URL,
    echo=config.DB_ECHO,
    connect_args={"check_same_thread": False} if config.DATABASE_URL.startswith("sqlite") else {},
)
