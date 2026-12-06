from datetime import date

from fastapi import Depends, FastAPI, HTTPException, Path, Query, Response
from sqlalchemy.orm import Session
from auth import admin_router, get_current_user, router as auth_router
from database import get_db
from knowledge import router as knowledge_router
from training_repository import (
    create_training,
    delete_training,
    get_training_by_date,
    update_training,
)
from schemas import (
    TrainingResponse,
    TrainingByDateResponse,
    TrainingInput,
    CurrentUser,
)

from schemas import TrainingSummaryResponse
from training_service import get_training_summary

app = FastAPI()
app.include_router(auth_router)
app.include_router(admin_router)
app.include_router(knowledge_router)


@app.get(
    "/training-by-date",
    response_model=TrainingByDateResponse,
)
def read_training_by_date(
    training_date: date,
    current_user: CurrentUser = Depends(get_current_user),
    session: Session = Depends(get_db),
):
    records = get_training_by_date(
        session,
        training_date.isoformat(),
        user_id=current_user.id,
    )

    return {
        "user_id": current_user.id,
        "training_date": training_date.isoformat(),
        "records": [
            {
                "id": record.id,
                "date": record.date,
                "shots": record.shots,
                "made": record.made,
            }
            for record in records
        ],
    }


@app.post(
    "/training",
    response_model=TrainingResponse,
    status_code=201,
)
def post_training(
    training: TrainingInput,
    current_user: CurrentUser = Depends(get_current_user),
    session: Session = Depends(get_db),
):
    record = create_training(
        session=session,
        training_date=training.training_date.isoformat(),
        shots=training.shots,
        made=training.made,
        user_id=current_user.id,
    )

    response = TrainingResponse(
        id=record.id,
        date=record.date,
        shots=record.shots,
        made=record.made,
    )
    session.commit()
    return response


@app.put("/training/{training_id}", response_model=TrainingResponse)
def put_training(
    training: TrainingInput,
    training_id: int = Path(ge=1),
    current_user: CurrentUser = Depends(get_current_user),
    session: Session = Depends(get_db),
):
    record = update_training(
        session=session,
        training_id=training_id,
        user_id=current_user.id,
        training_date=training.training_date.isoformat(),
        shots=training.shots,
        made=training.made,
    )
    if record is None:
        raise HTTPException(status_code=404, detail="训练记录不存在")

    response = TrainingResponse(
        id=record.id,
        date=record.date,
        shots=record.shots,
        made=record.made,
    )
    session.commit()
    return response


@app.delete("/training/{training_id}", status_code=204)
def remove_training(
    training_id: int = Path(ge=1),
    current_user: CurrentUser = Depends(get_current_user),
    session: Session = Depends(get_db),
):
    if not delete_training(session, training_id, current_user.id):
        raise HTTPException(status_code=404, detail="训练记录不存在")
    session.commit()
    return Response(status_code=204)


@app.get(
    "/training-summary",
    response_model=TrainingSummaryResponse,
)
def read_training_summary(
    current_user: CurrentUser = Depends(get_current_user),
    limit: int = Query(default=5, ge=1),
    session: Session = Depends(get_db),
):
    return get_training_summary(
        session=session,
        user_id=current_user.id,
        limit=limit,
    )
