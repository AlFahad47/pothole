"""Storing evidence photos.

Everything about an uploaded file is attacker-controlled, so the filename is
discarded, the declared content type is not believed, and the bytes themselves
have to look like an image before they are written.
"""

import uuid
from pathlib import Path

from fastapi import HTTPException, UploadFile, status

from app.config import get_settings

#: Leading bytes that identify the only formats the app produces.
_MAGIC_NUMBERS: dict[bytes, str] = {
    b"\xff\xd8\xff": ".jpg",
    b"\x89PNG\r\n\x1a\n": ".png",
}


def _extension_for(head: bytes) -> str | None:
    for magic, extension in _MAGIC_NUMBERS.items():
        if head.startswith(magic):
            return extension
    return None


async def save_evidence_image(upload: UploadFile | None) -> str | None:
    """Persist an evidence photo and return its storage key.

    Returns ``None`` when no file was sent -- a report without a photo is still
    a useful report.
    """
    if upload is None:
        return None

    settings = get_settings()
    payload = await upload.read()

    if len(payload) > settings.max_image_bytes:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Image exceeds {settings.max_image_bytes} bytes.",
        )

    extension = _extension_for(payload[:8])
    if extension is None:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Only JPEG and PNG evidence photos are accepted.",
        )

    # Client-supplied names are never used: a generated key cannot traverse
    # out of the image directory or collide with another rider's upload.
    key = f"{uuid.uuid4().hex}{extension}"
    directory = Path(settings.image_dir)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / key).write_bytes(payload)

    return key
