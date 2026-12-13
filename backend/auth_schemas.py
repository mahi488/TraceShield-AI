from pydantic import BaseModel, EmailStr, Field, ConfigDict


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    profile_complete: bool


class ProfileSetupRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    age: int | None = Field(default=None, ge=18, le=100)
    phone: str | None = Field(default=None, max_length=30)
    role: str = Field(default="Employee", max_length=50)


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150)
    age: int | None = Field(default=None, ge=18, le=100)
    phone: str | None = Field(default=None, max_length=30)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str | None
    age: int | None
    phone: str | None
    role: str
    company_id: int | None
    is_admin: bool
    profile_complete: bool