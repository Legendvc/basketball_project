from hashlib import sha256

from argon2 import PasswordHasher
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select, update
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from api import app
from api_orm_demo import app as training_app
import auth
from database import get_db
from models import Base, LoginSession, Training, User


REGISTER = "/v2/auth/register"
LOGIN = "/v2/auth/login"
ME = "/v2/auth/me"
LOGOUT = "/v2/auth/logout"
PASSWORD = "bball-41"


@pytest.fixture
def registration_client(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)

    def override_get_db():
        with Session(engine) as session:
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_db, override_get_db)
    monkeypatch.setitem(training_app.dependency_overrides, get_db, override_get_db)
    try:
        with TestClient(app) as client:
            yield client, engine
    finally:
        engine.dispose()


def test_register_stores_argon2id_hash_and_returns_public_fields(registration_client):
    client, engine = registration_client
    response = client.post(REGISTER, json={"username": "  practice_user  ", "password": PASSWORD})

    assert response.status_code == 201
    assert response.json() == {"id": 1, "username": "practice_user"}

    with Session(engine) as session:
        user = session.get(User, response.json()["id"])
        assert user.password_hash.startswith("$argon2id$")
        assert PasswordHasher().verify(user.password_hash, PASSWORD)


def test_register_rejects_duplicate_without_claiming_existing_records(registration_client):
    client, engine = registration_client
    with Session(engine) as session, session.begin():
        existing = User(username="existing_user")
        session.add(Training(user=existing, date="2026-10-15", shots=10, made=8))

    response = client.post(REGISTER, json={"username": " existing_user ", "password": PASSWORD})

    assert response.status_code == 409
    assert response.json() == {"detail": "用户名已存在"}

    with Session(engine) as session:
        user = session.scalars(select(User)).one()
        assert user.password_hash is None
        assert user.trainings[0].user_id == user.id


@pytest.mark.parametrize(
    ("payload", "field", "sensitive_value"),
    [
        ({"username": "new_user", "password": "tiny-42"}, "password", "tiny-42"),
        ({"username": "   ", "password": PASSWORD}, "username", PASSWORD),
        ({"username": "new_user", "password": {"secret": PASSWORD}}, "password", PASSWORD),
    ],
)
def test_registration_validation_never_echoes_request_values(registration_client, payload, field, sensitive_value):
    client, engine = registration_client
    response = client.post(REGISTER, json=payload)

    assert response.status_code == 422
    assert sensitive_value not in response.text
    for error in response.json()["detail"]:
        assert set(error) == {"type", "loc", "msg"}
    assert ["body", field] in [error["loc"] for error in response.json()["detail"]]

    with Session(engine) as session:
        assert session.scalars(select(User)).first() is None


