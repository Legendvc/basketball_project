from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from auth import get_current_user, require_admin
from database import get_db
from models import KnowledgeArticle


class ArticleInput(BaseModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    content: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=5000)]


class ArticleResponse(ArticleInput):
    model_config = ConfigDict(from_attributes=True)

    id: int


router = APIRouter(tags=["knowledge"])


@router.get("/knowledge", response_model=list[ArticleResponse], dependencies=[Depends(get_current_user)])
def list_knowledge(session: Session = Depends(get_db)):
    return session.scalars(select(KnowledgeArticle).order_by(KnowledgeArticle.id.desc())).all()


@router.post(
    "/admin/knowledge",
    response_model=ArticleResponse,
    status_code=201,
    dependencies=[Depends(require_admin)],
)
def create_article(article: ArticleInput, session: Session = Depends(get_db)):
    row = KnowledgeArticle(title=article.title, content=article.content)
    session.add(row)
    session.flush()
    result = ArticleResponse.model_validate(row)
    session.commit()
    return result


@router.put(
    "/admin/knowledge/{article_id}",
    response_model=ArticleResponse,
    dependencies=[Depends(require_admin)],
)
def update_article(
    article: ArticleInput,
    article_id: int = Path(ge=1),
    session: Session = Depends(get_db),
):
    row = session.get(KnowledgeArticle, article_id)
    if row is None:
        raise HTTPException(status_code=404, detail="知识资料不存在")
    row.title = article.title
    row.content = article.content
    result = ArticleResponse.model_validate(row)
    session.commit()
    return result
