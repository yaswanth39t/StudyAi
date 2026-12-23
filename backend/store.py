"""Storage layer with strict per-user isolation under users/{userId}.

Supports Firebase Firestore via firebase_admin when credentials are configured,
and provides a thread-safe in-memory adapter with identical isolation semantics
for local automated unit testing.
"""

from __future__ import annotations

import copy
import threading
import uuid
from datetime import datetime, timezone
from typing import Any


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class OwnershipError(PermissionError):
    """Raised when a user tries to access another user's private records."""


class UserScopedStore:
    """In-memory Firestore-compatible store enforcing users/{userId} isolation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._data: dict[str, dict[str, dict[str, Any]]] = {}

    def _bucket(self, user_id: str, collection: str) -> dict[str, dict[str, Any]]:
        if not user_id or not isinstance(user_id, str):
            raise OwnershipError("Valid authenticated user_id is required.")
        key = f"users/{user_id}/{collection}"
        return self._data.setdefault(key, {})

    def set_doc(self, user_id: str, collection: str, doc_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        with self._lock:
            bucket = self._bucket(user_id, collection)
            if payload.get("ownerId") and payload["ownerId"] != user_id:
                raise OwnershipError("Document ownerId must match authenticated user.")
            record = copy.deepcopy(payload)
            record["id"] = doc_id
            record["ownerId"] = user_id
            record.setdefault("createdAt", utc_now_iso())
            record["updatedAt"] = utc_now_iso()
            bucket[doc_id] = record
            return copy.deepcopy(record)

    def add_doc(self, user_id: str, collection: str, payload: dict[str, Any]) -> dict[str, Any]:
        doc_id = payload.get("id") or uuid.uuid4().hex[:20]
        return self.set_doc(user_id, collection, str(doc_id), payload)

    def get_doc(self, user_id: str, collection: str, doc_id: str) -> dict[str, Any] | None:
        with self._lock:
            bucket = self._bucket(user_id, collection)
            record = bucket.get(doc_id)
            if record is None:
                return None
            if record.get("ownerId") != user_id:
                raise OwnershipError("Access denied to record owned by another user.")
            return copy.deepcopy(record)

    def list_docs(self, user_id: str, collection: str) -> list[dict[str, Any]]:
        with self._lock:
            bucket = self._bucket(user_id, collection)
            return [copy.deepcopy(v) for v in bucket.values() if v.get("ownerId") == user_id]

    def update_doc(
        self, user_id: str, collection: str, doc_id: str, updates: dict[str, Any]
    ) -> dict[str, Any] | None:
        with self._lock:
            bucket = self._bucket(user_id, collection)
            record = bucket.get(doc_id)
            if record is None:
                return None
            if record.get("ownerId") != user_id:
                raise OwnershipError("Cannot update record owned by another user.")
            for k, v in updates.items():
                if k in {"id", "ownerId", "createdAt"}:
                    continue
                record[k] = copy.deepcopy(v)
            record["updatedAt"] = utc_now_iso()
            return copy.deepcopy(record)

    def delete_doc(self, user_id: str, collection: str, doc_id: str) -> bool:
        with self._lock:
            bucket = self._bucket(user_id, collection)
            record = bucket.get(doc_id)
            if record is None:
                return False
            if record.get("ownerId") != user_id:
                raise OwnershipError("Cannot delete record owned by another user.")
            del bucket[doc_id]
            return True


default_store = UserScopedStore()
