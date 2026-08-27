"""Conversion tests. Pure logic, so no dataset download is needed to run them."""

import pytest

from gorto_ml.classes import GORTO_CLASSES, class_for_rdd_code
from gorto_ml.voc_to_yolo import VocBox, parse_voc, to_yolo_line

VOC_SAMPLE = """<annotation>
  <filename>India_000123.jpg</filename>
  <size><width>720</width><height>720</height><depth>3</depth></size>
  <object>
    <name>D40</name>
    <bndbox><xmin>100</xmin><ymin>200</ymin><xmax>300</xmax><ymax>400</ymax></bndbox>
  </object>
  <object>
    <name>D00</name>
    <bndbox><xmin>10</xmin><ymin>20</ymin><xmax>110</xmax><ymax>60</ymax></bndbox>
  </object>
</annotation>"""


def test_maps_rdd_codes_onto_gorto_classes():
    assert class_for_rdd_code("D40") == "pothole"
    assert class_for_rdd_code("D00") == "crack"
    assert class_for_rdd_code("D10") == "crack"
    assert class_for_rdd_code("D20") == "alligator_crack"


def test_ignores_damage_codes_we_do_not_train():
    assert class_for_rdd_code("D44") is None
    assert class_for_rdd_code("") is None


def test_parses_every_object_in_an_annotation():
    parsed = parse_voc(VOC_SAMPLE)

    assert parsed.width == 720
    assert parsed.height == 720
    assert len(parsed.boxes) == 2
    assert parsed.boxes[0].label == "pothole"
    assert parsed.boxes[1].label == "crack"


def test_skips_objects_with_unknown_codes():
    xml = VOC_SAMPLE.replace("<name>D00</name>", "<name>D44</name>")

    assert len(parse_voc(xml).boxes) == 1


def test_returns_no_boxes_when_the_image_size_is_missing():
    xml = "<annotation><filename>x.jpg</filename></annotation>"

    assert parse_voc(xml).boxes == []


def test_converts_a_box_to_normalised_centre_form():
    box = VocBox(label="pothole", xmin=100, ymin=200, xmax=300, ymax=400)

    line = to_yolo_line(box, width=720, height=720)

    index, cx, cy, w, h = line.split()
    assert int(index) == GORTO_CLASSES.index("pothole")
    assert float(cx) == pytest.approx(200 / 720, abs=1e-4)
    assert float(cy) == pytest.approx(300 / 720, abs=1e-4)
    assert float(w) == pytest.approx(200 / 720, abs=1e-4)
    assert float(h) == pytest.approx(200 / 720, abs=1e-4)


def test_clamps_boxes_that_run_past_the_image_edge():
    # Some RDD annotations extend a pixel or two beyond the frame.
    box = VocBox(label="pothole", xmin=-20, ymin=-5, xmax=800, ymax=730)

    _, cx, cy, w, h = to_yolo_line(box, width=720, height=720).split()

    assert 0.0 <= float(cx) <= 1.0
    assert 0.0 <= float(cy) <= 1.0
    assert float(w) <= 1.0
    assert float(h) <= 1.0


def test_swaps_reversed_corners():
    box = VocBox(label="pothole", xmin=300, ymin=400, xmax=100, ymax=200)

    _, cx, cy, w, h = to_yolo_line(box, width=720, height=720).split()

    assert float(w) > 0
    assert float(h) > 0


def test_rejects_a_degenerate_box():
    box = VocBox(label="pothole", xmin=50, ymin=50, xmax=50, ymax=50)

    assert to_yolo_line(box, width=720, height=720) is None


def test_rejects_a_box_when_the_image_has_no_size():
    box = VocBox(label="pothole", xmin=0, ymin=0, xmax=10, ymax=10)

    assert to_yolo_line(box, width=0, height=0) is None
