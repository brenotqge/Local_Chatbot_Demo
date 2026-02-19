from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select

from app.db.session import get_db_session
from app.models.db_models import User, utcnow
from app.models.schemas import LoginRequest, TokenResponse, UserMe
from app.auth.security import verify_password, create_access_token, hash_password
from app.auth.deps import get_current_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=UserMe)
def register(payload: LoginRequest, db: Session = Depends(get_db_session)):
    # Minimal dev register; you can remove later.
    email = payload.email.strip().lower()
    existing = db.exec(select(User).where(User.email == email)).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        created_at=utcnow(),
        updated_at=utcnow(),
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return UserMe(id=user.id, email=user.email, display_name=user.display_name)


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db_session)):
    email = payload.email.strip().lower()
    user = db.exec(select(User).where(User.email == email)).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    user.last_login_at = utcnow()
    user.updated_at = utcnow()
    db.add(user)
    db.commit()

    token = create_access_token(subject=user.id)
    return TokenResponse(access_token=token)


@router.get("/me", response_model=UserMe)
def me(current_user: User = Depends(get_current_user)):
    return UserMe(id=current_user.id, email=current_user.email, display_name=current_user.display_name)
