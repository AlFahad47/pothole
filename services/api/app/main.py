"""Gorto API.

Intake for pothole sightings from the Capacitor app, road-ownership routing
against Bangladesh's RHD/LGED/city-corporation split, and the read side that
feeds the public map.
"""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.routers import health, observations, potholes


def create_app() -> FastAPI:
    settings = get_settings()

    app = FastAPI(
        title="Gorto API",
        version="0.1.0",
        description="Pothole detection and road accountability for Bangladesh.",
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(observations.router)
    app.include_router(potholes.router)

    return app


app = create_app()
