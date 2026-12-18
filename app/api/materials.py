import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import uuid4

from fastapi import (APIRouter,Depends,File,HTTPException,UploadFile,)
from sqlalchemy.orm import Session

from app.api.subjects import require_active_subject
from app.db.database import get_db
from app.db.material_repository import (create_material,delete_material,get_material,get_material_by_filename,list_materials,update_material_status,
)
from app.ingestion.material_ingestion import (delete_material_vectors,ingest_pptx,
)


router = APIRouter(
    tags=["Materials"]
)

_rag_pipeline = None


def set_rag_pipeline(rag):
    global _rag_pipeline
    _rag_pipeline = rag


# --------------------------------------------------
# Temporary upload directory
# --------------------------------------------------

BASE_DIR = Path(__file__).resolve().parents[2]
UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR") or (BASE_DIR / "data" / "uploads"))

UPLOAD_DIR.mkdir(
    parents=True,
    exist_ok=True,
)


# --------------------------------------------------
# POST /subjects/{subject_id}/materials
# --------------------------------------------------

@router.post(
    "/subjects/{subject_id}/materials",
    status_code=201,
)
def upload_material(
    subject_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):

    # ----------------------------------------------
    # 1. Validate subject
    # ----------------------------------------------

    require_active_subject(db, subject_id)

    # ----------------------------------------------
    # 2. Validate file type
    # ----------------------------------------------

    filename = file.filename or ""

    if not filename.lower().endswith(".pptx"):

        raise HTTPException(
            status_code=400,
            detail="Only PPTX files are currently supported.",
        )
    existing_material = get_material_by_filename(
    db,
    subject_id,
    filename,
    )

    if existing_material is not None:

        raise HTTPException(
            status_code=409,
            detail="A material with this filename already exists for this subject.",
        )

    # ----------------------------------------------
    # 3. Generate material ID
    # ----------------------------------------------

    material_id = str(uuid4())

    # ----------------------------------------------
    # 4. Save metadata
    # ----------------------------------------------

    material = create_material(
        db,
        subject_id=subject_id,
        filename=filename,
        display_name=Path(filename).stem,
        file_type="pptx",
    )

    # ----------------------------------------------
    # 5. Save uploaded file temporarily
    # ----------------------------------------------

    temp_path = (
        UPLOAD_DIR
        / f"{material_id}_{filename}"
    )

    try:

        with temp_path.open("wb") as destination:

            while True:

                chunk = file.file.read(
                    1024 * 1024
                )

                if not chunk:
                    break

                destination.write(chunk)

        # ------------------------------------------
        # 6. Run ingestion
        # ------------------------------------------

        chunk_count = ingest_pptx(
            file_path=temp_path,
            subject_id=subject_id,
            material_id=material.id,
        )

        # ------------------------------------------
        # 7. Mark indexed
        # ------------------------------------------

        material = update_material_status(
            db,
            material,
            status="indexed",
            chunk_count=chunk_count,
        )

    except Exception as exc:

        # ------------------------------------------
        # 8. Remove any partially indexed vectors
        # ------------------------------------------

        try:
            delete_material_vectors(
                material.id
            )
        except Exception:
            pass

        # ------------------------------------------
        # 9. Mark failed
        # ------------------------------------------

        update_material_status(
            db,
            material,
            status="failed",
        )

        raise HTTPException(
            status_code=500,
            detail=f"Material ingestion failed: {str(exc)}",
        )

    finally:

        # ------------------------------------------
        # 9. Remove temporary file
        # ------------------------------------------

        if temp_path.exists():
            temp_path.unlink()

    if _rag_pipeline is not None:
        _rag_pipeline.invalidate_cache(subject_id)

    return material


# --------------------------------------------------
# GET /subjects/{subject_id}/materials
# --------------------------------------------------

@router.get(
    "/subjects/{subject_id}/materials",
)
def get_subject_materials(
    subject_id: str,
    db: Session = Depends(get_db),
):

    require_active_subject(db, subject_id)

    return list_materials(
        db,
        subject_id,
    )


# --------------------------------------------------
# GET /materials/{material_id}
# --------------------------------------------------

@router.get(
    "/materials/{material_id}",
)
def get_material_by_id(
    material_id: str,
    db: Session = Depends(get_db),
):

    material = get_material(
        db,
        material_id,
    )

    if material is None:

        raise HTTPException(
            status_code=404,
            detail="Material not found.",
        )

    require_active_subject(db, material.subject_id)

    return material


# --------------------------------------------------
# DELETE /materials/{material_id}
# --------------------------------------------------

@router.delete(
    "/materials/{material_id}",
)
def remove_material(
    material_id: str,
    db: Session = Depends(get_db),
):

    material = get_material(
        db,
        material_id,
    )

    if material is None:

        raise HTTPException(
            status_code=404,
            detail="Material not found.",
        )

    require_active_subject(db, material.subject_id)

    subject_id = material.subject_id

    delete_material_vectors(
    material_id
    )

    delete_material(
        db,
        material,
    )

    if _rag_pipeline is not None:
        _rag_pipeline.invalidate_cache(subject_id)

    return {
        "deleted": True,
        "material_id": material_id,
    }