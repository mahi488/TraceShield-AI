
from getpass import getpass

from sqlalchemy import select

from backend.database import SessionLocal
from backend.models import Company, User
from backend.security import hash_password


def main():
    db = SessionLocal()

    try:
        print("\nTraceShield AI - Initial Administrator Setup\n")

        email = input("Administrator email: ").strip().lower()
        company_name = input("Company name: ").strip()
        full_name = input("Administrator full name: ").strip()

        if not email or not company_name or not full_name:
            print("All fields are required.")
            return

        existing = db.scalar(
            select(User).where(User.email == email)
        )

        if existing:
            print("A user with this email already exists.")
            return

        password = getpass(
            "Create password (minimum 12 characters): "
        )
        confirm = getpass("Confirm password: ")

        if len(password) < 12:
            print("Password must contain at least 12 characters.")
            return

        if password != confirm:
            print("Passwords do not match.")
            return

        company = Company(
            name=company_name,
            is_active=True,
        )

        db.add(company)
        db.flush()

        admin = User(
            email=email,
            password_hash=hash_password(password),
            full_name=full_name,
            company_id=company.id,
            role="Administrator",
            is_admin=True,
            is_active=True,
            profile_complete=True,
        )

        db.add(admin)
        db.commit()
        db.refresh(admin)

        print("\nInitial administrator created successfully.")
        print("Company:", company_name)
        print("Administrator email:", email)
        print("Administrator ID:", admin.id)

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    main()