def test_login_returns_a_bearer_token_and_current_user(registration_client, monkeypatch):
    client, engine = registration_client
    monkeypatch.setattr(auth, "time", lambda: 1000)
    account = {"username": "practice_user", "password": PASSWORD}
    assert client.post(REGISTER, json=account).status_code == 201

    response = client.post(LOGIN, json=account)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    token = response.json()["access_token"]
    assert response.json() == {"access_token": token, "token_type": "bearer", "expires_in": 3600}
    assert len(token) > 32

    with Session(engine) as session:
        login_session = session.scalars(select(LoginSession)).one()
        assert login_session.token_hash == sha256(token.encode()).hexdigest()
        assert login_session.user_id == 1
        assert login_session.expires_at == 4600

    missing_token = client.get(ME)
    assert missing_token.status_code == 401
    assert missing_token.headers["WWW-Authenticate"] == "Bearer"
    assert client.get(ME, headers={"Authorization": "Bearer invalid"}).status_code == 401
    me = client.get(ME, headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json() == {"id": 1, "username": "practice_user", "role": "user"}


def test_failed_login_uses_a_generic_response_and_keeps_no_session(registration_client):
    client, engine = registration_client
    with Session(engine) as session, session.begin():
        session.add(User(username="legacy"))
    assert client.post(REGISTER, json={"username": "practice_user", "password": PASSWORD}).status_code == 201

    for username, password in [("practice_user", "incorrect"), ("legacy", PASSWORD), ("unknown", PASSWORD)]:
        response = client.post(LOGIN, json={"username": username, "password": password})
        assert response.status_code == 401
        assert response.json() == {"detail": "用户名或密码错误"}

    with Session(engine) as session:
        assert session.scalars(select(LoginSession)).first() is None


def test_logout_revokes_only_that_session_and_expiration_is_enforced(registration_client, monkeypatch):
    client, engine = registration_client
    monkeypatch.setattr(auth, "time", lambda: 1000)
    account = {"username": "practice_user", "password": PASSWORD}
    assert client.post(REGISTER, json=account).status_code == 201
    first = client.post(LOGIN, json=account).json()["access_token"]
    second = client.post(LOGIN, json=account).json()["access_token"]
    assert first != second
    first_header = {"Authorization": f"Bearer {first}"}
    second_header = {"Authorization": f"Bearer {second}"}

    logged_out = client.post(LOGOUT, headers=first_header)
    assert logged_out.status_code == 204
    assert logged_out.content == b""
    assert client.get(ME, headers=first_header).status_code == 401
    assert client.get(ME, headers=second_header).status_code == 200
    with Session(engine) as session:
        assert session.scalars(select(LoginSession.token_hash)).one() == sha256(second.encode()).hexdigest()

    monkeypatch.setattr(auth, "time", lambda: 4600)
    assert client.get(ME, headers=second_header).status_code == 401
    assert client.post(LOGOUT, headers=second_header).status_code == 401



def test_training_operations_are_scoped_to_the_signed_in_user(registration_client):
    client, _ = registration_client
    training_date = "2026-10-15"
    accounts = []
    for username in ("player_a", "player_b"):
        credentials = {"username": username, "password": PASSWORD}
        registered = client.post(REGISTER, json=credentials)
        assert registered.status_code == 201

        logged_in = client.post(LOGIN, json=credentials)
        assert logged_in.status_code == 200
        token = logged_in.json()["access_token"]
        accounts.append((registered.json()["id"], {"Authorization": f"Bearer {token}"}))

    alice, bob = accounts
    payload = {"training_date": training_date, "made": 8}
    alice_record = client.post(
        "/v2/training", json={**payload, "shots": 10, "user_id": bob[0]}, headers=alice[1]
    )
    bob_record = client.post(
        "/training", json={**payload, "shots": 20, "user_id": alice[0]}, headers=bob[1]
    )
    assert alice_record.status_code == bob_record.status_code == 201
    alice_record_id = alice_record.json()["id"]
    bob_record_id = bob_record.json()["record_id"]

    for prefix in ("", "/v2"):
        for owner, other, shots, record_id in (
            (alice, bob, 10, alice_record_id),
            (bob, alice, 20, bob_record_id),
        ):
            user_id, headers = owner
            query = client.get(
                f"{prefix}/training-by-date",
                params={"training_date": training_date, "user_id": other[0]},
                headers=headers,
            )
            assert query.status_code == 200
            assert query.json()["records"] == [
                {"id": record_id, "date": training_date, "shots": shots, "made": 8}
            ]
            if prefix:
                assert query.json()["user_id"] == user_id

            summary = client.get(
                f"{prefix}/training-summary", params={"user_id": other[0]}, headers=headers
            )
            assert summary.status_code == 200
            assert summary.json()["shots"] == shots
            assert summary.json()["made"] == 8

    alice_path = f"/v2/training/{alice_record_id}"
    edit = {**payload, "shots": 12}
    for method, options in (("PUT", {"json": edit}), ("DELETE", {})):
        forbidden = client.request(
            method, alice_path, params={"user_id": alice[0]}, headers=bob[1], **options
        )
        assert forbidden.status_code == 404
        assert forbidden.json() == client.request(
            method, "/v2/training/99999", headers=bob[1], **options
        ).json()

    assert client.get("/v2/training-summary", headers=alice[1]).json()["shots"] == 10
    updated = client.put(alice_path, json=edit, headers=alice[1])
    assert updated.status_code == 200
    assert updated.json()["shots"] == 12
    assert client.delete(alice_path, headers=alice[1]).status_code == 204
    assert client.get("/v2/training-summary", headers=alice[1]).json()["days"] == []
    assert client.get("/v2/training-summary", headers=bob[1]).json()["shots"] == 20


@pytest.mark.parametrize(
    "method, path",
    [
        ("GET", "/training-by-date"),
        ("GET", "/v2/training-by-date"),
        ("GET", "/training-summary"),
        ("GET", "/v2/training-summary"),
        ("POST", "/training"),
        ("POST", "/v2/training"),
        ("PUT", "/v2/training/1"),
        ("DELETE", "/v2/training/1"),
    ],
)
def test_training_routes_require_login(registration_client, method, path):
    client, _ = registration_client
    options = {}
    if path.endswith("training-by-date"):
        options["params"] = {"training_date": "2026-10-15"}
    if method in ("POST", "PUT"):
        options["json"] = {"training_date": "2026-10-15", "shots": 10, "made": 8}
    assert client.request(method, path, **options).status_code == 401



def test_admin_access_uses_the_account_role(registration_client):
    client, engine = registration_client
    admin_access = "/v2/admin/access"
    credentials = {"username": "role_practice", "password": PASSWORD}
    rejected = client.post(REGISTER, json={**credentials, "role": "admin"})
    assert rejected.status_code == 422
    assert rejected.json()["detail"][0]["loc"] == ["body", "role"]

    registered = client.post(REGISTER, json=credentials)
    assert registered.status_code == 201
    account_id = registered.json()["id"]
    logged_in = client.post(LOGIN, json=credentials)
    assert logged_in.status_code == 200
    headers = {"Authorization": f'Bearer {logged_in.json()["access_token"]}'}

    assert client.get(admin_access).status_code == 401
    assert client.get(admin_access, headers=headers).status_code == 403

    with Session(engine) as session, session.begin():
        session.execute(update(User).where(User.id == account_id).values(role="admin"))
        other = User(username="other_player")
        session.add(other)
        session.flush()
        session.add(Training(user_id=other.id, date="2026-10-15", shots=20, made=10))

    granted = client.get(admin_access, headers=headers)
    assert granted.status_code == 204
    assert granted.content == b""
    assert client.get(ME, headers=headers).json()["role"] == "admin"

    records = client.get(
        "/v2/training-by-date",
        params={"training_date": "2026-10-15"},
        headers=headers,
    )
    assert records.status_code == 200
    assert records.json()["records"] == []

    with Session(engine) as session, session.begin():
        session.execute(update(User).where(User.id == account_id).values(role="user"))

    assert client.get(admin_access, headers=headers).status_code == 403


@pytest.mark.parametrize("base_url, secure", [
    ("http://127.0.0.1:8008", False),
    ("https://training.example", True),
])
def test_browser_cookie_session_requires_web_header_for_writes(registration_client, base_url, secure):
    _, engine = registration_client
    with TestClient(app, base_url=base_url) as browser:
        credentials = {"username": "browser_user", "password": PASSWORD}
        assert browser.post(REGISTER, json=credentials).status_code == 201
        login = "/v2/auth/browser-login"
        web_header = {"X-Training-Web": "1"}
        assert browser.post(login, json=credentials).status_code == 403

        signed_in = browser.post(login, json=credentials, headers=web_header)
        assert signed_in.status_code == 204
        assert signed_in.content == b""
        cookie = signed_in.headers["set-cookie"]
        assert all(flag in cookie.lower() for flag in ("httponly", "samesite=strict", "path=/v2"))
        assert ("; Secure" in cookie) is secure
        token = browser.cookies.get(auth.SESSION_COOKIE)

        current = browser.get(ME)
        assert current.status_code == 200
        assert current.json()["username"] == "browser_user"
        assert current.headers["cache-control"] == "no-store"

        payload = {"training_date": "2026-10-15", "shots": 10, "made": 8}
        assert browser.post("/v2/training", json=payload).status_code == 403
        assert browser.post("/v2/training", json=payload, headers=web_header).status_code == 201
        summary = browser.get("/v2/training-summary")
        assert summary.status_code == 200
        assert summary.json()["shots"] == 10
        assert summary.headers["cache-control"] == "no-store"

        assert browser.post(LOGOUT).status_code == 403
        assert browser.post(LOGOUT, headers=web_header).status_code == 204
        assert auth.SESSION_COOKIE not in browser.cookies
        assert browser.get(ME).status_code == 401
        with Session(engine) as session:
            assert session.get(LoginSession, auth.hash_token(token)) is None


def test_knowledge_is_shared_and_only_admins_can_write(registration_client):
    client, engine = registration_client
    read_path = "/v2/knowledge"
    create_path = "/v2/admin/knowledge"
    payload = {"title": "投篮训练", "content": "记录投篮次数和命中次数。"}
    headers = {}
    for username in ("knowledge_admin", "knowledge_reader"):
        credentials = {"username": username, "password": PASSWORD}
        assert client.post(REGISTER, json=credentials).status_code == 201
        login = client.post(LOGIN, json=credentials)
        assert login.status_code == 200
        headers[username] = {"Authorization": f'Bearer {login.json()["access_token"]}'}

    with Session(engine) as session, session.begin():
        session.execute(update(User).where(User.username == "knowledge_admin").values(role="admin"))

    reader = headers["knowledge_reader"]
    admin = headers["knowledge_admin"]
    assert client.get(read_path).status_code == 401
    assert client.post(create_path, json=payload).status_code == 401
    assert client.post(create_path, json=payload, headers=reader).status_code == 403
    empty = client.get(read_path, headers=reader)
    assert empty.status_code == 200
    assert empty.json() == []
    assert client.post(create_path, json={**payload, "title": " "}, headers=admin).status_code == 422

    created = client.post(create_path, json=payload, headers=admin)
    assert created.status_code == 201
    article = created.json()
    update_path = f'{create_path}/{article["id"]}'
    updated_payload = {**payload, "content": "先热身，再记录投篮和命中。"}
    assert client.put(update_path, json=updated_payload).status_code == 401
    assert client.put(update_path, json=updated_payload, headers=reader).status_code == 403
    assert client.get(read_path, headers=reader).json() == [article]
    assert client.put(f"{create_path}/99999", json=updated_payload, headers=admin).status_code == 404

    updated = client.put(update_path, json=updated_payload, headers=admin)
    assert updated.status_code == 200
    assert updated.json() == {"id": article["id"], **updated_payload}
    assert client.get(read_path, headers=reader).json() == [updated.json()]
