from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints, model_validator


Username = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


class UserRegistration(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: Username
    password: SecretStr = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    username: Username
    password: SecretStr = Field(min_length=1, max_length=128)


class LoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int


class UserResponse(BaseModel):
    id: int
    username: str


class CurrentUser(UserResponse):
    role: Literal["user", "admin"]


class TrainingInput(BaseModel):
    training_date: date
    shots: int = Field(ge=0, strict=True)
    made: int = Field(ge=0, strict=True)

    @model_validator(mode="after")
    def validate_counts(self):
        if self.made > self.shots:
            raise ValueError("命中次数不能大于投篮次数")

        return self


class TrainingResponse(BaseModel):
    id: int
    date: date
    shots: int
    made: int


class TrainingByDateResponse(BaseModel):
    user_id: int
    training_date: date
    records: list[TrainingResponse]

class TrainingDaySummary(BaseModel):
    date: date
    shots: int
    made: int
    percentage: float


class TrainingSummaryResponse(BaseModel):
    has_data: bool
    training_days: int
    required_training_days: int
    is_reference_only: bool
    shots: int
    made: int
    percentage: float
    days: list[TrainingDaySummary]
    warnings: list[str]
    notices: list[str]
    messages: list[str]
