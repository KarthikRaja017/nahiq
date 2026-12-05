"""Background jobs — run from a scheduler, never in-process.

The entrypoint is ``python -m backend.app.jobs.fssai_expiry`` from the
repo root (or ``python -m app.jobs.fssai_expiry`` from ``backend/``), so
make sure ``backend/`` is on ``sys.path`` before importing ``app.*``.
"""
import os
import sys

_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.jobs import fssai_expiry  # noqa: F401,E402
