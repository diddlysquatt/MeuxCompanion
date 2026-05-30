"""Test-suite hygiene.

The app loads provider secrets from a local .env (via python-dotenv) at import
time. In tests that is harmful: e.g. submit_pirate_render() reads the Graydient
token from the environment FIRST and, if present, takes the live REST API path —
which 401s against a dev/RunPod-format key and makes the suite non-hermetic.

Clear the image/provider secret env vars for every test so code under test sees
"no key configured" and follows its offline/command paths. Individual tests that
want a key can still patch it in explicitly.
"""

import os

import pytest

_SECRET_ENV_KEYS = (
    # Graydient / Pirate Diffusion
    "GRAYDIENT_API_TOKEN",
    "GRAYDIENT_API_KEY",
    "PIRATE_DIFFUSION_API_TOKEN",
    "PIRATE_DIFFUSION_API_KEY",
)


@pytest.fixture(autouse=True)
def _clear_provider_secrets(monkeypatch):
    for key in _SECRET_ENV_KEYS:
        monkeypatch.delenv(key, raising=False)
    yield
