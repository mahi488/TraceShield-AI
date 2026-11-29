from getpass import getpass

from sqlalchemy import select

from backend.database import SessionLocal
from backend.models import User
from backend.security import hash_password


def main():
    db = SessionLocal()

    try:
        email = input("Administrator email: ").strip().lower()

        admin = db.scalar(
            select(User).where(User.email == email)
        )

        if not admin or not admin.is_admin:
            print("Administrator account not found.")
            return

        password = getpass("Enter new password: ")
        confirm = getpass("Confirm new password: ")

        if len(password) < 12:
            print("Password must contain at least 12 characters.")
            return

        if password != confirm:
            print("Passwords do not match.")
            return

        admin.password_hash = hash_password(password)
        db.commit()

        print("Administrator password updated successfully.")

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


if __name__ == "__main__":
    main()