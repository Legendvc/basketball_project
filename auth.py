from hashlib import sha256
from secrets import token_urlsafe
from time import time

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import delete, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from database import get_db
from models import LoginSession, User
from schemas import CurrentUser, LoginResponse, UserLogin, UserRegistration, UserResponse


class AuthRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle_auth_request(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as error:
                # Authentication errors must not echo request inputs or validation context.
                details = [
                    {key: item[key] for key in ("type", "loc", "msg")}
                    for item in error.errors()
                ]
                raise HTTPException(status_code=422, detail=details) from None

        return handle_auth_request


router = APIRouter(prefix="/auth", tags=["auth"], route_class=AuthRoute)
admin_router = APIRouter(prefix="/admin", tags=["admin"])
password_hasher = PasswordHasher()
dummy_password_hash = password_hasher.hash(token_urlsafe(32))
bearer_scheme = HTTPBearer(auto_error=False)
SESSION_TTL_SECONDS = 60 * 60
SESSION_COOKIE = "basketball_session"
SESSION_COOKIE_PATH = "/v2"


def unauthorized(detail: str = "登录会话无效或已过期") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def hash_token(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def require_web_request(request: Request) -> None:
    # A cross-origin page cannot send this custom header without CORS approval.
    if request.headers.get("X-Training-Web") != "1":
        raise HTTPException(status_code=403, detail="浏览器请求未通过验证")


def session_token_hash(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> str:
    if credentials is not None:
        return hash_token(credentials.credentials)
    if "authorization" in request.headers:
        raise unauthorized()

    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise unauthorized()
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        require_web_request(request)
    return hash_token(token)


def active_session(token_hash: str):
    return (LoginSession.token_hash == token_hash) & (LoginSession.expires_at > int(time()))


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses={409: {"description": "用户名已存在"}},
)
def register_user(registration: UserRegistration, session: Session = Depends(get_db)):
    password_hash = password_hasher.hash(registration.password.get_secret_value())
    statement = (
        insert(User)
        .values(username=registration.username, password_hash=password_hash)
        .on_conflict_do_nothing(index_elements=[User.username])
        .returning(User.id)
    )

    with session.begin():
        user_id = session.scalar(statement)
        if user_id is None:
            raise HTTPException(status_code=409, detail="用户名已存在")

    return UserResponse(id=user_id, username=registration.username)


def create_login_session(login: UserLogin, session: Session) -> str:
    with session.begin():
        user = session.scalar(select(User).where(User.username == login.username))
        # Use the same password verification path if the account has no usable credential.
        saved_hash = user.password_hash if user else None
        try:
            password_hasher.verify(saved_hash or dummy_password_hash, login.password.get_secret_value())
        except (VerificationError, InvalidHashError):
            raise unauthorized("用户名或密码错误") from None
        if not saved_hash:
            raise unauthorized("用户名或密码错误")

        token = token_urlsafe(32)
        session.add(LoginSession(
            token_hash=hash_token(token),
            user_id=user.id,
            expires_at=int(time()) + SESSION_TTL_SECONDS,
        ))

    return token


@router.post("/login", response_model=LoginResponse, responses={401: {"description": "用户名或密码错误"}})
def login_user(login: UserLogin, response: Response, session: Session = Depends(get_db)):
    token = create_login_session(login, session)
    response.headers["Cache-Control"] = "no-store"
    return LoginResponse(access_token=token, expires_in=SESSION_TTL_SECONDS)


@router.post(
    "/browser-login",
    status_code=204,
    dependencies=[Depends(require_web_request)],
    responses={401: {"description": "用户名或密码错误"}, 403: {"description": "浏览器请求未通过验证"}},
)
def browser_login(login: UserLogin, request: Request, session: Session = Depends(get_db)):
    token = create_login_session(login, session)
    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    local_http = request.url.scheme == "http" and request.url.hostname in ("127.0.0.1", "localhost", "::1")
    response.set_cookie(
        SESSION_COOKIE,
        token,
        max_age=SESSION_TTL_SECONDS,
        path=SESSION_COOKIE_PATH,
        secure=not local_http,
        httponly=True,
        samesite="strict",
    )
    return response


def get_current_user(
    response: Response,
    token_hash: str = Depends(session_token_hash),
    session: Session = Depends(get_db),
) -> CurrentUser:
    user = session.execute(
        select(User.id, User.username, User.role)
        .join(LoginSession, LoginSession.user_id == User.id)
        .where(active_session(token_hash))
    ).one_or_none()
    if user is None:
        raise unauthorized()
    response.headers["Cache-Control"] = "no-store"
    return CurrentUser(id=user.id, username=user.username, role=user.role)


@router.get("/me", response_model=CurrentUser, responses={401: {"description": "登录会话无效或已过期"}})
def read_current_user(user: CurrentUser = Depends(get_current_user)):
    return user


def require_admin(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="需要管理员权限")
    return user


@admin_router.get(
    "/access",
    status_code=204,
    dependencies=[Depends(require_admin)],
    responses={
        401: {"description": "登录会话无效或已过期"},
        403: {"description": "需要管理员权限"},
    },
)
def check_admin_access():
    return Response(status_code=204, headers={"Cache-Control": "no-store"})


@router.post("/logout", status_code=204, responses={401: {"description": "登录会话无效或已过期"}})
def logout_user(
    request: Request,
    token_hash: str = Depends(session_token_hash),
    session: Session = Depends(get_db),
):
    with session.begin():
        deleted_token = session.scalar(
            delete(LoginSession).where(active_session(token_hash)).returning(LoginSession.token_hash)
        )
        if deleted_token is None:
            raise unauthorized()

    response = Response(status_code=204, headers={"Cache-Control": "no-store"})
    if "authorization" not in request.headers:
        response.delete_cookie(SESSION_COOKIE, path=SESSION_COOKIE_PATH, httponly=True, samesite="strict")
    return response
