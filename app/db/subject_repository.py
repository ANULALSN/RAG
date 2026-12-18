"""Persistence and lifecycle operations for dynamic subjects."""

from __future__ import annotations

import re
from datetime import datetime, timezone

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db.models import Subject


DEFAULT_SUBJECTS: tuple[tuple[str, int, str, str], ...] = (
    ("big-data", 1, "Big Data", "BD"),
    ("dbms", 2, "DBMS", "DB"),
    ("computer-networks", 3, "Computer Networks", "CN"),
    ("operating-systems", 4, "Operating Systems", "OS"),
)

_RESERVED_SLUGS = {"archived"}


class DuplicateSubjectNameError(ValueError):
    """Raised when a subject name already exists (case-insensitive)."""


class SubjectArchivedError(ValueError):
    """Raised when an operation requires an active (non-archived) subject."""


def clean_subject_name(name: str) -> str:
    """Collapse surrounding and repeated whitespace in a subject name."""
    cleaned = " ".join(name.strip().split())
    if not cleaned:
        raise ValueError("Subject name cannot be empty.")
    return cleaned


def normalize_subject_name(name: str) -> str:
    """Return canonical lowercase form for case-insensitive uniqueness checks."""
    return clean_subject_name(name).lower()


def derive_short_name(name: str) -> str:
    """Derive a compact 2-4 character short name from a subject title."""
    words = [w for w in re.split(r"[^A-Za-z0-9]+", name) if w]
    if len(words) >= 2:
        return "".join(w[0] for w in words[:3]).upper()
    if words:
        return words[0][:4].upper()
    return "SUB"


def _slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    if not slug or slug in _RESERVED_SLUGS:
        slug = f"subject-{slug}" if slug else "subject"
    return slug[:90].rstrip("-") or "subject"


def _generate_unique_slug(db: Session, name: str) -> str:
    base = _slugify(name)
    candidate = base
    suffix = 2
    while db.query(Subject.id).filter(Subject.id == candidate).first() is not None:
        tail = f"-{suffix}"
        candidate = f"{base[: 100 - len(tail)]}{tail}"
        suffix += 1
    return candidate


def _next_numeric_id(db: Session) -> int:
    max_id = db.query(func.max(Subject.numeric_id)).scalar()
    return (max_id or 0) + 1


def seed_default_subjects(db: Session) -> int:
    """Idempotently seed the 4 canonical subjects only when the table is empty."""
    if db.query(Subject.id).count() > 0:
        return 0

    inserted = 0
    for subject_id, numeric_id, name, short_name in DEFAULT_SUBJECTS:
        subject = Subject(
            id=subject_id,
            numeric_id=numeric_id,
            name=name,
            normalized_name=normalize_subject_name(name),
            short_name=short_name,
            is_archived=False,
        )
        db.add(subject)
        inserted += 1

    db.commit()
    return inserted


def list_subjects(db: Session, *, archived: bool = False) -> list[Subject]:
    """List subjects filtered by archive status."""
    query = db.query(Subject).filter(Subject.is_archived.is_(archived))
    if archived:
        return query.order_by(Subject.archived_at.desc(), Subject.numeric_id.asc()).all()
    return query.order_by(Subject.numeric_id.asc()).all()


def get_subject_by_id(db: Session, subject_id: str) -> Subject | None:
    """Fetch a subject by its immutable string ID (active or archived)."""
    return db.query(Subject).filter(Subject.id == subject_id).first()


def get_active_subject(db: Session, subject_id: str) -> Subject | None:
    """Fetch a subject only if it exists and is not archived."""
    return (
        db.query(Subject)
        .filter(Subject.id == subject_id, Subject.is_archived.is_(False))
        .first()
    )


def create_subject(
    db: Session,
    name: str,
    short_name: str | None = None,
) -> Subject:
    """Create a new persistent subject with immutable ID and numeric_id."""
    cleaned_name = clean_subject_name(name)
    norm_name = cleaned_name.lower()

    if db.query(Subject.id).filter(Subject.normalized_name == norm_name).first() is not None:
        raise DuplicateSubjectNameError(
            f"A subject named '{cleaned_name}' already exists."
        )

    cleaned_short = (
        " ".join(short_name.strip().split()).upper()[:16]
        if short_name and short_name.strip()
        else derive_short_name(cleaned_name)
    )

    subject = Subject(
        id=_generate_unique_slug(db, cleaned_name),
        numeric_id=_next_numeric_id(db),
        name=cleaned_name,
        normalized_name=norm_name,
        short_name=cleaned_short,
        is_archived=False,
    )
    db.add(subject)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateSubjectNameError(
            f"A subject named '{cleaned_name}' already exists."
        ) from exc

    db.refresh(subject)
    return subject


def rename_subject(
    db: Session,
    subject: Subject,
    name: str,
    short_name: str | None = None,
) -> Subject:
    """Rename an active subject without altering its id or numeric_id."""
    if subject.is_archived:
        raise SubjectArchivedError("Archived subjects cannot be renamed.")

    cleaned_name = clean_subject_name(name)
    norm_name = cleaned_name.lower()

    conflict = (
        db.query(Subject.id)
        .filter(Subject.normalized_name == norm_name, Subject.id != subject.id)
        .first()
    )
    if conflict is not None:
        raise DuplicateSubjectNameError(
            f"A subject named '{cleaned_name}' already exists."
        )

    subject.name = cleaned_name
    subject.normalized_name = norm_name
    if short_name is not None and short_name.strip():
        subject.short_name = " ".join(short_name.strip().split()).upper()[:16]
    subject.updated_at = datetime.now(timezone.utc)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateSubjectNameError(
            f"A subject named '{cleaned_name}' already exists."
        ) from exc

    db.refresh(subject)
    return subject


def archive_subject(db: Session, subject: Subject) -> Subject:
    """Soft-archive a subject while preserving all associated data."""
    if subject.is_archived:
        raise SubjectArchivedError("Subject is already archived.")

    now = datetime.now(timezone.utc)
    subject.is_archived = True
    subject.archived_at = now
    subject.updated_at = now
    db.commit()
    db.refresh(subject)
    return subject


def restore_subject(db: Session, subject: Subject) -> Subject:
    """Restore a previously archived subject."""
    if not subject.is_archived:
        raise ValueError("Subject is not archived.")

    subject.is_archived = False
    subject.archived_at = None
    subject.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(subject)
    return subject
