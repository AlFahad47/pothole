"""Leakage defence: rotations of one photograph must never straddle a split."""

from gorto_ml.merge_mwpd import source_photo_of
from gorto_ml.prepare_dataset import _is_validation


def test_recovers_the_source_photo_from_a_roboflow_name():
    a = "MWPD/train/images/img-151_jpg.rf.de3f2127dde7d54bec374e01cb00c2de.jpg"
    b = "MWPD/valid/images/img-151_jpg.rf.a9b82e1b1befa84e86bcd54d3e559f22.jpg"

    assert source_photo_of(a) == source_photo_of(b) == "img-151"


def test_distinguishes_genuinely_different_photos():
    a = "x/images/img-151_jpg.rf.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.jpg"
    b = "x/images/img-152_jpg.rf.bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.jpg"

    assert source_photo_of(a) != source_photo_of(b)


def test_handles_timestamped_camera_names():
    name = "x/images/20240621_212348_jpg.rf.ae0a06a2bfa8f47d7f9a50f8c09deda8.jpg"

    assert source_photo_of(name) == "20240621_212348"


def test_falls_back_to_the_stem_for_unrecognised_names():
    assert source_photo_of("x/images/plain-photo.jpg") == "plain-photo"


def test_every_copy_of_a_photo_lands_in_the_same_split():
    """The property that actually prevents leakage."""
    for photo in ("img-151", "20240621_212348", "107", "9"):
        copies = [f"a/{photo}_jpg.rf.{i:032x}.jpg" for i in range(6)]
        splits = {_is_validation(f"mwpd-{source_photo_of(c)}") for c in copies}

        assert len(splits) == 1, f"{photo} was split across train and val"


def test_split_assignment_is_stable_across_runs():
    first = _is_validation("mwpd-img-151")
    second = _is_validation("mwpd-img-151")

    assert first == second
