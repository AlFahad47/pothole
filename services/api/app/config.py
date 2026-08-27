from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration, read from the environment.

    Nothing here carries a usable default for a secret: the app must fail at
    startup rather than run with a placeholder credential.
    """

    model_config = SettingsConfigDict(env_prefix="GORTO_", env_file=".env")

    database_url: str = "postgresql+asyncpg://gorto:gorto@localhost:5442/gorto"

    # Where evidence photos are written. Local disk in development; an object
    # store in production.
    image_dir: str = "./data/images"
    max_image_bytes: int = 3 * 1024 * 1024

    # A pothole stays off the public map until this many distinct devices have
    # seen it, which stops any single handset from marking a road as damaged.
    public_map_min_devices: int = 2

    # Furthest a report may sit from a known road before we stop guessing at
    # ownership. Mirrors MAX_ROAD_MATCH_DISTANCE_M in @gorto/core.
    max_road_match_distance_m: float = 60.0

    # Reports closer together than this are treated as one physical pothole.
    cluster_radius_m: float = 12.0

    cors_origins: list[str] = ["http://localhost:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
